import { pickText, type Locale, type LocalizedText } from "@orbyte/shared";
import type { Request, Response } from "express";
import type { Services } from "../../lib/context";
import type { Db } from "../../lib/db";
import { HttpError } from "../../lib/errors";
import { ensureGuestToken } from "../../lib/sessions";
import { availability } from "../inventory/service";
import { picture } from "../catalog/serialize";
import { quote, type QuoteInput } from "./quote";

/**
 * The shopping cart: one per signed-in customer, one per anonymous visitor (guest cookie). A guest
 * cart joins the customer's cart when they sign in. Prices are never stored in the cart: they are
 * worked out again every time, so a cart always shows today's price.
 */
const CART_INCLUDE = { items: { orderBy: { createdAt: "asc" as const } } };

export async function findCart(db: Db, req: Request) {
  if (req.ctx.customer) return db.cart.findUnique({ where: { customerId: req.ctx.customer.customerId }, include: CART_INCLUDE });
  if (req.ctx.guestToken) return db.cart.findUnique({ where: { guestToken: req.ctx.guestToken }, include: CART_INCLUDE });
  return null;
}

export async function ensureCart(svc: Services, req: Request, res: Response) {
  const found = await findCart(svc.db, req);
  if (found) return found;
  if (req.ctx.customer) {
    return svc.db.cart.upsert({ where: { customerId: req.ctx.customer.customerId }, create: { customerId: req.ctx.customer.customerId }, update: {}, include: CART_INCLUDE });
  }
  const guestToken = ensureGuestToken(svc, req, res);
  return svc.db.cart.upsert({ where: { guestToken }, create: { guestToken }, update: {}, include: CART_INCLUDE });
}

/** On sign-in: the visitor's cart items move into the customer's cart. */
export async function mergeGuestCart(db: Db, guestToken: string | undefined, customerId: string) {
  if (!guestToken) return;
  const guest = await db.cart.findUnique({ where: { guestToken }, include: { items: true } });
  if (!guest || guest.items.length === 0) return;
  const mine = await db.cart.upsert({ where: { customerId }, create: { customerId }, update: {}, include: { items: true } });
  await db.$transaction(async (tx) => {
    for (const item of guest.items) {
      const same = mine.items.find((i) => i.variantId === item.variantId && i.bundleId === item.bundleId && i.buildId === item.buildId);
      if (same) await tx.cartItem.update({ where: { id: same.id }, data: { quantity: Math.min(99, same.quantity + item.quantity) } });
      else await tx.cartItem.create({ data: { cartId: mine.id, variantId: item.variantId, quantity: item.quantity, bundleId: item.bundleId, buildId: item.buildId } });
    }
    await tx.cart.delete({ where: { id: guest.id } });
  });
  await db.wishlistItem.updateMany({ where: { guestToken }, data: { guestToken: null, customerId } }).catch(() => undefined);
  await db.pcBuild.updateMany({ where: { guestToken, customerId: null }, data: { customerId } });
}

