import { canMove, ORDER_FLOW, ORDER_STATUS_LABELS, pickText, type LocalizedText, type OrderStatus } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import type { Tx } from "../../lib/db";
import { HttpError } from "../../lib/errors";
import { getSetting } from "../../lib/settings";
import { consumeOrder, publishStock, releaseOrder, reserveForOrder, onlineWarehouses, StockEffects, OutOfStock } from "../inventory/service";
import { invoiceForOrder } from "../invoices/service";
import { notifyCustomer, queueMessage } from "../notifications/outbox";

/**
 * The life of an online order after it is placed: paid (stock leaves the shelves, invoice, points,
 * messages), moved through preparation and delivery or pickup, cancelled (everything held is given
 * back) or expired when nobody paid in time.
 */

export const orderUrl = (svc: Services, number: string, locale: string) => `${svc.env.PUBLIC_WEB_URL.replace(/\/$/, "")}/${locale}/track?order=${encodeURIComponent(number)}`;

async function lockOrder(tx: Tx, orderId: string) {
  await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
  return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, customer: true, pickupBranch: true } });
}

export interface PaidResult {
  paid: boolean;
  /** The money arrived after the order was cancelled and its stock could not be held again. */
  refundNeeded: boolean;
}

/** Called once a payment is confirmed (inside the payment's transaction). Safe to call twice. */
export async function markOrderPaid(svc: Services, tx: Tx, effects: StockEffects, orderId: string): Promise<PaidResult> {
  const order = await lockOrder(tx, orderId);
  const now = svc.now();
  if (order.status !== "PENDING_PAYMENT" && order.status !== "CANCELLED") return { paid: true, refundNeeded: false };

  const due = order.totalMinor - order.giftCardMinor;
  const captured = await tx.payment.aggregate({ where: { orderId, status: { in: ["CAPTURED", "PARTIALLY_REFUNDED"] }, provider: { notIn: ["GIFT_CARD", "STORE_CREDIT"] } }, _sum: { amountMinor: true } });
  if ((captured._sum.amountMinor ?? 0) < due) return { paid: false, refundNeeded: false };

  if (order.status === "CANCELLED") {
    // Paid after the hold ran out: take the stock again if it is still there.
    try {
      await reserveOrderAgain(tx, effects, order.id, order.items, now);
      await tx.order.update({ where: { id: orderId }, data: { status: "PENDING_PAYMENT", cancelledAt: null } });
      await tx.orderEvent.create({ data: { orderId, status: "PENDING_PAYMENT", note: "Payment arrived after the hold expired; stock was still available", visibleToCustomer: false } });
    } catch (err) {
      if (!(err instanceof OutOfStock)) throw err;
      await tx.orderEvent.create({ data: { orderId, note: "Payment arrived after the order expired and the stock is gone: the payment must be refunded", visibleToCustomer: false } });
      return { paid: false, refundNeeded: true };
    }
  }

  await consumeOrder(tx, effects, orderId);
  const loyalty = await getSetting(tx, "loyalty");
  let earned = 0;
  if (order.customerId && loyalty.enabled && order.customer?.userId) {
    earned = Math.floor(((order.totalMinor - order.giftCardMinor) / 100) * loyalty.pointsPerShekel);
    if (earned > 0) {
      await tx.loyaltyTransaction.create({
        data: { customerId: order.customerId, points: earned, kind: "EARN", orderId, expiresAt: loyalty.expiryMonths ? new Date(now.getTime() + loyalty.expiryMonths * 30 * 86_400_000) : null },
      });
      await tx.customer.update({ where: { id: order.customerId }, data: { loyaltyPoints: { increment: earned } } });
    }
  }
  if (order.customerId) {
    await tx.customer.update({ where: { id: order.customerId }, data: { totalSpentMinor: { increment: order.totalMinor }, orderCount: { increment: 1 }, lastPurchaseAt: now } });
  }
  for (const item of order.items) {
    if (item.warrantyMonths > 0) {
      await tx.warranty.create({
        data: { customerId: order.customerId, kind: "STORE", orderItemId: item.id, productName: item.name as never, startsAt: now, endsAt: new Date(now.getTime() + item.warrantyMonths * 30.44 * 86_400_000) },
      });
    }
  }
  await tx.order.update({ where: { id: orderId }, data: { status: "PAID", paidAt: now, expiresAt: null, pointsEarned: earned } });
  await tx.orderEvent.create({ data: { orderId, status: "PAID" } });
  await invoiceForOrder(tx, orderId);

  const pickup = order.fulfillment === "PICKUP";
  const eta = order.etaFrom && order.etaTo ? `${order.etaFrom.toISOString().slice(0, 10)} – ${order.etaTo.toISOString().slice(0, 10)}` : "";
  await notifyCustomer(
    tx,
    { email: order.email, phone: order.phone, locale: order.locale, customerId: order.customerId, smsOptIn: order.customer?.smsOptIn, whatsappOptIn: order.customer?.whatsappOptIn },
    "order_paid",
    { name: order.name, number: order.number, totalMinor: order.totalMinor, pickup, branch: order.pickupBranch ? pickText(order.pickupBranch.name as LocalizedText, order.locale as "ar") : "", eta, url: orderUrl(svc, order.number, order.locale) },
  );
  const notes = await getSetting(tx, "notifications");
  if (notes.newOrderAlerts && notes.ownerEmail) {
    await queueMessage(tx, {
      channel: "EMAIL",
      to: notes.ownerEmail,
      template: "staff_new_order",
      locale: "en",
      payload: { number: order.number, name: order.name, totalMinor: order.totalMinor, items: order.items.reduce((n, i) => n + i.quantity, 0), pickup, url: `${svc.env.PUBLIC_WEB_URL.replace(/\/$/, "")}/admin/orders/${order.id}` },
    });
  }
  return { paid: true, refundNeeded: false };
}

