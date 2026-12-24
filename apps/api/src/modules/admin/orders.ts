import { Router } from "express";
import { z } from "zod";
import { canMove, ORDER_FLOW, ORDER_STATUSES, ORDER_STATUS_LABELS, pickText, RETURN_FLOW, RETURN_STATUSES, type LocalizedText, type OrderStatus, type ReturnStatus } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { audit } from "../../lib/audit";
import { badRequest, conflict, HttpError, notFound } from "../../lib/errors";
import { idParams, ok, route } from "../../lib/http";
import { creditNote } from "../invoices/service";
import { addStock, publishStock, StockEffects } from "../inventory/service";
import { notifyCustomer } from "../notifications/outbox";
import { attachUnits, cancelOrder, setOrderStatus, unitsForLine } from "../orders/service";
import { refreshPayment, refundPayment } from "../payments/service";

const T = ["Admin: orders"];

export function orderAdminRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;

  route(
    r,
    svc,
    { method: "get", path: "/api/v1/admin/orders", summary: "Orders, newest first, with filters", tags: T, access: "staff", permission: "orders.view", query: z.object({ status: z.enum(ORDER_STATUSES).optional(), q: z.string().trim().max(100).optional(), fulfillment: z.enum(["DELIVERY", "PICKUP"]).optional(), branchId: z.string().max(40).optional(), from: z.coerce.date().optional(), to: z.coerce.date().optional(), page: z.coerce.number().int().min(1).max(2000).default(1) }) },
    async ({ req, query }) => {
      const q = query.q;
      const where = {
        status: query.status,
        fulfillment: query.fulfillment,
        pickupBranchId: query.branchId,
        placedAt: { gte: query.from, lt: query.to },
        ...(q ? { OR: [{ number: q.toUpperCase() }, { email: q.toLowerCase() }, { phone: { contains: q.replace(/\D/g, "").slice(-9) || "~" } }, { name: { contains: q, mode: "insensitive" as const } }] } : {}),
      };
      const [total, rows, counts] = await Promise.all([
        db.order.count({ where }),
        db.order.findMany({ where, orderBy: { placedAt: "desc" }, skip: (query.page - 1) * 30, take: 30, select: { id: true, number: true, status: true, name: true, phone: true, email: true, fulfillment: true, totalMinor: true, placedAt: true, paidAt: true, isDemo: true, channel: true, pickupBranch: { select: { code: true } }, _count: { select: { items: true } }, payments: { select: { provider: true, status: true }, orderBy: { createdAt: "desc" }, take: 1 } } }),
        db.order.groupBy({ by: ["status"], _count: { _all: true } }),
      ]);
      return { total, rows: rows.map((o) => ({ ...o, statusLabel: pickText(ORDER_STATUS_LABELS[o.status as OrderStatus], req.ctx.locale) })), counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) };
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/admin/orders/:id", summary: "An order with everything: items, payments, events, shipments, invoices, returns", tags: T, access: "staff", permission: "orders.view", params: idParams }, async ({ req, params }) => {
    const o = await db.order.findUnique({
      where: { id: params.id },
      include: {
        items: { include: { variant: { select: { options: true, product: { select: { slug: true, serialKind: true } } } } } },
        events: { orderBy: { createdAt: "asc" } },
        payments: { include: { refunds: true }, orderBy: { createdAt: "asc" } },
        shipments: true,
        invoices: { select: { id: true, number: true, type: true, totalMinor: true, issuedAt: true, provider: true, providerUrl: true, allocationStatus: true } },
        returns: { include: { items: true } },
        pickupBranch: { select: { code: true, name: true } },
        customer: { select: { id: true, name: true, orderCount: true, totalSpentMinor: true, tags: true } },
        reservations: { where: { status: "ACTIVE" }, include: { warehouse: { select: { code: true } } } },
      },
    });
    if (!o) throw notFound();
    const units = await db.serialUnit.findMany({ where: { orderItemId: { in: o.items.map((i) => i.id) } }, select: { id: true, orderItemId: true, imei: true, serial: true } });
    const showCost = req.ctx.staff!.permissions.has("costs.view");
    return {
      ...o,
      trackingTokenHash: undefined,
      statusLabel: pickText(ORDER_STATUS_LABELS[o.status as OrderStatus], req.ctx.locale),
      next: ORDER_FLOW[o.status as OrderStatus].filter((s) => (s !== "READY_FOR_PICKUP" || o.fulfillment === "PICKUP") && (s !== "SHIPPED" || o.fulfillment === "DELIVERY")),
      items: o.items.map((i) => ({ ...i, costMinor: showCost ? i.costMinor : null, units: units.filter((u) => u.orderItemId === i.id) })),
    };
  });

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/orders/:id/status", summary: "Move an order on (processing, ready, shipped with tracking, delivered, completed)", tags: T, access: "staff", permission: "orders.manage", params: idParams, body: z.object({ status: z.enum(ORDER_STATUSES), note: z.string().max(500).optional(), carrier: z.string().max(60).optional(), trackingNumber: z.string().max(80).optional(), trackingUrl: z.string().url().max(400).optional() }) },
    async ({ req, params, body }) => {
      if (body.status === "CANCELLED" || body.status === "REFUNDED") throw badRequest("use_cancel", "Use cancel or refund for this");
      await setOrderStatus(svc, params.id, body.status, { actorId: req.ctx.staff!.id, note: body.note, carrier: body.carrier, trackingNumber: body.trackingNumber, trackingUrl: body.trackingUrl });
      await audit(svc, req, { action: "order.status", entity: "Order", entityId: params.id, summary: body.status });
      return ok;
    },
  );

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/orders/:id/units", summary: "Record which units (IMEI or serial number) were packed for an order line", tags: T, access: "staff", permission: "orders.manage", params: idParams, body: z.object({ orderItemId: z.string().max(40), serialUnitIds: z.array(z.string().max(40)).min(1).max(100) }) },
    async ({ req, params, body }) => {
      await db.$transaction((tx) => attachUnits(svc, tx, params.id, body.orderItemId, body.serialUnitIds));
      await audit(svc, req, { action: "order.units", entity: "Order", entityId: params.id, summary: `${body.serialUnitIds.length} units` });
      return ok;
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/admin/orders/:id/items/:itemId/units", summary: "Units that can be packed for an order line (in stock where the order was packed from)", tags: T, access: "staff", permission: "orders.manage", params: z.object({ id: z.string().max(40), itemId: z.string().max(40) }) }, async ({ params }) => ({ units: await unitsForLine(db, params.id, params.itemId) }));

  route(r, svc, { method: "post", path: "/api/v1/admin/orders/:id/cancel", summary: "Cancel an order (stock and holds given back; card payments refunded)", tags: T, access: "staff", permission: "orders.manage", sensitive: true, params: idParams, body: z.object({ reason: z.string().trim().min(3).max(300) }) }, async ({ req, params, body }) => {
    const effects = new StockEffects();
    const toRefund = await db.$transaction((tx) => cancelOrder(svc, tx, effects, params.id, body.reason, req.ctx.staff!.id), { timeout: 30_000 });
    await publishStock(svc, effects);
    const failures: string[] = [];
    for (const p of toRefund) {
      try {
        await refundPayment(svc, p.id, null, `Order cancelled: ${body.reason}`, req.ctx.staff!.id);
      } catch (err) {
        failures.push(err instanceof Error ? err.message : String(err));
      }
    }
    await audit(svc, req, { action: "order.cancel", entity: "Order", entityId: params.id, summary: body.reason });
    return { refunded: toRefund.length - failures.length, failures };
  });

  route(r, svc, { method: "post", path: "/api/v1/admin/payments/:id/refresh", summary: "Ask the provider for a payment's current state", tags: T, access: "staff", permission: "orders.manage", params: idParams }, async ({ params }) => refreshPayment(svc, params.id));

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/payments/:id/refund", summary: "Refund all or part of a payment", tags: T, access: "staff", permission: "orders.refund", sensitive: true, params: idParams, body: z.object({ amountMinor: z.number().int().min(1).max(100_000_000).nullable(), reason: z.string().trim().min(3).max(300) }) },
    async ({ req, params, body }) => {
      const refund = await refundPayment(svc, params.id, body.amountMinor, body.reason, req.ctx.staff!.id);
      await audit(svc, req, { action: "payment.refund", entity: "Payment", entityId: params.id, summary: `${body.amountMinor === null ? "full" : body.amountMinor / 100}: ${body.reason}` });
      return refund;
    },
  );

  route(r, svc, { method: "post", path: "/api/v1/admin/refunds/:id/confirm", summary: "Confirm a refund made by hand (card machine or provider dashboard)", tags: T, access: "staff", permission: "orders.refund", params: idParams, body: z.object({ providerRef: z.string().max(80).optional() }) }, async ({ req, params, body }) => {
    const refund = await db.refund.findUnique({ where: { id: params.id } });
    if (!refund) throw notFound();
    if (refund.status !== "MANUAL" && refund.status !== "UNKNOWN") throw conflict("not_manual", "This refund does not need confirming");
    await db.refund.update({ where: { id: refund.id }, data: { status: "SUCCEEDED", providerRef: body.providerRef ?? refund.providerRef } });
    await audit(svc, req, { action: "refund.confirm", entity: "Refund", entityId: refund.id });
    return ok;
  });

  // ── Online return requests ──
  route(r, svc, { method: "get", path: "/api/v1/admin/returns", summary: "Return requests", tags: T, access: "staff", permission: ["orders.view", "pos.refund"], query: z.object({ status: z.enum(RETURN_STATUSES).optional() }) }, async ({ query }) =>
    db.returnRequest.findMany({ where: { status: query.status }, orderBy: { createdAt: "desc" }, take: 100, include: { order: { select: { number: true, name: true } }, posSale: { select: { number: true } }, items: true, customer: { select: { name: true, phone: true } } } }),
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/admin/returns/:id/status",
      summary: "Approve, reject, receive or refund an online return request",
      tags: T,
      access: "staff",
      permission: "returns.manage",
      params: idParams,
      body: z.object({ status: z.enum(RETURN_STATUSES), note: z.string().max(500).optional(), conditions: z.record(z.string(), z.enum(["RESELLABLE", "DAMAGED", "REFURBISH"])).optional(), warehouseId: z.string().max(40).optional(), refundMinor: z.number().int().min(0).optional() }),
    },
    async ({ req, params, body }) => {
      const ret = await db.returnRequest.findUnique({ where: { id: params.id }, include: { items: true, order: { include: { payments: true, items: true } } } });
      if (!ret || !ret.order) throw notFound();
      const to = body.status as ReturnStatus;
      if (!canMove(RETURN_FLOW, ret.status as ReturnStatus, to)) throw conflict("bad_move", `A return cannot go from ${ret.status} to ${to}`);
      const order = ret.order;
      if (to === "RECEIVED") {
        if (!body.warehouseId) throw badRequest("warehouse_needed", "Choose where the items are put back");
        const effects = new StockEffects();
        await db.$transaction(async (tx) => {
          for (const item of ret.items) {
            const condition = body.conditions?.[item.id] ?? item.condition;
            await addStock(tx, effects, { variantId: item.variantId, warehouseId: body.warehouseId!, quantity: item.quantity, reason: "RETURN", refType: "return", refId: ret.id, actorId: req.ctx.staff!.id, serialUnitId: item.serialUnitId });
            if (condition !== "RESELLABLE") {
              await tx.inventoryLevel.update({ where: { warehouseId_variantId: { warehouseId: body.warehouseId!, variantId: item.variantId } }, data: { onHand: { decrement: item.quantity }, damaged: { increment: item.quantity } } });
              await tx.stockMovement.create({ data: { variantId: item.variantId, warehouseId: body.warehouseId!, bucket: "DAMAGED", quantity: item.quantity, reason: "DAMAGE", refType: "return", refId: ret.id, actorId: req.ctx.staff!.id, note: condition } });
            }
            if (item.serialUnitId) await tx.serialUnit.update({ where: { id: item.serialUnitId }, data: { status: condition === "RESELLABLE" ? "IN_STOCK" : "DAMAGED", warehouseId: body.warehouseId!, orderItemId: null, soldAt: null } });
            await tx.returnItem.update({ where: { id: item.id }, data: { condition } });
            if (item.orderItemId) await tx.orderItem.update({ where: { id: item.orderItemId }, data: { returnedQty: { increment: item.quantity } } });
            if (item.orderItemId) await tx.warranty.updateMany({ where: { orderItemId: item.orderItemId, voidedAt: null, ...(item.serialUnitId ? { serialUnitId: item.serialUnitId } : {}) }, data: { voidedAt: svc.now() } });
          }
          await tx.returnRequest.update({ where: { id: ret.id }, data: { status: "RECEIVED", notes: body.note ?? ret.notes } });
        });
        await publishStock(svc, effects);
      } else if (to === "REFUNDED") {
        const amount = body.refundMinor ?? ret.refundMinor;
        if (amount <= 0) throw badRequest("bad_amount", "Enter the amount to refund");
        if (!req.ctx.staff!.permissions.has("orders.refund")) throw new HttpError(403, "forbidden", "Refunds need the refund permission");
        let left = amount;
        const failures: string[] = [];
        for (const p of order.payments.filter((x) => x.status === "CAPTURED" || x.status === "PARTIALLY_REFUNDED")) {
          if (left <= 0) break;
          const part = Math.min(left, p.amountMinor - p.refundedMinor);
          if (part <= 0) continue;
          try {
            await refundPayment(svc, p.id, part, `Return ${ret.number}`, req.ctx.staff!.id, ret.id);
            left -= part;
          } catch (err) {
            failures.push(err instanceof Error ? err.message : String(err));
          }
        }
        if (left === amount) throw new HttpError(502, "refund_failed", failures[0] ?? "Nothing could be refunded");
        await db.$transaction(async (tx) => {
          await tx.returnRequest.update({ where: { id: ret.id }, data: { status: "REFUNDED", refundMinor: amount - left } });
          await creditNote(tx, {
            orderId: order.id,
            returnId: ret.id,
            customerName: order.name,
            companyNumber: order.companyNumber,
            lines: ret.items.map((i) => {
              const oi = order.items.find((x) => x.id === i.orderItemId);
              const each = oi ? Math.round(oi.totalMinor / oi.quantity) : 0;
              return { name: oi ? pickText(oi.name as LocalizedText, "he") : i.variantId, sku: oi?.sku ?? "", quantity: i.quantity, unitMinor: each, discountMinor: 0, totalMinor: each * i.quantity };
            }),
            totalMinor: amount - left,
            vatPercent: order.vatPercent,
            actorId: req.ctx.staff!.id,
          });
        });
      } else {
        await db.returnRequest.update({ where: { id: ret.id }, data: { status: to, notes: body.note ?? ret.notes } });
      }
      const customer = order.customerId ? await db.customer.findUnique({ where: { id: order.customerId } }) : null;
      await notifyCustomer(db, { email: order.email, phone: order.phone, locale: order.locale, customerId: order.customerId, smsOptIn: customer?.smsOptIn ?? false, whatsappOptIn: customer?.whatsappOptIn ?? false }, "return_update", { number: ret.number, order: order.number, status: to });
      await audit(svc, req, { action: "return.status", entity: "ReturnRequest", entityId: ret.id, summary: `${ret.number}: ${to}` });
      return ok;
    },
  );

  // ── Payment reconciliation ──
  route(
    r,
    svc,
    { method: "get", path: "/api/v1/admin/payments", summary: "Payments for reconciliation, by provider and day", tags: T, access: "staff", permission: ["payments.view", "orders.view"], query: z.object({ provider: z.string().max(20).optional(), status: z.string().max(20).optional(), from: z.coerce.date().optional(), to: z.coerce.date().optional(), unreconciled: z.enum(["1"]).optional(), page: z.coerce.number().int().min(1).max(2000).default(1) }) },
    async ({ query }) => {
      const where = { provider: query.provider as never, status: query.status as never, createdAt: { gte: query.from, lt: query.to }, ...(query.unreconciled ? { reconciledAt: null, status: { in: ["CAPTURED", "PARTIALLY_REFUNDED", "REFUNDED"] as never[] } } : {}) };
      const [total, rows, sums] = await Promise.all([
        db.payment.count({ where }),
        db.payment.findMany({ where, orderBy: { createdAt: "desc" }, skip: (query.page - 1) * 50, take: 50, include: { order: { select: { number: true } }, posSale: { select: { number: true } }, refunds: true } }),
        db.payment.groupBy({ by: ["provider", "status"], where, _sum: { amountMinor: true, refundedMinor: true }, _count: { _all: true } }),
      ]);
      return { total, rows: rows.map((p) => ({ ...p, callbackKeyHash: undefined, providerData: undefined })), sums: sums.map((s) => ({ provider: s.provider, status: s.status, count: s._count._all, amountMinor: s._sum.amountMinor ?? 0, refundedMinor: s._sum.refundedMinor ?? 0 })) };
    },
  );

  route(r, svc, { method: "post", path: "/api/v1/admin/payments/reconcile", summary: "Mark payments as matched with the provider's or bank's report", tags: T, access: "staff", permission: "payments.view", body: z.object({ ids: z.array(z.string().max(40)).min(1).max(500) }) }, async ({ req, body }) => {
    const res = await db.payment.updateMany({ where: { id: { in: body.ids }, reconciledAt: null }, data: { reconciledAt: svc.now() } });
    await audit(svc, req, { action: "payment.reconcile", entity: "Payment", entityId: body.ids[0]!, summary: `${res.count} payments` });
    return { count: res.count };
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/payment-events", summary: "Messages received from payment providers (for checking problems)", tags: T, access: "staff", permission: "payments.view", query: z.object({ errors: z.enum(["1"]).optional() }) }, async ({ query }) =>
    db.paymentEvent.findMany({ where: query.errors ? { error: { not: null } } : {}, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, provider: true, eventKey: true, paymentId: true, type: true, verified: true, processedAt: true, error: true, createdAt: true } }),
  );

  return r;
}
