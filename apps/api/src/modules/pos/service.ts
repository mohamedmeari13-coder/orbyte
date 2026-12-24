import { includedTax, normalizeBarcode, normalizeImei, pickText, type Locale, type LocalizedText } from "@orbyte/shared";
import type { Services, StaffUser } from "../../lib/context";
import type { Tx } from "../../lib/db";
import { randomToken } from "../../lib/crypto";
import { badRequest, conflict, HttpError, notFound } from "../../lib/errors";
import { nextNumber } from "../../lib/numbering";
import { getSetting } from "../../lib/settings";
import { giftCardHash, quote } from "../checkout/quote";
import { creditNote, invoiceForPosSale } from "../invoices/service";
import { addStock, publishStock, StockEffects, takeStock } from "../inventory/service";
import { refundPayment } from "../payments/service";

/**
 * The till. A sale is one transaction: prices and promotions are worked out on the server with the
 * same rules as the website, stock is taken from the till's own location under row locks, each
 * serialised unit is recorded by IMEI or serial number, payments must add up to the total, and the
 * invoice-receipt is numbered in the same transaction. A sale queued while the till was offline
 * carries the till's own id, so sending it again records nothing twice.
 */

export const SERVICE_REPAIR_SKU = "SRV-REPAIR";
const round10 = (minor: number) => Math.round(minor / 10) * 10;

export interface SaleLineInput {
  variantId: string;
  quantity: number;
  serialUnitId?: string | null;
  /** A new unit price (needs pos.price_override). */
  unitPriceMinor?: number | null;
  /** A discount on this line, in agorot (needs pos.discount; above the setting's limit needs pos.price_override). */
  discountMinor?: number;
}
export interface SalePaymentInput {
  method: "CASH" | "CARD_TERMINAL" | "GIFT_CARD";
  amountMinor: number;
  tenderedMinor?: number;
  cardLast4?: string;
  cardBrand?: string;
  authCode?: string;
  installments?: number;
  giftCardCode?: string;
}
export interface SaleInput {
  offlineId: string;
  shiftId: string;
  customerId?: string | null;
  lines: SaleLineInput[];
  repairTicketId?: string | null;
  promoCode?: string | null;
  pointsToUse?: number;
  payments: SalePaymentInput[];
  note?: string | null;
  createdOfflineAt?: Date | null;
  exchangeOfId?: string | null;
  /** Value already credited by the return this sale replaces (an exchange). */
  exchangeCreditMinor?: number;
}

/** Finds what was scanned or typed: barcode, SKU, IMEI or serial number. */
export async function lookup(svc: Services, code: string, warehouseId: string, locale: Locale) {
  const raw = code.trim();
  const barcode = normalizeBarcode(raw);
  const imei = normalizeImei(raw);
  let unit = imei || raw.length >= 5 ? await svc.db.serialUnit.findFirst({ where: { OR: [...(imei ? [{ imei }, { imei2: imei }] : []), { serial: raw }] } }) : null;
  const variant = unit
    ? await svc.db.productVariant.findUnique({ where: { id: unit.variantId }, include: { product: { include: { brand: true } } } })
    : await svc.db.productVariant.findFirst({
        where: { isActive: true, OR: [...(barcode ? [{ barcode }] : []), { barcode: raw }, { sku: { equals: raw, mode: "insensitive" as const } }] },
        include: { product: { include: { brand: true } } },
      });
  if (!variant) return null;
  if (unit && unit.status !== "IN_STOCK") unit = { ...unit };
  const level = await svc.db.inventoryLevel.findUnique({ where: { warehouseId_variantId: { warehouseId, variantId: variant.id } } });
  return {
    variantId: variant.id,
    productId: variant.productId,
    sku: variant.sku,
    barcode: variant.barcode,
    name: `${variant.product.brand.name} ${pickText(variant.product.name as LocalizedText, locale)}`,
    options: variant.options as Record<string, string>,
    priceMinor: variant.priceMinor,
    serialKind: variant.product.serialKind,
    isService: variant.product.isService,
    warrantyMonths: variant.product.warrantyMonths,
    available: level ? level.onHand - level.reserved : 0,
    unit: unit ? { id: unit.id, imei: unit.imei, serial: unit.serial, status: unit.status, here: unit.warehouseId === warehouseId } : null,
  };
}

