import { includedTax, normalizeText, percentOf, pickText, type Locale, type LocalizedText } from "@orbyte/shared";
import { sha256 } from "../../lib/crypto";
import type { Db, Tx } from "../../lib/db";
import { getSetting } from "../../lib/settings";
import { livePrices } from "../catalog/pricing";

/**
 * Prices a basket exactly as the order will be charged: live prices (flash sales), bundle savings,
 * one promotion (typed code or automatic), loyalty points, delivery, gift card and VAT. The same
 * function prices the cart page, the checkout summary, the order itself and the till.
 */
export interface QuoteLineInput {
  variantId: string;
  quantity: number;
  bundleId?: string | null;
  buildId?: string | null;
}

export interface QuoteInput {
  lines: QuoteLineInput[];
  promoCode?: string | null;
  giftCardCode?: string | null;
  pointsToUse?: number;
  fulfillment?: "DELIVERY" | "PICKUP";
  city?: string | null;
  customerId?: string | null;
  channel: "ONLINE" | "POS";
  locale: Locale;
  now: Date;
}

export interface QuoteLine {
  variantId: string;
  productId: string;
  name: LocalizedText;
  variantName: LocalizedText | null;
  sku: string;
  quantity: number;
  unitPriceMinor: number;
  regularPriceMinor: number;
  flashSaleItemId: string | null;
  discountMinor: number;
  totalMinor: number;
  costMinor: number;
  warrantyMonths: number;
  bundleId: string | null;
  buildId: string | null;
  categoryId: string;
  brandId: string;
  serialKind: string;
}

export type QuoteProblem =
  | { code: "unavailable"; variantId: string }
  | { code: "promo_invalid" | "promo_expired" | "promo_used_up" | "promo_min_subtotal" | "promo_not_applicable"; detail?: number }
  | { code: "gift_card_invalid" | "gift_card_empty" }
  | { code: "points_not_allowed" | "points_below_minimum" | "points_too_many"; detail?: number }
  | { code: "no_delivery_zone" | "below_minimum"; detail?: number };

export interface Quote {
  lines: QuoteLine[];
  subtotalMinor: number;
  bundleSavingsMinor: number;
  promotion: { id: string; code: string | null; name: string; kind: string; amountMinor: number; freeShipping: boolean } | null;
  discountMinor: number;
  pointsUsed: number;
  pointsMinor: number;
  shippingMinor: number;
  delivery: { zoneId: string; name: string; etaDaysMin: number; etaDaysMax: number; freeOverMinor: number | null } | null;
  totalMinor: number;
  vatMinor: number;
  vatPercent: number;
  giftCard: { id: string; last4: string; appliedMinor: number; balanceMinor: number } | null;
  dueMinor: number;
  pointsToEarn: number;
  problems: QuoteProblem[];
}

export const giftCardHash = (code: string) => sha256(`giftcard:${code.replace(/[\s-]/g, "").toUpperCase()}`);

/** Splits an amount across lines in proportion to their totals; rounding goes to the largest line. */
export function allocate(amount: number, weights: number[]): number[] {
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0 || amount <= 0) return weights.map(() => 0);
  const shares = weights.map((w) => Math.floor((amount * w) / total));
  let rest = amount - shares.reduce((a, b) => a + b, 0);
  const order = weights.map((w, i) => [w, i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; rest > 0; k = (k + 1) % order.length, rest--) shares[order[k]![1]]! += 1;
  return shares;
}

/** Working days from a date, skipping Friday and Saturday. */
export function addWorkingDays(from: Date, days: number): Date {
  const d = new Date(from);
  let left = days;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const wd = d.getUTCDay();
    if (wd !== 5 && wd !== 6) left--;
  }
  return d;
}

export async function findZone(db: Db | Tx, city: string | null | undefined) {
  const zones = await db.deliveryZone.findMany({ where: { isActive: true }, orderBy: { position: "asc" } });
  const wanted = normalizeText(city ?? "");
  const match = wanted ? zones.find((z) => z.cities.some((c) => normalizeText(c) === wanted)) : undefined;
  return match ?? zones.find((z) => z.isFallback) ?? null;
}