async function reserveOrderAgain(tx: Tx, effects: StockEffects, orderId: string, items: { variantId: string; quantity: number }[], now: Date) {
  await reserveForOrder(tx, effects, { orderId, lines: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })), warehouseIds: await onlineWarehouses(tx), expiresAt: new Date(now.getTime() + 15 * 60_000) });
}

/**
 * Gives back what an unpaid or cancelled order held: stock, flash-sale allowance, promotion use,
 * gift card balance and loyalty points. Money already taken is refunded separately.
 */
async function undoHolds(tx: Tx, effects: StockEffects, orderId: string, actorId?: string | null) {
  await releaseOrder(tx, effects, orderId, actorId ?? undefined);
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  for (const item of order.items) {
    if (item.flashSaleItemId) {
      await tx.flashSaleItem.updateMany({ where: { id: item.flashSaleItemId, soldCount: { gte: item.quantity } }, data: { soldCount: { decrement: item.quantity } } });
    }
  }
  const redemption = await tx.promotionRedemption.findFirst({ where: { orderId } });
  if (redemption) {
    await tx.promotionRedemption.delete({ where: { id: redemption.id } });
    await tx.promotion.updateMany({ where: { id: redemption.promotionId, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } });
  }
  const gift = await tx.giftCardTransaction.findMany({ where: { orderId, kind: "REDEEM" } });
  for (const g of gift) {
    await tx.giftCard.update({ where: { id: g.giftCardId }, data: { balanceMinor: { increment: -g.amountMinor } } });
    await tx.giftCardTransaction.create({ data: { giftCardId: g.giftCardId, amountMinor: -g.amountMinor, kind: "REFUND", orderId, actorId } });
  }
  await tx.payment.updateMany({ where: { orderId, provider: "GIFT_CARD", status: "CAPTURED" }, data: { status: "REFUNDED" } });
  if (order.customerId && order.pointsUsed > 0) {
    await tx.loyaltyTransaction.create({ data: { customerId: order.customerId, points: order.pointsUsed, kind: "REVERSE", orderId, note: "Order cancelled" } });
    await tx.customer.update({ where: { id: order.customerId }, data: { loyaltyPoints: { increment: order.pointsUsed } } });
  }
  if (order.customerId && order.pointsEarned > 0) {
    const customer = await tx.customer.findUniqueOrThrow({ where: { id: order.customerId } });
    const take = Math.min(order.pointsEarned, customer.loyaltyPoints);
    if (take > 0) {
      await tx.loyaltyTransaction.create({ data: { customerId: order.customerId, points: -take, kind: "REVERSE", orderId, note: "Order cancelled" } });
      await tx.customer.update({ where: { id: order.customerId }, data: { loyaltyPoints: { decrement: take } } });
    }
  }
  if (order.paidAt && order.customerId) {
    await tx.customer.update({ where: { id: order.customerId }, data: { totalSpentMinor: { decrement: order.totalMinor }, orderCount: { decrement: 1 } } });
  }
  await tx.warranty.updateMany({ where: { orderItem: { orderId }, voidedAt: null }, data: { voidedAt: new Date() } });
}