async function openShiftFor(tx: Tx, shiftId: string, createdOfflineAt: Date | null | undefined, now: Date, offlineHours: number) {
  const [shift] = await tx.$queryRaw<{ id: string; status: string; registerId: string; openedAt: Date; closedAt: Date | null }[]>`
    SELECT id, status, "registerId", "openedAt", "closedAt" FROM "RegisterShift" WHERE id = ${shiftId} FOR UPDATE`;
  if (!shift) throw notFound("The till shift was not found");
  if (shift.status !== "OPEN") {
    // A sale made offline before the shift was closed is still recorded on that shift.
    const at = createdOfflineAt?.getTime();
    const ok = at && at >= shift.openedAt.getTime() && shift.closedAt && at <= shift.closedAt.getTime() && now.getTime() - at <= offlineHours * 3_600_000;
    if (!ok) throw conflict("shift_closed", "This till is closed. Open a shift to sell.");
  }
  const register = await tx.register.findUniqueOrThrow({ where: { id: shift.registerId } });
  return { shift, register };
}

export async function createSale(svc: Services, staff: StaffUser, input: SaleInput, locale: Locale) {
  const existing = await svc.db.posSale.findUnique({ where: { offlineId: input.offlineId } });
  if (existing) return { id: existing.id, number: existing.number, duplicate: true, changeMinor: 0, storeCreditCode: null as string | null };
  if (!input.lines.length && !input.repairTicketId) throw badRequest("empty", "Add at least one item");
  for (const l of input.lines) {
    if (l.serialUnitId && l.quantity !== 1) throw badRequest("serial_quantity", "A line with an IMEI or serial number is one unit");
    if (l.unitPriceMinor != null && !staff.permissions.has("pos.price_override")) throw new HttpError(403, "forbidden", "Changing a price needs the price-override permission");
    if (l.discountMinor && !staff.permissions.has("pos.discount") && !staff.permissions.has("pos.price_override")) throw new HttpError(403, "forbidden", "Giving a discount needs the discount permission");
  }
  const now = svc.now();
  const effects = new StockEffects();
  const cfg = await getSetting(svc.db, "pos");
  const loyalty = await getSetting(svc.db, "loyalty");

  const result = await svc.db.$transaction(
    async (tx) => {
      const { shift, register } = await openShiftFor(tx, input.shiftId, input.createdOfflineAt, now, cfg.offlineHours);
      // Repair charge: the amount due on a finished repair becomes a service line.
      let repair: { id: string; number: string; dueMinor: number } | null = null;
      const lines = [...input.lines];
      if (input.repairTicketId) {
        const t = await tx.repairTicket.findUnique({ where: { id: input.repairTicketId } });
        if (!t || t.status !== "READY") throw conflict("repair_not_ready", "This repair is not ready for collection");
        if (t.posSaleId) throw conflict("repair_paid", "This repair was already paid");
        const due = t.warrantyStatus === "IN_WARRANTY" ? 0 : Math.max(0, (t.finalMinor ?? t.quoteMinor ?? 0) - t.depositMinor);
        const service = await tx.productVariant.findFirst({ where: { sku: SERVICE_REPAIR_SKU } });
        if (!service) throw conflict("no_repair_service", `Add a service product with SKU ${SERVICE_REPAIR_SKU} to charge repairs at the till`);
        if (due > 0) lines.push({ variantId: service.id, quantity: 1, unitPriceMinor: due, discountMinor: 0 });
        repair = { id: t.id, number: t.number, dueMinor: due };
      }

      const q = await quote(tx, { channel: "POS", lines: lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })), promoCode: input.promoCode, pointsToUse: input.pointsToUse, customerId: input.customerId ?? null, fulfillment: "PICKUP", locale, now });
      const blocking = q.problems.filter((p) => p.code !== "below_minimum" && p.code !== "no_delivery_zone");
      if (blocking.length) throw badRequest("sale_problem", `This sale cannot be completed: ${blocking.map((p) => p.code).join(", ")}`, { problems: blocking });

      // Lines as the till set them: price changes and manual discounts on top of the quote.
      const quoted = new Map(q.lines.map((l) => [l.variantId, { ...l }]));
      const saleLines = lines.map((input) => {
        const base = quoted.get(input.variantId);
        if (!base) throw badRequest("unavailable", "An item is not for sale");
        const share = base.quantity ? Math.round((base.discountMinor * input.quantity) / base.quantity) : 0;
        const unit = input.unitPriceMinor ?? base.unitPriceMinor;
        const manual = input.discountMinor ?? 0;
        const gross = unit * input.quantity;
        if (manual < 0 || manual > gross) throw badRequest("bad_discount", "A discount is larger than the line");
        if (manual > 0 && !staff.permissions.has("pos.price_override") && (manual * 100) / gross > cfg.maxDiscountPercent) throw new HttpError(403, "discount_limit", `Discounts above ${cfg.maxDiscountPercent}% need a manager`);
        const discount = (input.unitPriceMinor == null ? share : 0) + manual;
        return { input, base, unit, discount, total: gross - discount };
      });
      const subtotal = saleLines.reduce((n, l) => n + l.unit * l.input.quantity, 0);
      const discount = saleLines.reduce((n, l) => n + l.discount, 0);
      const total = subtotal - discount;
      const vatMinor = includedTax(total, q.vatPercent);
      const credit = Math.min(input.exchangeCreditMinor ?? 0, total);
      const due = total - credit;

      // Payments must cover the amount due exactly; cash may be over-tendered (change is given).
      const paid = input.payments.reduce((n, p) => n + p.amountMinor, 0);
      if (paid !== due) throw badRequest("payment_mismatch", `Payments add up to ${paid / 100} but ${due / 100} is due`);
      let changeMinor = 0;
      for (const p of input.payments) {
        if (p.amountMinor <= 0) throw badRequest("bad_amount", "Each payment must be more than zero");
        if (p.method === "CASH") {
          const tendered = p.tenderedMinor ?? p.amountMinor;
          if (tendered < p.amountMinor) throw badRequest("tendered_short", "The cash given is less than the cash amount");
          changeMinor += cfg.cashRounding ? round10(tendered - p.amountMinor) : tendered - p.amountMinor;
        }
        if (p.method === "CARD_TERMINAL" && p.cardLast4 && !/^\d{4}$/.test(p.cardLast4)) throw badRequest("bad_card", "Enter the last 4 digits of the card only");
      }

      const number = await nextNumber(tx, "pos");
      const sale = await tx.posSale.create({
        data: {
          number,
          offlineId: input.offlineId,
          shiftId: shift.id,
          registerId: register.id,
          branchId: register.branchId,
          warehouseId: register.warehouseId,
          cashierId: staff.employeeId,
          customerId: input.customerId ?? null,
          subtotalMinor: subtotal,
          discountMinor: discount,
          totalMinor: total,
          vatMinor,
          vatPercent: q.vatPercent,
          pointsUsed: q.pointsUsed,
          promoCode: q.promotion?.code ?? null,
          note: input.note ?? null,
          createdOfflineAt: input.createdOfflineAt ?? null,
          exchangeOfId: input.exchangeOfId ?? null,
        },
      });

      // Stock, serial units and warranties.
      const variants = await tx.productVariant.findMany({ where: { id: { in: saleLines.map((l) => l.input.variantId) } }, include: { product: { select: { isService: true, serialKind: true, warrantyMonths: true, name: true } } } });
      for (const l of saleLines) {
        const v = variants.find((x) => x.id === l.input.variantId)!;
        let cost = v.costMinor;
        let unit: { id: string; imei: string | null; serial: string | null } | null = null;
        if (v.product.serialKind !== "NONE" && !v.product.isService) {
          if (!l.input.serialUnitId) throw badRequest("unit_needed", `${v.sku}: scan the IMEI or serial number of the unit sold`);
          const claimed = await tx.serialUnit.updateMany({ where: { id: l.input.serialUnitId, variantId: v.id, warehouseId: register.warehouseId, status: "IN_STOCK" }, data: { status: "SOLD", soldAt: now, warehouseId: null } });
          if (claimed.count !== 1) throw conflict("unit_unavailable", `${v.sku}: that unit is not in stock at this till's location`);
          unit = await tx.serialUnit.findUniqueOrThrow({ where: { id: l.input.serialUnitId }, select: { id: true, imei: true, serial: true } });
        }
        if (!v.product.isService) cost = await takeStock(tx, effects, { variantId: v.id, warehouseId: register.warehouseId, quantity: l.input.quantity, reason: "SALE_POS", refType: "pos", refId: sale.id, actorId: staff.id, serialUnitId: unit?.id ?? null });
        const line = await tx.posSaleLine.create({
          data: { saleId: sale.id, productId: v.productId, variantId: v.id, name: l.base.name as never, sku: v.sku, quantity: l.input.quantity, unitPriceMinor: l.unit, discountMinor: l.discount, totalMinor: l.total, costMinor: cost, serialUnitId: unit?.id ?? null, warrantyMonths: v.product.warrantyMonths },
        });
        if (unit) await tx.serialUnit.update({ where: { id: unit.id }, data: { posLineId: line.id } });
        if (v.product.warrantyMonths > 0 && !v.product.isService) {
          await tx.warranty.create({
            data: { customerId: input.customerId ?? null, kind: "STORE", posLineId: line.id, serialUnitId: unit?.id ?? null, imei: unit?.imei ?? null, serial: unit?.serial ?? null, productName: v.product.name as never, startsAt: now, endsAt: new Date(now.getFullYear(), now.getMonth() + v.product.warrantyMonths, now.getDate()) },
          });
        }
      }

      // Payments.
      for (const p of input.payments) {
        if (p.method === "GIFT_CARD") {
          if (!p.giftCardCode) throw badRequest("gift_card_code", "Enter the gift card code");
          const card = await tx.giftCard.findUnique({ where: { codeHash: giftCardHash(p.giftCardCode) } });
          if (!card || card.status !== "ACTIVE" || (card.expiresAt && card.expiresAt < now)) throw badRequest("gift_card_invalid", "This gift card cannot be used");
          const took = await tx.giftCard.updateMany({ where: { id: card.id, balanceMinor: { gte: p.amountMinor } }, data: { balanceMinor: { decrement: p.amountMinor } } });
          if (took.count !== 1) throw badRequest("gift_card_empty", "The gift card balance is too low");
          await tx.giftCardTransaction.create({ data: { giftCardId: card.id, amountMinor: -p.amountMinor, kind: "REDEEM", posSaleId: sale.id, actorId: staff.id } });
          await tx.payment.create({ data: { posSaleId: sale.id, provider: "GIFT_CARD", status: "CAPTURED", amountMinor: p.amountMinor, giftCardId: card.id, cardLast4: card.last4, capturedAt: now, environment: "live" } });
          continue;
        }
        const tendered = p.method === "CASH" ? (p.tenderedMinor ?? p.amountMinor) : null;
        const change = p.method === "CASH" ? (cfg.cashRounding ? round10(tendered! - p.amountMinor) : tendered! - p.amountMinor) : null;
        await tx.payment.create({
          data: { posSaleId: sale.id, provider: p.method, status: "CAPTURED", amountMinor: p.amountMinor, tenderedMinor: tendered, changeMinor: change, cardLast4: p.cardLast4 ?? null, cardBrand: p.cardBrand ?? null, authCode: p.authCode ?? null, installments: p.installments ?? null, capturedAt: now, environment: "live" },
        });
        if (p.method === "CASH") await tx.cashMovement.create({ data: { shiftId: shift.id, kind: "SALE", amountMinor: tendered! - change!, posSaleId: sale.id, actorId: staff.id } });
      }

      // Flash-sale allowances are taken now, so a limited offer is never oversold.
      const flashQty = new Map<string, number>();
      for (const l of saleLines) if (l.base.flashSaleItemId && l.input.unitPriceMinor == null) flashQty.set(l.base.flashSaleItemId, (flashQty.get(l.base.flashSaleItemId) ?? 0) + l.input.quantity);
      for (const [itemId, n] of flashQty) {
        const took = await tx.$executeRaw`UPDATE "FlashSaleItem" SET "soldCount" = "soldCount" + ${n}
          WHERE "id" = ${itemId} AND ("quantityLimit" IS NULL OR "soldCount" + ${n} <= "quantityLimit")`;
        if (took !== 1) throw conflict("flash_sold_out", "The flash-sale allowance ran out; scan the item again for the regular price");
      }

      // Promotion use, loyalty points and customer history.
      if (q.promotion) {
        const used = await tx.$executeRaw`UPDATE "Promotion" SET "usedCount" = "usedCount" + 1
          WHERE "id" = ${q.promotion.id} AND ("usageLimit" IS NULL OR "usedCount" < "usageLimit")`;
        if (used !== 1) throw conflict("promo_used_up", "This promotion was just used up");
        await tx.promotionRedemption.create({ data: { promotionId: q.promotion.id, posSaleId: sale.id, customerId: input.customerId ?? null, amountMinor: q.promotion.amountMinor } });
      }
      let pointsEarned = 0;
      if (input.customerId) {
        if (q.pointsUsed > 0) {
          const took = await tx.customer.updateMany({ where: { id: input.customerId, loyaltyPoints: { gte: q.pointsUsed } }, data: { loyaltyPoints: { decrement: q.pointsUsed } } });
          if (took.count !== 1) throw conflict("points_changed", "The customer's points balance changed");
          await tx.loyaltyTransaction.create({ data: { customerId: input.customerId, points: -q.pointsUsed, kind: "REDEEM", posSaleId: sale.id, actorId: staff.id } });
        }
        pointsEarned = loyalty.enabled ? Math.floor((due / 100) * loyalty.pointsPerShekel) : 0;
        if (pointsEarned > 0) {
          await tx.loyaltyTransaction.create({ data: { customerId: input.customerId, points: pointsEarned, kind: "EARN", posSaleId: sale.id, expiresAt: loyalty.expiryMonths ? new Date(now.getFullYear(), now.getMonth() + loyalty.expiryMonths, now.getDate()) : null } });
        }
        await tx.customer.update({ where: { id: input.customerId }, data: { loyaltyPoints: { increment: pointsEarned }, totalSpentMinor: { increment: total }, orderCount: { increment: 1 }, lastPurchaseAt: now } });
        await tx.posSale.update({ where: { id: sale.id }, data: { pointsEarned } });
      }
      if (repair) {
        await tx.repairTicket.update({ where: { id: repair.id }, data: { posSaleId: sale.id, depositMinor: { increment: repair.dueMinor } } });
        await tx.repairEvent.create({ data: { ticketId: repair.id, note: `Paid at the till: ${number}`, visibleToCustomer: false, actorId: staff.id } });
      }
      await invoiceForPosSale(tx, sale.id, staff.id);
      return { id: sale.id, number, changeMinor, branchId: register.branchId, totalMinor: total };
    },
    { timeout: 30_000 },
  );
  await publishStock(svc, effects);
  svc.events.publish({ type: "pos.sale", saleId: result.id, number: result.number, branchId: result.branchId, totalMinor: result.totalMinor });
  return { id: result.id, number: result.number, duplicate: false, changeMinor: result.changeMinor, storeCreditCode: null as string | null };
}

