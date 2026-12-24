import { addressSchema, contactSchema, isLocale, normalizeText, type Locale } from "@orbyte/shared";
import type { Request, Response } from "express";
import { z } from "zod";
import type { Services } from "../../lib/context";
import { randomToken, sha256 } from "../../lib/crypto";
import type { Tx } from "../../lib/db";
import { HttpError } from "../../lib/errors";
import { nextNumber } from "../../lib/numbering";
import { getSetting } from "../../lib/settings";
import { onlineWarehouses, publishStock, reserveForOrder, StockEffects } from "../inventory/service";
import { markOrderPaid } from "../orders/service";
import { startPayment } from "../payments/service";
import { findCart } from "./cart";
import { addWorkingDays, quote, type QuoteProblem } from "./quote";

export const placeOrderBody = z
  .object({
    contact: contactSchema,
    fulfillment: z.enum(["DELIVERY", "PICKUP"]),
    address: addressSchema.optional(),
    pickupBranchId: z.string().max(40).optional(),
    promoCode: z.string().trim().max(40).optional(),
    giftCardCode: z.string().trim().max(40).optional(),
    pointsToUse: z.number().int().min(0).max(1_000_000).optional(),
    provider: z.string().max(20),
    notes: z.string().trim().max(500).optional(),
    companyName: z.string().trim().max(120).optional(),
    companyNumber: z.string().trim().regex(/^\d{8,9}$/).optional(),
    optIn: z.object({ email: z.boolean(), sms: z.boolean(), whatsapp: z.boolean() }).partial().optional(),
    /** Cart total the shopper saw; the order is refused if the price changed meanwhile. */
    expectedTotalMinor: z.number().int().min(0).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.fulfillment === "DELIVERY" && !v.address) ctx.addIssue({ code: "custom", path: ["address"], message: "A delivery address is required" });
    if (v.fulfillment === "PICKUP" && !v.pickupBranchId) ctx.addIssue({ code: "custom", path: ["pickupBranchId"], message: "Choose a store for pickup" });
  });

export type PlaceOrderBody = z.infer<typeof placeOrderBody>;

const BLOCKING: QuoteProblem["code"][] = [
  "unavailable",
  "promo_invalid",
  "promo_expired",
  "promo_used_up",
  "promo_min_subtotal",
  "promo_not_applicable",
  "gift_card_invalid",
  "gift_card_empty",
  "points_not_allowed",
  "points_below_minimum",
  "points_too_many",
  "no_delivery_zone",
  "below_minimum",
];

/** The customer record an order belongs to: the signed-in customer, or one found or made from the contact details. */
async function customerFor(tx: Tx, req: Request, body: PlaceOrderBody, locale: Locale, now: Date) {
  const optIn = body.optIn ?? {};
  const consent = optIn.email || optIn.sms || optIn.whatsapp ? { consentAt: now } : {};
  const grant = { ...(optIn.email ? { emailOptIn: true } : {}), ...(optIn.sms ? { smsOptIn: true } : {}), ...(optIn.whatsapp ? { whatsappOptIn: true } : {}), ...consent };
  if (req.ctx.customer) {
    return tx.customer.update({ where: { id: req.ctx.customer.customerId }, data: grant });
  }
  const email = body.contact.email.toLowerCase();
  const existing = (await tx.customer.findUnique({ where: { email } })) ?? (await tx.customer.findUnique({ where: { phone: body.contact.phone } }));
  if (existing) return tx.customer.update({ where: { id: existing.id }, data: grant });
  return tx.customer.create({ data: { name: body.contact.name, email, phone: body.contact.phone, locale, source: "ONLINE", ...grant } });
}