/** Cancels an order. Returns the captured card payments that need refunding. */
export async function cancelOrder(svc: Services, tx: Tx, effects: StockEffects, orderId: string, reason: string, actorId?: string | null) {
  const order = await lockOrder(tx, orderId);
  if (order.status === "CANCELLED") return [];
  if (!canMove(ORDER_FLOW, order.status as OrderStatus, "CANCELLED")) throw new HttpError(409, "cannot_cancel", "This order can no longer be cancelled; use a return instead");
  // Stock already consumed by a paid order goes back on the shelf it came from.
  if (order.paidAt) {
    const sold = await tx.stockMovement.findMany({ where: { refType: "order", refId: orderId, reason: "SALE_ONLINE" } });
    for (const m of sold) {
      await tx.inventoryLevel.update({ where: { warehouseId_variantId: { warehouseId: m.warehouseId, variantId: m.variantId } }, data: { onHand: { increment: -m.quantity } } });
      await tx.stockMovement.create({ data: { variantId: m.variantId, warehouseId: m.warehouseId, quantity: -m.quantity, reason: "RETURN", refType: "order", refId: orderId, actorId, note: "Order cancelled" } });
      effects.touch(m.variantId, m.warehouseId);
    }
  }
  await undoHolds(tx, effects, orderId, actorId);
  await tx.order.update({ where: { id: orderId }, data: { status: "CANCELLED", cancelledAt: svc.now(), expiresAt: null } });
  await tx.orderEvent.create({ data: { orderId, status: "CANCELLED", note: reason.slice(0, 300), actorId } });
  const toRefund = await tx.payment.findMany({ where: { orderId, status: { in: ["CAPTURED", "PARTIALLY_REFUNDED"] }, provider: { notIn: ["GIFT_CARD", "STORE_CREDIT"] } } });
  // Unfinished payment pages can no longer complete this order.
  await tx.payment.updateMany({ where: { orderId, status: "PENDING" }, data: { status: "CANCELLED" } });
  await notifyCustomer(
    tx,
    { email: order.email, phone: order.phone, locale: order.locale, customerId: order.customerId, smsOptIn: order.customer?.smsOptIn, whatsappOptIn: order.customer?.whatsappOptIn },
    "order_cancelled",
    { name: order.name, number: order.number, reason: actorId ? reason : "", refunded: toRefund.length > 0 },
  );
  return toRefund;
}

/** Moves a paid order along its way (staff). */
export async function setOrderStatus(
  svc: Services,
  orderId: string,
  to: OrderStatus,
  opts: { actorId: string; note?: string; carrier?: string; trackingNumber?: string; trackingUrl?: string },
) {
  if (to === "CANCELLED" || to === "REFUNDED" || to === "PAID") throw new HttpError(400, "use_dedicated_action", "Use cancel or refund for this");
  return svc.db.$transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    const from = order.status as OrderStatus;
    if (!canMove(ORDER_FLOW, from, to)) throw new HttpError(409, "bad_transition", `An order that is ${from} cannot become ${to}`);
    if (to === "READY_FOR_PICKUP" && order.fulfillment !== "PICKUP") throw new HttpError(409, "not_pickup", "This order is delivered, not picked up");
    if (to === "SHIPPED" && order.fulfillment !== "DELIVERY") throw new HttpError(409, "not_delivery", "This order is picked up, not delivered");
    const now = svc.now();
    if (to === "SHIPPED") {
      await tx.shipment.create({ data: { orderId, carrier: opts.carrier || "Courier", trackingNumber: opts.trackingNumber, trackingUrl: opts.trackingUrl, status: "SHIPPED", shippedAt: now } });
    }
    if (to === "DELIVERED") await tx.shipment.updateMany({ where: { orderId, status: "SHIPPED" }, data: { status: "DELIVERED", deliveredAt: now } });
    await tx.order.update({ where: { id: orderId }, data: { status: to, ...(to === "COMPLETED" ? { completedAt: now } : {}) } });
    await tx.orderEvent.create({ data: { orderId, status: to, note: opts.note?.slice(0, 300), actorId: opts.actorId } });
    if (to !== "PROCESSING") {
      const label = ORDER_STATUS_LABELS[to];
      await notifyCustomer(
        tx,
        { email: order.email, phone: order.phone, locale: order.locale, customerId: order.customerId, smsOptIn: order.customer?.smsOptIn, whatsappOptIn: order.customer?.whatsappOptIn },
        "order_status",
        { name: order.name, number: order.number, statusEn: label.en, statusAr: label.ar, statusHe: label.he, trackingUrl: opts.trackingUrl ?? "", url: orderUrl(svc, order.number, order.locale) },
      );
    }
    svc.events.publish({ type: "order.updated", orderId, number: order.number });
    return { status: to };
  });
}