/** Issues store credit as a gift card; the code is returned once and only its hash is kept. */
export async function issueStoreCredit(tx: Tx, amountMinor: number, opts: { customerId?: string | null; actorId: string; note: string; posSaleId?: string | null }) {
  const code = randomToken(12).replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 12).padEnd(12, "7");
  const pretty = code.match(/.{4}/g)!.join("-");
  const card = await tx.giftCard.create({ data: { codeHash: giftCardHash(code), last4: code.slice(-4), initialMinor: amountMinor, balanceMinor: amountMinor, customerId: opts.customerId ?? null, note: opts.note, createdById: opts.actorId } });
  await tx.giftCardTransaction.create({ data: { giftCardId: card.id, amountMinor, kind: "ISSUE", posSaleId: opts.posSaleId ?? null, actorId: opts.actorId } });
  return { id: card.id, code: pretty };
}

export interface ReturnInput {
  shiftId: string;
  /** The till sale or the online order the items came from. */
  saleId?: string | null;
  orderNumber?: string | null;
  lines: { lineId: string; quantity: number; condition: "RESELLABLE" | "DAMAGED" | "REFURBISH" }[];
  /** ORIGINAL: back to the way it was paid; CASH; STORE_CREDIT. */
  refundTo: "ORIGINAL" | "CASH" | "STORE_CREDIT";
  reason: string;
  /** For an exchange: keep the value as credit for the next sale instead of paying it out. */
  exchange?: boolean;
}