export async function placeOrder(svc: Services, req: Request, _res: Response, body: PlaceOrderBody) {
  const locale: Locale = isLocale(req.ctx.locale) ? req.ctx.locale : "ar";
  const checkout = await getSetting(svc.db, "checkout");
  if (!req.ctx.customer && !checkout.guestCheckout) throw new HttpError(401, "sign_in_required", "Sign in to place an order");
  if (body.fulfillment === "PICKUP" && !checkout.pickup) throw new HttpError(400, "pickup_off", "Store pickup is not available right now");
  if (body.fulfillment === "DELIVERY" && !checkout.delivery) throw new HttpError(400, "delivery_off", "Delivery is not available right now");
  if (!svc.payments.get(body.provider) && body.provider !== "none") throw new HttpError(400, "provider_unavailable", "This payment method is not available");
  const cart = await findCart(svc.db, req);
  if (!cart || cart.items.length === 0) throw new HttpError(400, "cart_empty", "Your cart is empty");

  const now = svc.now();
  const trackingToken = randomToken(24);
  const effects = new StockEffects();
  const placed = await svc.db.$transaction(
    async (tx) => {
      const customer = await customerFor(tx, req, body, locale, now);
      const q = await quote(tx, {
        lines: cart.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity, bundleId: i.bundleId, buildId: i.buildId })),
        promoCode: body.promoCode,
        giftCardCode: body.giftCardCode,
        pointsToUse: req.ctx.customer ? body.pointsToUse : undefined,
        fulfillment: body.fulfillment,
        city: body.address?.city,
        customerId: req.ctx.customer ? customer.id : null,
        channel: "ONLINE",
        locale,
        now,
      });
      const blocking = q.problems.filter((p) => BLOCKING.includes(p.code));
      if (blocking.length) throw new HttpError(400, "checkout_problem", "Some details need attention", blocking);
      if (q.lines.length === 0) throw new HttpError(400, "cart_empty", "Your cart is empty");
      if (body.expectedTotalMinor !== undefined && body.expectedTotalMinor !== q.totalMinor) {
        throw new HttpError(409, "price_changed", "Prices changed since you opened checkout. Please review the new total.", { totalMinor: q.totalMinor });
      }
      if (q.dueMinor > 0 && body.provider === "none") throw new HttpError(400, "provider_required", "Choose how to pay");

      // Flash-sale allowance and promotion uses are taken now, so two shoppers cannot both get the last one.
      for (const l of q.lines) {
        if (!l.flashSaleItemId) continue;
        const n = await tx.$executeRaw`UPDATE "FlashSaleItem" SET "soldCount" = "soldCount" + ${l.quantity}
          WHERE "id" = ${l.flashSaleItemId} AND ("quantityLimit" IS NULL OR "soldCount" + ${l.quantity} <= "quantityLimit")`;
        if (n === 0) throw new HttpError(409, "flash_sold_out", "The sale price of an item has just sold out. Please review your cart.");
      }
      if (q.promotion) {
        const n = await tx.$executeRaw`UPDATE "Promotion" SET "usedCount" = "usedCount" + 1
          WHERE "id" = ${q.promotion.id} AND ("usageLimit" IS NULL OR "usedCount" < "usageLimit")`;
        if (n === 0) throw new HttpError(409, "promo_used_up", "This code has just been used up");
      }

      let pickupBranch = null;
      let branchWarehouses: string[] = [];
      if (body.fulfillment === "PICKUP") {
        pickupBranch = await tx.branch.findFirst({ where: { id: body.pickupBranchId, isActive: true, isPickupPoint: true }, include: { warehouses: { where: { isActive: true } } } });
        if (!pickupBranch) throw new HttpError(400, "bad_branch", "This store does not offer pickup");
        branchWarehouses = pickupBranch.warehouses.map((w) => w.id);
      }
      const online = await onlineWarehouses(tx);
      const warehouseIds = [...branchWarehouses, ...online.filter((w) => !branchWarehouses.includes(w))];

      // When pickup, is everything already in that store?
      let allInBranch = false;
      if (pickupBranch) {
        const levels = await tx.inventoryLevel.findMany({ where: { warehouseId: { in: branchWarehouses }, variantId: { in: q.lines.map((l) => l.variantId) } } });
        allInBranch = q.lines.every((l) => levels.filter((x) => x.variantId === l.variantId).reduce((n, x) => n + x.onHand - x.reserved, 0) >= l.quantity);
      }
      const etaFrom = body.fulfillment === "DELIVERY" ? addWorkingDays(now, q.delivery!.etaDaysMin) : allInBranch ? now : addWorkingDays(now, 1);
      const etaTo = body.fulfillment === "DELIVERY" ? addWorkingDays(now, q.delivery!.etaDaysMax) : allInBranch ? new Date(now.getTime() + 3 * 3600_000) : addWorkingDays(now, 3);

      const order = await tx.order.create({
        data: {
          number: await nextNumber(tx, "order"),
          customerId: customer.id,
          name: body.contact.name,
          email: body.contact.email.toLowerCase(),
          phone: body.contact.phone,
          locale,
          fulfillment: body.fulfillment,
          pickupBranchId: pickupBranch?.id ?? null,
          shippingAddress: body.fulfillment === "DELIVERY" ? ({ ...body.address, cityKey: normalizeText(body.address!.city) } as never) : undefined,
          deliveryZoneId: q.delivery?.zoneId ?? null,
          etaFrom,
          etaTo,
          subtotalMinor: q.subtotalMinor,
          discountMinor: q.discountMinor,
          shippingMinor: q.shippingMinor,
          giftCardMinor: q.giftCard?.appliedMinor ?? 0,
          pointsMinor: q.pointsMinor,
          pointsUsed: q.pointsUsed,
          totalMinor: q.totalMinor,
          vatMinor: q.vatMinor,
          vatPercent: q.vatPercent,
          promoCode: q.promotion?.code ?? null,
          companyName: body.companyName || null,
          companyNumber: body.companyNumber || null,
          notes: body.notes || null,
          trackingTokenHash: sha256(trackingToken),
          expiresAt: new Date(now.getTime() + checkout.holdMinutes * 60_000),
          items: {
            create: q.lines.map((l) => ({
              productId: l.productId,
              variantId: l.variantId,
              name: l.name as never,
              variantName: (l.variantName ?? undefined) as never,
              sku: l.sku,
              quantity: l.quantity,
              unitPriceMinor: l.unitPriceMinor,
              discountMinor: l.discountMinor,
              totalMinor: l.totalMinor,
              costMinor: l.costMinor,
              warrantyMonths: l.warrantyMonths,
              bundleId: l.bundleId,
              buildId: l.buildId,
              flashSaleItemId: l.flashSaleItemId,
            })),
          },
          events: { create: { status: "PENDING_PAYMENT", note: "Order placed" } },
        },
      });

      await reserveForOrder(tx, effects, { orderId: order.id, lines: q.lines, warehouseIds, expiresAt: order.expiresAt! });

      if (q.promotion) await tx.promotionRedemption.create({ data: { promotionId: q.promotion.id, orderId: order.id, customerId: customer.id, amountMinor: q.promotion.amountMinor } });
      if (q.giftCard && q.giftCard.appliedMinor > 0) {
        const n = await tx.$executeRaw`UPDATE "GiftCard" SET "balanceMinor" = "balanceMinor" - ${q.giftCard.appliedMinor}
          WHERE "id" = ${q.giftCard.id} AND "balanceMinor" >= ${q.giftCard.appliedMinor} AND "status" = 'ACTIVE'`;
        if (n === 0) throw new HttpError(409, "gift_card_changed", "The gift card balance changed. Please try again.");
        await tx.giftCardTransaction.create({ data: { giftCardId: q.giftCard.id, amountMinor: -q.giftCard.appliedMinor, kind: "REDEEM", orderId: order.id } });
        await tx.payment.create({ data: { orderId: order.id, provider: "GIFT_CARD", status: "CAPTURED", amountMinor: q.giftCard.appliedMinor, giftCardId: q.giftCard.id, capturedAt: now, cardLast4: q.giftCard.last4 } });
      }
      if (q.pointsUsed > 0) {
        const n = await tx.$executeRaw`UPDATE "Customer" SET "loyaltyPoints" = "loyaltyPoints" - ${q.pointsUsed} WHERE "id" = ${customer.id} AND "loyaltyPoints" >= ${q.pointsUsed}`;
        if (n === 0) throw new HttpError(409, "points_changed", "Your points balance changed. Please try again.");
        await tx.loyaltyTransaction.create({ data: { customerId: customer.id, points: -q.pointsUsed, kind: "REDEEM", orderId: order.id } });
      }
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.cart.update({ where: { id: cart.id }, data: { recoveredAt: cart.reminderSentAt ? now : undefined, promoCode: null } });
      if (q.dueMinor === 0) await markOrderPaid(svc, tx, effects, order.id);
      return { id: order.id, number: order.number, dueMinor: q.dueMinor, totalMinor: q.totalMinor };
    },
    { timeout: 20_000 },
  );
  await publishStock(svc, effects);
  svc.events.publish({ type: "order.created", orderId: placed.id, number: placed.number });
  if (placed.dueMinor === 0) {
    svc.events.publish({ type: "order.paid", orderId: placed.id, number: placed.number });
    return { orderId: placed.id, number: placed.number, trackingToken, totalMinor: placed.totalMinor, paid: true, payment: null };
  }
  const payment = await startPayment(svc, { orderId: placed.id, provider: body.provider, locale });
  return { orderId: placed.id, number: placed.number, trackingToken, totalMinor: placed.totalMinor, paid: false, payment };
}
