import { Router } from "express";
import { z } from "zod";
import type { Services } from "../../lib/context";
import { HttpError } from "../../lib/errors";
import { idParams, route } from "../../lib/http";
import { ensureGuestToken } from "../../lib/sessions";
import { availability } from "../inventory/service";
import { addToCart, cartView, ensureCart, findCart } from "../checkout/cart";
import { loadCards } from "../catalog/service";

const options = z.object({
  promoCode: z.string().trim().max(40).optional(),
  giftCardCode: z.string().trim().max(40).optional(),
  pointsToUse: z.number().int().min(0).max(1_000_000).optional(),
  fulfillment: z.enum(["DELIVERY", "PICKUP"]).optional(),
  city: z.string().trim().max(80).optional(),
});

export function cartRoutes(svc: Services) {
  const r = Router();

  route(r, svc, { method: "get", path: "/api/v1/cart", summary: "The cart with today's prices and stock", tags: ["Cart"] }, async ({ req }) => cartView(svc, req, req.ctx.locale));

  route(r, svc, { method: "post", path: "/api/v1/cart/quote", summary: "The cart priced with a code, gift card, points or delivery city", tags: ["Cart"], body: options }, async ({ req, body }) => cartView(svc, req, req.ctx.locale, body));

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/cart/items", summary: "Add to cart", tags: ["Cart"], body: z.object({ variantId: z.string().max(40), quantity: z.number().int().min(1).max(20).default(1), bundleId: z.string().max(40).optional() }), status: 201 },
    async ({ req, res, body }) => {
      if (body.bundleId) {
        const bundle = await svc.db.bundle.findFirst({ where: { id: body.bundleId, isActive: true }, include: { items: true } });
        if (!bundle) throw new HttpError(404, "not_found", "This bundle is not available");
        for (const item of bundle.items) await addToCart(svc, req, res, { variantId: item.variantId, quantity: item.quantity * body.quantity, bundleId: bundle.id });
      } else {
        await addToCart(svc, req, res, body);
      }
      return cartView(svc, req, req.ctx.locale);
    },
  );

  route(r, svc, { method: "patch", path: "/api/v1/cart/items/:id", summary: "Change a quantity", tags: ["Cart"], params: idParams, body: z.object({ quantity: z.number().int().min(0).max(99) }) }, async ({ req, params, body }) => {
    const cart = await findCart(svc.db, req);
    const item = cart?.items.find((i) => i.id === params.id);
    if (!cart || !item) throw new HttpError(404, "not_found", "Not in your cart");
    if (body.quantity === 0) await svc.db.cartItem.delete({ where: { id: item.id } });
    else {
      const stock = (await availability(svc.db, [item.variantId])).get(item.variantId)?.available ?? 0;
      if (body.quantity > stock) throw new HttpError(409, "out_of_stock", stock > 0 ? `Only ${stock} left` : "Out of stock", { available: stock });
      await svc.db.cartItem.update({ where: { id: item.id }, data: { quantity: body.quantity } });
    }
    return cartView(svc, req, req.ctx.locale);
  });

  route(r, svc, { method: "delete", path: "/api/v1/cart/items/:id", summary: "Remove from cart", tags: ["Cart"], params: idParams }, async ({ req, params }) => {
    const cart = await findCart(svc.db, req);
    if (cart) await svc.db.cartItem.deleteMany({ where: { id: params.id, cartId: cart.id } });
    return cartView(svc, req, req.ctx.locale);
  });

  route(r, svc, { method: "post", path: "/api/v1/cart/email", summary: "Remember the shopper's email for this cart", tags: ["Cart"], body: z.object({ email: z.string().email().max(200) }) }, async ({ req, res, body }) => {
    const cart = await ensureCart(svc, req, res);
    await svc.db.cart.update({ where: { id: cart.id }, data: { email: body.email.toLowerCase() } });
    return { ok: true };
  });

  // Wishlist: kept per customer, or per visitor until they sign in.
  route(r, svc, { method: "get", path: "/api/v1/wishlist", summary: "Saved products", tags: ["Cart"] }, async ({ req }) => {
    const where = req.ctx.customer ? { customerId: req.ctx.customer.customerId } : req.ctx.guestToken ? { guestToken: req.ctx.guestToken } : null;
    if (!where) return { products: [] };
    const rows = await svc.db.wishlistItem.findMany({ where, orderBy: { createdAt: "desc" }, take: 100 });
    return { products: await loadCards(svc, rows.map((w) => w.productId), req.ctx.locale) };
  });

  route(r, svc, { method: "post", path: "/api/v1/wishlist", summary: "Save or unsave a product", tags: ["Cart"], body: z.object({ productId: z.string().max(40), saved: z.boolean() }) }, async ({ req, res, body }) => {
    const owner = req.ctx.customer ? { customerId: req.ctx.customer.customerId } : { guestToken: ensureGuestToken(svc, req, res) };
    if (body.saved) {
      const exists = await svc.db.product.findUnique({ where: { id: body.productId }, select: { id: true } });
      if (!exists) throw new HttpError(404, "not_found", "Product not found");
      const found = await svc.db.wishlistItem.findFirst({ where: { ...owner, productId: body.productId } });
      if (!found) await svc.db.wishlistItem.create({ data: { ...owner, productId: body.productId } });
    } else {
      await svc.db.wishlistItem.deleteMany({ where: { ...owner, productId: body.productId } });
    }
    return { saved: body.saved };
  });

  return r;
}