/**
 * A return at the till, from a till sale or an online order. Items go back to the till's location
 * (or to damaged stock), a credit note is issued, and the money goes back the chosen way. Card
 * refunds for till sales are made on the card machine and recorded here; online payments are
 * refunded through their provider.
 */
export async function createReturn(svc: Services, staff: StaffUser, input: ReturnInput) {
  if (!staff.permissions.has("pos.refund")) throw new HttpError(403, "forbidden", "Returns need the refund permission");
  const effects = new StockEffects();
  const now = svc.now();
  const onlineRefunds: { paymentId: string; amountMinor: number }[] = [];
  const out = await svc.db.$transaction(
    async (tx) => {
      const { shift, register } = await openShiftFor(tx, input.shiftId, null, now, 0);
      if (shift.status !== "OPEN") throw conflict("shift_closed", "Open the till first");
      const sale = input.saleId ? await tx.posSale.findUnique({ where: { id: input.saleId }, include: { lines: true, payments: true } }) : null;
      const order = input.orderNumber ? await tx.order.findUnique({ where: { number: input.orderNumber }, include: { items: true, payments: true } }) : null;
      if (!sale && !order) throw notFound("Find the sale or the order first");
      if (sale?.status === "VOIDED") throw conflict("voided", "This sale was cancelled");
      if (order && !["PAID", "PROCESSING", "READY_FOR_PICKUP", "SHIPPED", "DELIVERED", "COMPLETED"].includes(order.status)) throw conflict("not_paid", "This order was not paid");
      const customerId = sale?.customerId ?? order?.customerId ?? null;
      const items: { id: string; variantId: string; quantity: number; returnedQty: number; totalMinor: number; serialUnitId?: string | null; name: unknown; sku: string; unitPriceMinor: number; discountMinor: number }[] = sale ? sale.lines : order!.items;
      let refundMinor = 0;
      const returnLines: { lineId: string; variantId: string; quantity: number; condition: string; amount: number; serialUnitId: string | null; name: unknown; sku: string; unit: number }[] = [];
      for (const l of input.lines) {
        const item = items.find((i) => i.id === l.lineId);
        if (!item) throw badRequest("bad_line", "An item is not on this sale");
        if (item.returnedQty + l.quantity > item.quantity) throw conflict("already_returned", `${item.sku}: only ${item.quantity - item.returnedQty} can still be returned`);
        const amount = Math.round((item.totalMinor * l.quantity) / item.quantity);
        refundMinor += amount;
        const serialUnitId = sale ? (item.serialUnitId ?? null) : ((await tx.serialUnit.findFirst({ where: { orderItemId: item.id, status: "SOLD" }, select: { id: true } }))?.id ?? null);
        returnLines.push({ lineId: item.id, variantId: item.variantId, quantity: l.quantity, condition: l.condition, amount, serialUnitId, name: item.name, sku: item.sku, unit: item.unitPriceMinor });
      }
      const ret = await tx.returnRequest.create({
        data: {
          number: await nextNumber(tx, "return"),
          posSaleId: sale?.id ?? null,
          orderId: order?.id ?? null,
          customerId,
          status: input.exchange ? "EXCHANGED" : "REFUNDED",
          reason: input.reason,
          resolution: input.exchange ? "EXCHANGE" : input.refundTo === "STORE_CREDIT" ? "STORE_CREDIT" : "REFUND",
          refundMinor,
          items: { create: returnLines.map((l) => ({ ...(sale ? { posLineId: l.lineId } : { orderItemId: l.lineId }), variantId: l.variantId, quantity: l.quantity, condition: l.condition, serialUnitId: l.serialUnitId })) },
        },
      });
      for (const l of returnLines) {
        if (sale) await tx.posSaleLine.update({ where: { id: l.lineId }, data: { returnedQty: { increment: l.quantity } } });
        else await tx.orderItem.update({ where: { id: l.lineId }, data: { returnedQty: { increment: l.quantity } } });
        const variant = await tx.productVariant.findUniqueOrThrow({ where: { id: l.variantId }, select: { product: { select: { isService: true } } } });
        if (variant.product.isService) continue;
        await addStock(tx, effects, { variantId: l.variantId, warehouseId: register.warehouseId, quantity: l.quantity, reason: "RETURN", refType: "return", refId: ret.id, actorId: staff.id, serialUnitId: l.serialUnitId });
        if (l.condition !== "RESELLABLE") {
          await tx.inventoryLevel.update({ where: { warehouseId_variantId: { warehouseId: register.warehouseId, variantId: l.variantId } }, data: { onHand: { decrement: l.quantity }, damaged: { increment: l.quantity } } });
          await tx.stockMovement.create({ data: { variantId: l.variantId, warehouseId: register.warehouseId, bucket: "DAMAGED", quantity: l.quantity, reason: "DAMAGE", refType: "return", refId: ret.id, actorId: staff.id, note: l.condition } });
        }
        if (l.serialUnitId) await tx.serialUnit.update({ where: { id: l.serialUnitId }, data: { status: l.condition === "RESELLABLE" ? "IN_STOCK" : "DAMAGED", warehouseId: register.warehouseId, posLineId: null, orderItemId: null, soldAt: null } });
        await tx.warranty.updateMany({ where: { ...(sale ? { posLineId: l.lineId } : { orderItemId: l.lineId }), voidedAt: null, ...(l.serialUnitId ? { serialUnitId: l.serialUnitId } : {}) }, data: { voidedAt: now } });
      }
      if (refundMinor > 0)
        await creditNote(tx, {
          returnId: ret.id,
          orderId: order?.id ?? null,
          posSaleId: sale?.id ?? null,
          customerName: order?.name ?? (customerId ? ((await tx.customer.findUnique({ where: { id: customerId }, select: { name: true } }))?.name ?? "") : ""),
          companyNumber: order?.companyNumber ?? null,
          lines: returnLines.map((l) => ({ name: pickText(l.name as LocalizedText, "he"), sku: l.sku, quantity: l.quantity, unitMinor: l.unit, discountMinor: l.unit * l.quantity - l.amount, totalMinor: l.amount })),
          totalMinor: refundMinor,
          vatPercent: sale?.vatPercent ?? order!.vatPercent,
          actorId: staff.id,
        });

      // Loyalty points earned on the returned value are taken back (as far as the balance allows).
      const sourceTotal = sale?.totalMinor ?? order?.totalMinor ?? 0;
      const earned = sale?.pointsEarned ?? order?.pointsEarned ?? 0;
      if (customerId && earned > 0 && sourceTotal > 0) {
        const back = Math.floor((earned * refundMinor) / sourceTotal);
        if (back > 0) {
          const c = await tx.customer.findUniqueOrThrow({ where: { id: customerId }, select: { loyaltyPoints: true } });
          const take = Math.min(back, c.loyaltyPoints);
          if (take > 0) {
            await tx.customer.update({ where: { id: customerId }, data: { loyaltyPoints: { decrement: take } } });
            await tx.loyaltyTransaction.create({ data: { customerId, points: -take, kind: "REVERSE", posSaleId: sale?.id ?? null, orderId: order?.id ?? null, note: `Return ${ret.number}`, actorId: staff.id } });
          }
        }
        await tx.customer.update({ where: { id: customerId }, data: { totalSpentMinor: { decrement: Math.min(refundMinor, sourceTotal) } } });
      }

      // The money.
      let storeCredit: { code: string } | null = null;
      if (input.exchange) {
        return { id: ret.id, number: ret.number, refundMinor, exchangeCreditMinor: refundMinor, storeCreditCode: null, cashOutMinor: 0 };
      }
      let cashOut = 0;
      if (input.refundTo === "STORE_CREDIT") {
        storeCredit = await issueStoreCredit(tx, refundMinor, { customerId, actorId: staff.id, note: `Store credit for return ${ret.number}` });
      } else if (input.refundTo === "CASH") {
        cashOut = refundMinor;
      } else {
        // Back the way it was paid, newest payment first.
        let left = refundMinor;
        const payments = [...(sale?.payments ?? order!.payments)].filter((p) => p.status === "CAPTURED" || p.status === "PARTIALLY_REFUNDED").sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        for (const p of payments) {
          if (left <= 0) break;
          const amount = Math.min(left, p.amountMinor - p.refundedMinor);
          if (amount <= 0) continue;
          left -= amount;
          if (p.provider === "CASH") cashOut += amount;
          else onlineRefunds.push({ paymentId: p.id, amountMinor: amount });
        }
        if (left > 0) cashOut += left;
      }
      if (cashOut > 0) await tx.cashMovement.create({ data: { shiftId: shift.id, kind: "REFUND", amountMinor: -cashOut, note: `Return ${ret.number}`, actorId: staff.id } });
      if (cashOut > 0 && sale) {
        const cash = sale.payments.find((p) => p.provider === "CASH");
        if (cash) await tx.refund.create({ data: { paymentId: cash.id, amountMinor: cashOut, reason: input.reason, status: "SUCCEEDED", returnId: ret.id, actorId: staff.id } });
      }
      return { id: ret.id, number: ret.number, refundMinor, exchangeCreditMinor: 0, storeCreditCode: storeCredit?.code ?? null, cashOutMinor: cashOut };
    },
    { timeout: 30_000 },
  );
  await publishStock(svc, effects);
  const failures: string[] = [];
  for (const r of onlineRefunds) {
    try {
      await refundPayment(svc, r.paymentId, r.amountMinor, input.reason, staff.id, out.id);
    } catch (err) {
      failures.push(err instanceof Error ? err.message : String(err));
    }
  }
  return { ...out, refundFailures: failures };
}