/**
 * Cancels unpaid orders whose hold ran out. A payment still open at the provider is asked about
 * first (a lost webhook must not cancel a paid order).
 */
export async function expireOrders(svc: Services, refresh: (paymentId: string) => Promise<unknown>) {
  const now = svc.now();
  const due = await svc.db.order.findMany({ where: { status: "PENDING_PAYMENT", expiresAt: { lt: now } }, select: { id: true, number: true }, take: 50 });
  let expired = 0;
  for (const o of due) {
    const open = await svc.db.payment.findMany({ where: { orderId: o.id, status: "PENDING", provider: { notIn: ["SANDBOX", "GIFT_CARD"] } }, select: { id: true } });
    for (const p of open) await refresh(p.id).catch((err) => svc.logger.warn({ err, paymentId: p.id }, "payment lookup before expiry failed"));
    const effects = new StockEffects();
    const done = await svc.db.$transaction(async (tx) => {
      const fresh = await tx.order.findUniqueOrThrow({ where: { id: o.id }, select: { status: true, expiresAt: true } });
      if (fresh.status !== "PENDING_PAYMENT" || !fresh.expiresAt || fresh.expiresAt >= now) return false;
      await cancelOrder(svc, tx, effects, o.id, "Payment was not completed in time");
      return true;
    });
    if (done) {
      expired++;
      await publishStock(svc, effects);
      svc.events.publish({ type: "order.updated", orderId: o.id, number: o.number });
    }
  }
  return expired;
}

/**
 * Records which units (IMEI or serial number) were packed for an order line. A unit must come from
 * the location the order's stock was taken from, so each location's unit list keeps matching its count.
 */
export async function attachUnits(svc: Services, tx: Tx, orderId: string, orderItemId: string, serialUnitIds: string[]) {
  const item = await tx.orderItem.findFirst({ where: { id: orderItemId, orderId } });
  if (!item) throw new HttpError(404, "not_found", "Not found");
  const already = await tx.serialUnit.count({ where: { orderItemId: item.id } });
  if (already + serialUnitIds.length > item.quantity) throw new HttpError(409, "too_many_units", `This line has ${item.quantity} units`);
  const taken = await tx.reservation.findMany({ where: { orderId, variantId: item.variantId, status: "CONSUMED" }, select: { warehouseId: true } });
  const from = [...new Set(taken.map((r) => r.warehouseId))];
  const now = svc.now();
  const updated = await tx.serialUnit.updateMany({ where: { id: { in: serialUnitIds }, variantId: item.variantId, status: "IN_STOCK", warehouseId: { in: from } }, data: { status: "SOLD", soldAt: now, orderItemId: item.id, warehouseId: null } });
  if (updated.count !== serialUnitIds.length) throw new HttpError(409, "unit_unavailable", "A unit is not in stock at the location this order was packed from");
  const units = await tx.serialUnit.findMany({ where: { id: { in: serialUnitIds } } });
  // The warranty rows made at payment carry no unit yet: attach units to them in order.
  const open = await tx.warranty.findMany({ where: { orderItemId: item.id, serialUnitId: null, voidedAt: null }, orderBy: { createdAt: "asc" } });
  for (const [i, u] of units.entries()) {
    const w = open[i];
    if (w) await tx.warranty.update({ where: { id: w.id }, data: { serialUnitId: u.id, imei: u.imei, serial: u.serial } });
  }
}

/** Units that can be packed for an order line: in stock where the order's stock was taken from. */
export async function unitsForLine(tx: Tx | Services["db"], orderId: string, orderItemId: string) {
  const item = await tx.orderItem.findFirst({ where: { id: orderItemId, orderId } });
  if (!item) return [];
  const taken = await tx.reservation.findMany({ where: { orderId, variantId: item.variantId, status: "CONSUMED" }, select: { warehouseId: true } });
  return tx.serialUnit.findMany({ where: { variantId: item.variantId, status: "IN_STOCK", warehouseId: { in: [...new Set(taken.map((r) => r.warehouseId))] } }, select: { id: true, imei: true, serial: true, warehouseId: true }, orderBy: { receivedAt: "asc" }, take: 50 });
}