export async function addToCart(svc: Services, req: Request, res: Response, input: { variantId: string; quantity: number; bundleId?: string | null; buildId?: string | null }) {
  const variant = await svc.db.productVariant.findUnique({ where: { id: input.variantId }, include: { product: { select: { status: true, visibility: true } } } });
  if (!variant || !variant.isActive || variant.product.status !== "ACTIVE" || variant.product.visibility !== "PUBLIC") throw new HttpError(404, "not_found", "This product is not available");
  const cart = await ensureCart(svc, req, res);
  if (cart.items.length >= 60) throw new HttpError(409, "cart_full", "The cart is full");
  const same = cart.items.find((i) => i.variantId === input.variantId && i.bundleId === (input.bundleId ?? null) && i.buildId === (input.buildId ?? null));
  const stock = (await availability(svc.db, [input.variantId])).get(input.variantId)?.available ?? 0;
  const wanted = Math.min(99, (same?.quantity ?? 0) + input.quantity);
  if (wanted > stock) throw new HttpError(409, "out_of_stock", stock > 0 ? `Only ${stock} left` : "Out of stock", { available: stock });
  if (same) await svc.db.cartItem.update({ where: { id: same.id }, data: { quantity: wanted } });
  else await svc.db.cartItem.create({ data: { cartId: cart.id, variantId: input.variantId, quantity: wanted, bundleId: input.bundleId ?? null, buildId: input.buildId ?? null } });
  await svc.db.cart.update({ where: { id: cart.id }, data: { reminderSentAt: null } });
  const product = await svc.db.productVariant.findUnique({ where: { id: input.variantId }, select: { productId: true } });
  if (product) {
    const day = new Date(svc.now().toISOString().slice(0, 10));
    await svc.db.productStatDay.upsert({ where: { productId_day: { productId: product.productId, day } }, create: { productId: product.productId, day, addToCart: 1 }, update: { addToCart: { increment: 1 } } });
  }
  return cart.id;
}

export type CartOptions = Pick<QuoteInput, "promoCode" | "giftCardCode" | "pointsToUse" | "fulfillment" | "city">;

/** Everything the cart and checkout pages show. */
export async function cartView(svc: Services, req: Request, locale: Locale, opts: CartOptions = {}) {
  const cart = await findCart(svc.db, req);
  const items = cart?.items ?? [];
  const q = await quote(svc.db, {
    lines: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity, bundleId: i.bundleId, buildId: i.buildId })),
    ...opts,
    customerId: req.ctx.customer?.customerId ?? null,
    channel: "ONLINE",
    locale,
    now: svc.now(),
  });
  const variantIds = items.map((i) => i.variantId);
  const [stock, variants] = await Promise.all([
    availability(svc.db, variantIds),
    svc.db.productVariant.findMany({
      where: { id: { in: variantIds } },
      include: {
        product: { select: { slug: true, name: true, condition: true, category: { select: { kind: true } }, brand: { select: { name: true } }, media: { include: { media: true }, orderBy: { position: "asc" }, take: 2 } } },
        media: { include: { media: true }, take: 1 },
      },
    }),
  ]);
  const byId = new Map(variants.map((v) => [v.id, v]));
  const lines = items.map((item) => {
    const v = byId.get(item.variantId);
    const ql = q.lines.find((l) => l.variantId === item.variantId && l.bundleId === item.bundleId && l.buildId === item.buildId);
    const available = stock.get(item.variantId)?.available ?? 0;
    const img = v?.media[0]?.media ?? v?.product.media.find((m) => m.media.kind === "IMAGE")?.media;
    return {
      id: item.id,
      variantId: item.variantId,
      quantity: item.quantity,
      bundleId: item.bundleId,
      buildId: item.buildId,
      slug: v?.product.slug ?? null,
      name: v ? pickText(v.product.name as LocalizedText, locale) : "",
      variantName: v ? pickText(v.name as LocalizedText | null, locale) : "",
      options: (v?.options ?? {}) as Record<string, string>,
      brand: v?.product.brand.name ?? "",
      kind: v?.product.category.kind ?? "GROUP",
      colorHex: v?.colorHex ?? null,
      sku: v?.sku ?? "",
      image: img ? picture(svc.storage, img, locale) : null,
      unitPriceMinor: ql?.unitPriceMinor ?? 0,
      regularPriceMinor: ql?.regularPriceMinor ?? 0,
      discountMinor: ql?.discountMinor ?? 0,
      totalMinor: ql?.totalMinor ?? 0,
      available,
      problem: !ql ? "unavailable" : available < item.quantity ? (available === 0 ? "out_of_stock" : "reduced") : null,
    };
  });
  return { id: cart?.id ?? null, count: items.reduce((n, i) => n + i.quantity, 0), lines, quote: { ...q, lines: undefined } };
}