/** Cancels a till sale made in the current shift: stock back, payments reversed, credit note issued. */
export async function voidSale(svc: Services, staff: StaffUser, saleId: string, reason: string) {
  const effects = new StockEffects();
  const now = svc.now();
  const out = await svc.db.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "PosSale" WHERE id = ${saleId} FOR UPDATE`;
    if (!row) throw notFound();
    const sale = await tx.posSale.findUniqueOrThrow({ where: { id: saleId }, include: { lines: true, payments: true, shift: true } });
    if (sale.status === "VOIDED") throw conflict("voided", "Already cancelled");
    if (sale.shift.status !== "OPEN") throw conflict("shift_closed", "Only sales of the open shift can be cancelled; make a return instead");
    if (sale.lines.some((l) => l.returnedQty > 0)) throw conflict("has_returns", "Items of this sale were returned; make a return instead");
    for (const l of sale.lines) {
      const v = await tx.productVariant.findUniqueOrThrow({ where: { id: l.variantId }, select: { product: { select: { isService: true } } } });
      if (!v.product.isService) await addStock(tx, effects, { variantId: l.variantId, warehouseId: sale.warehouseId, quantity: l.quantity, reason: "RETURN", refType: "pos_void", refId: sale.id, actorId: staff.id, serialUnitId: l.serialUnitId });
      if (l.serialUnitId) await tx.serialUnit.update({ where: { id: l.serialUnitId }, data: { status: "IN_STOCK", warehouseId: sale.warehouseId, posLineId: null, soldAt: null } });
    }
    await tx.warranty.updateMany({ where: { posLineId: { in: sale.lines.map((l) => l.id) }, voidedAt: null }, data: { voidedAt: now } });
    for (const p of sale.payments) {
      await tx.payment.update({ where: { id: p.id }, data: { status: "REFUNDED", refundedMinor: p.amountMinor } });
      await tx.refund.create({ data: { paymentId: p.id, amountMinor: p.amountMinor, reason: `Sale cancelled: ${reason}`, status: p.provider === "CARD_TERMINAL" ? "MANUAL" : "SUCCEEDED", actorId: staff.id } });
      if (p.provider === "CASH") await tx.cashMovement.create({ data: { shiftId: sale.shiftId, kind: "REFUND", amountMinor: -(p.amountMinor), note: `Cancelled ${sale.number}`, actorId: staff.id } });
      if (p.provider === "GIFT_CARD" && p.giftCardId) {
        await tx.giftCard.update({ where: { id: p.giftCardId }, data: { balanceMinor: { increment: p.amountMinor } } });
        await tx.giftCardTransaction.create({ data: { giftCardId: p.giftCardId, amountMinor: p.amountMinor, kind: "REFUND", posSaleId: sale.id, actorId: staff.id } });
      }
    }
    if (sale.customerId) {
      const back = sale.pointsUsed - sale.pointsEarned;
      await tx.customer.update({ where: { id: sale.customerId }, data: { loyaltyPoints: { increment: back }, totalSpentMinor: { decrement: sale.totalMinor }, orderCount: { decrement: 1 } } });
      if (sale.pointsUsed || sale.pointsEarned) await tx.loyaltyTransaction.create({ data: { customerId: sale.customerId, points: back, kind: "REVERSE", posSaleId: sale.id, note: "Sale cancelled", actorId: staff.id } });
    }
    await tx.promotionRedemption.deleteMany({ where: { posSaleId: sale.id } });
    if (sale.promoCode) await tx.promotion.updateMany({ where: { code: sale.promoCode, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } });
    await tx.repairTicket.updateMany({ where: { posSaleId: sale.id }, data: { posSaleId: null } });
    await tx.posSale.update({ where: { id: sale.id }, data: { status: "VOIDED", voidedAt: now, voidedById: staff.employeeId, voidReason: reason } });
    if (sale.totalMinor > 0)
      await creditNote(tx, { posSaleId: sale.id, customerName: "", lines: sale.lines.map((l) => ({ name: pickText(l.name as LocalizedText, "he"), sku: l.sku, quantity: l.quantity, unitMinor: l.unitPriceMinor, discountMinor: l.discountMinor, totalMinor: l.totalMinor })), totalMinor: sale.totalMinor, vatPercent: sale.vatPercent, actorId: staff.id });
    return { number: sale.number };
  });
  await publishStock(svc, effects);
  return out;
}

/** Totals of a shift, live (X report) or frozen at close (Z report). */
export async function shiftReport(db: Services["db"] | Tx, shiftId: string) {
  const shift = await db.registerShift.findUniqueOrThrow({ where: { id: shiftId }, include: { register: { include: { branch: true } }, openedBy: { include: { user: { select: { name: true } } } } } });
  const sales = await db.posSale.findMany({ where: { shiftId }, include: { payments: true, lines: true } });
  const moves = await db.cashMovement.findMany({ where: { shiftId } });
  const done = sales.filter((s) => s.status === "COMPLETED");
  const byMethod: Record<string, number> = {};
  for (const s of done) for (const p of s.payments) byMethod[p.provider] = (byMethod[p.provider] ?? 0) + p.amountMinor;
  const cash = (k: string) => moves.filter((m) => m.kind === k).reduce((n, m) => n + m.amountMinor, 0);
  const expectedCash = shift.openingFloatMinor + cash("SALE") + cash("REFUND") + cash("PAY_IN") + cash("PAY_OUT") + cash("DROP");
  const items = new Map<string, { sku: string; quantity: number; totalMinor: number }>();
  for (const s of done)
    for (const l of s.lines) {
      const e = items.get(l.sku) ?? { sku: l.sku, quantity: 0, totalMinor: 0 };
      e.quantity += l.quantity;
      e.totalMinor += l.totalMinor;
      items.set(l.sku, e);
    }
  const returns = await db.cashMovement.count({ where: { shiftId, kind: "REFUND" } });
  return {
    shiftId,
    register: shift.register.name,
    branch: shift.register.branch.code,
    openedBy: shift.openedBy.user.name,
    openedAt: shift.openedAt,
    closedAt: shift.closedAt,
    openingFloatMinor: shift.openingFloatMinor,
    salesCount: done.length,
    voidedCount: sales.length - done.length,
    grossMinor: done.reduce((n, s) => n + s.subtotalMinor, 0),
    discountMinor: done.reduce((n, s) => n + s.discountMinor, 0),
    netMinor: done.reduce((n, s) => n + s.totalMinor, 0),
    vatMinor: done.reduce((n, s) => n + s.vatMinor, 0),
    byMethod,
    cash: { sales: cash("SALE"), refunds: cash("REFUND"), payIn: cash("PAY_IN"), payOut: cash("PAY_OUT"), drops: cash("DROP"), expected: expectedCash },
    refunds: returns,
    topItems: [...items.values()].sort((a, b) => b.totalMinor - a.totalMinor).slice(0, 10),
  };
}