export async function quote(db: Db | Tx, input: QuoteInput): Promise<Quote> {
  const problems: QuoteProblem[] = [];
  const merged = new Map<string, QuoteLineInput>();
  for (const l of input.lines) {
    if (l.quantity <= 0) continue;
    const key = `${l.variantId}|${l.bundleId ?? ""}|${l.buildId ?? ""}`;
    const prev = merged.get(key);
    merged.set(key, { ...l, quantity: Math.min(99, (prev?.quantity ?? 0) + l.quantity) });
  }
  const wanted = [...merged.values()];
  const variants = await db.productVariant.findMany({
    where: { id: { in: wanted.map((l) => l.variantId) } },
    include: { product: { select: { id: true, name: true, status: true, visibility: true, categoryId: true, brandId: true, warrantyMonths: true, serialKind: true } } },
  });
  const byId = new Map(variants.map((v) => [v.id, v]));
  const prices = await livePrices(db, variants.map((v) => v.id), input.now);
  const lines: QuoteLine[] = [];
  for (const l of wanted) {
    const v = byId.get(l.variantId);
    const sellable = v && v.isActive && v.product.status === "ACTIVE" && (input.channel === "POS" || v.product.visibility === "PUBLIC");
    if (!v || !sellable) {
      problems.push({ code: "unavailable", variantId: l.variantId });
      continue;
    }
    const price = prices.get(v.id)!;
    const flashOk = price.flash && (price.flash.left === null || price.flash.left >= l.quantity);
    const unit = flashOk ? price.priceMinor : v.priceMinor;
    lines.push({
      variantId: v.id,
      productId: v.product.id,
      name: v.product.name as LocalizedText,
      variantName: (v.name as LocalizedText | null) ?? null,
      sku: v.sku,
      quantity: l.quantity,
      unitPriceMinor: unit,
      regularPriceMinor: v.priceMinor,
      flashSaleItemId: flashOk ? price.flash!.itemId : null,
      discountMinor: 0,
      totalMinor: unit * l.quantity,
      costMinor: v.costMinor,
      warrantyMonths: v.product.warrantyMonths,
      bundleId: l.bundleId ?? null,
      buildId: l.buildId ?? null,
      categoryId: v.product.categoryId,
      brandId: v.product.brandId,
      serialKind: v.product.serialKind,
    });
  }
  const subtotal = lines.reduce((n, l) => n + l.totalMinor, 0);

  // Bundles: the saving applies when every item of the bundle is in the basket under that bundle.
  let bundleSavings = 0;
  const bundleIds = [...new Set(lines.map((l) => l.bundleId).filter((b): b is string => Boolean(b)))];
  if (bundleIds.length) {
    const bundles = await db.bundle.findMany({ where: { id: { in: bundleIds }, isActive: true }, include: { items: true } });
    for (const b of bundles) {
      if ((b.startsAt && b.startsAt > input.now) || (b.endsAt && b.endsAt <= input.now)) continue;
      const own = lines.filter((l) => l.bundleId === b.id);
      const sets = Math.min(...b.items.map((bi) => Math.floor((own.find((l) => l.variantId === bi.variantId)?.quantity ?? 0) / bi.quantity)));
      if (!Number.isFinite(sets) || sets <= 0) continue;
      const setValue = b.items.reduce((n, bi) => n + (own.find((l) => l.variantId === bi.variantId)?.unitPriceMinor ?? 0) * bi.quantity, 0);
      const saving = Math.min(setValue, b.discountMinor ?? percentOf(setValue, b.discountPercent ?? 0)) * sets;
      const shares = allocate(saving, own.map((l) => l.totalMinor - l.discountMinor));
      own.forEach((l, i) => (l.discountMinor += shares[i]!));
      bundleSavings += saving;
    }
  }

  // One promotion: the typed code, else the best automatic one.
  let promotion: Quote["promotion"] = null;
  const afterBundles = subtotal - bundleSavings;
  const promos = await db.promotion.findMany({
    where: input.promoCode ? { code: input.promoCode.trim().toUpperCase() } : { isAutomatic: true, isActive: true },
  });
  if (input.promoCode && promos.length === 0) problems.push({ code: "promo_invalid" });
  const candidates: { p: (typeof promos)[number]; amount: number; free: boolean }[] = [];
  for (const p of promos) {
    const typed = Boolean(input.promoCode);
    const fail = (code: QuoteProblem["code"], detail?: number) => typed && problems.push({ code, detail } as QuoteProblem);
    if (!p.isActive || (p.channel !== "BOTH" && p.channel !== input.channel)) {
      fail("promo_invalid");
      continue;
    }
    if ((p.startsAt && p.startsAt > input.now) || (p.endsAt && p.endsAt <= input.now)) {
      fail("promo_expired");
      continue;
    }
    if (p.usageLimit !== null && p.usedCount >= p.usageLimit) {
      fail("promo_used_up");
      continue;
    }
    if (p.perCustomerLimit !== null && input.customerId) {
      const used = await db.promotionRedemption.count({ where: { promotionId: p.id, customerId: input.customerId } });
      if (used >= p.perCustomerLimit) {
        fail("promo_used_up");
        continue;
      }
    }
    if (afterBundles < p.minSubtotalMinor) {
      fail("promo_min_subtotal", p.minSubtotalMinor);
      continue;
    }
    const scope = (p.appliesTo ?? {}) as { categoryIds?: string[]; brandIds?: string[]; productIds?: string[] };
    const scoped = Boolean(scope.categoryIds?.length || scope.brandIds?.length || scope.productIds?.length);
    const eligible = lines.filter(
      (l) => !l.flashSaleItemId && (!scoped || scope.categoryIds?.includes(l.categoryId) || scope.brandIds?.includes(l.brandId) || scope.productIds?.includes(l.productId)),
    );
    const base = eligible.reduce((n, l) => n + l.totalMinor - l.discountMinor, 0);
    if (p.kind !== "FREE_SHIPPING" && base <= 0) {
      fail("promo_not_applicable");
      continue;
    }
    let amount = p.kind === "PERCENT" ? percentOf(base, p.value) : p.kind === "FIXED" ? Math.min(p.value, base) : 0;
    if (p.maxDiscountMinor !== null) amount = Math.min(amount, p.maxDiscountMinor);
    candidates.push({ p, amount, free: p.kind === "FREE_SHIPPING" });
  }
  const best = candidates.sort((a, b) => b.amount - a.amount)[0];
  if (best) {
    const scope = (best.p.appliesTo ?? {}) as { categoryIds?: string[]; brandIds?: string[]; productIds?: string[] };
    const scoped = Boolean(scope.categoryIds?.length || scope.brandIds?.length || scope.productIds?.length);
    const eligible = lines.filter((l) => !l.flashSaleItemId && (!scoped || scope.categoryIds?.includes(l.categoryId) || scope.brandIds?.includes(l.brandId) || scope.productIds?.includes(l.productId)));
    const shares = allocate(best.amount, eligible.map((l) => l.totalMinor - l.discountMinor));
    eligible.forEach((l, i) => (l.discountMinor += shares[i]!));
    promotion = { id: best.p.id, code: best.p.code, name: pickText(best.p.name as LocalizedText, input.locale), kind: best.p.kind, amountMinor: best.amount, freeShipping: best.free };
  }
  const discount = bundleSavings + (promotion?.amountMinor ?? 0);

  // Loyalty points (signed-in customers only), worth at most a share of the goods.
  const loyalty = await getSetting(db, "loyalty");
  let pointsUsed = 0;
  let pointsMinor = 0;
  const goods = subtotal - discount;
  if (input.pointsToUse && input.pointsToUse > 0) {
    const customer = input.customerId ? await db.customer.findUnique({ where: { id: input.customerId } }) : null;
    if (!loyalty.enabled || !customer) problems.push({ code: "points_not_allowed" });
    else if (input.pointsToUse < loyalty.minRedeemPoints) problems.push({ code: "points_below_minimum", detail: loyalty.minRedeemPoints });
    else if (input.pointsToUse > customer.loyaltyPoints) problems.push({ code: "points_too_many", detail: customer.loyaltyPoints });
    else {
      const cap = Math.floor(percentOf(goods, loyalty.maxRedeemPercent) / Math.max(1, loyalty.pointValueMinor));
      pointsUsed = Math.min(input.pointsToUse, cap);
      pointsMinor = pointsUsed * loyalty.pointValueMinor;
    }
  }
  if (pointsMinor > 0) {
    const shares = allocate(pointsMinor, lines.map((l) => l.totalMinor - l.discountMinor));
    lines.forEach((l, i) => (l.discountMinor += shares[i]!));
  }
  for (const l of lines) l.totalMinor = l.unitPriceMinor * l.quantity - l.discountMinor;

  // Delivery.
  let shipping = 0;
  let delivery: Quote["delivery"] = null;
  if (input.fulfillment === "DELIVERY") {
    const zone = await findZone(db, input.city);
    if (!zone) problems.push({ code: "no_delivery_zone" });
    else {
      const goodsAfter = goods - pointsMinor;
      shipping = promotion?.freeShipping || (zone.freeOverMinor !== null && goodsAfter >= zone.freeOverMinor) ? 0 : zone.priceMinor;
      delivery = { zoneId: zone.id, name: pickText(zone.name as LocalizedText, input.locale), etaDaysMin: zone.etaDaysMin, etaDaysMax: zone.etaDaysMax, freeOverMinor: zone.freeOverMinor };
    }
  }
  const total = Math.max(0, subtotal - discount - pointsMinor + shipping);
  const tax = await getSetting(db, "tax");
  const checkout = await getSetting(db, "checkout");
  if (input.channel === "ONLINE" && checkout.minOrderMinor > 0 && subtotal < checkout.minOrderMinor) problems.push({ code: "below_minimum", detail: checkout.minOrderMinor });

  // Gift card: a way to pay, applied last.
  let giftCard: Quote["giftCard"] = null;
  if (input.giftCardCode) {
    const card = await db.giftCard.findUnique({ where: { codeHash: giftCardHash(input.giftCardCode) } });
    if (!card || card.status !== "ACTIVE" || (card.expiresAt && card.expiresAt <= input.now)) problems.push({ code: "gift_card_invalid" });
    else if (card.balanceMinor <= 0) problems.push({ code: "gift_card_empty" });
    else giftCard = { id: card.id, last4: card.last4, appliedMinor: Math.min(card.balanceMinor, total), balanceMinor: card.balanceMinor };
  }
  const due = total - (giftCard?.appliedMinor ?? 0);
  return {
    lines,
    subtotalMinor: subtotal,
    bundleSavingsMinor: bundleSavings,
    promotion,
    discountMinor: discount,
    pointsUsed,
    pointsMinor,
    shippingMinor: shipping,
    delivery,
    totalMinor: total,
    vatMinor: includedTax(total, tax.vatPercent),
    vatPercent: tax.vatPercent,
    giftCard,
    dueMinor: due,
    pointsToEarn: loyalty.enabled && input.customerId ? Math.floor((due / 100) * loyalty.pointsPerShekel) : 0,
    problems,
  };
}
