import { Router } from "express";
import { z } from "zod";
import { normalizeImei, pickText, type LocalizedText } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { audit } from "../../lib/audit";
import { badRequest, conflict, HttpError, notFound } from "../../lib/errors";
import { idParams, ok, route } from "../../lib/http";
import { nextNumber } from "../../lib/numbering";
import { addStock, adjustStock, availability, lowStock, publishStock, StockEffects, takeStock } from "../inventory/service";

const T = ["Admin: inventory & purchasing"];
const qty = z.number().int().min(1).max(100_000);

/** Names, SKUs and pictures of variants, for lists. */
async function variantNames(svc: Services, ids: string[], locale: "ar" | "he" | "en") {
  const rows = await svc.db.productVariant.findMany({ where: { id: { in: [...new Set(ids)] } }, include: { product: { select: { name: true, slug: true, serialKind: true, brand: { select: { name: true } } } } } });
  return new Map(
    rows.map((v) => [
      v.id,
      { variantId: v.id, productId: v.productId, slug: v.product.slug, sku: v.sku, barcode: v.barcode, name: `${v.product.brand.name} ${pickText(v.product.name as LocalizedText, locale)}`, options: v.options as Record<string, string>, serialKind: v.product.serialKind, costMinor: v.costMinor, priceMinor: v.priceMinor },
    ]),
  );
}

export function inventoryRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;

  // ── Stock levels ──
  route(
    r,
    svc,
    { method: "get", path: "/api/v1/admin/inventory", summary: "Stock by variant and location", tags: T, access: "staff", permission: "inventory.view", query: z.object({ q: z.string().max(100).optional(), warehouseId: z.string().max(40).optional(), low: z.enum(["1"]).optional(), page: z.coerce.number().int().min(1).max(1000).default(1) }) },
    async ({ req, query }) => {
      const words = query.q?.trim();
      const where = {
        isActive: true,
        ...(words ? { OR: [{ sku: { contains: words, mode: "insensitive" as const } }, { barcode: words }, { product: { searchDoc: { contains: words.toLowerCase() } } }] } : {}),
        ...(query.warehouseId ? { levels: { some: { warehouseId: query.warehouseId } } } : {}),
      };
      if (query.low) {
        const rows = await lowStock(db, 200);
        const names = await variantNames(svc, rows.map((x) => x.variantId), req.ctx.locale);
        const whs = await db.warehouse.findMany({ select: { id: true, code: true, name: true } });
        return { total: rows.length, rows: rows.map((x) => ({ ...names.get(x.variantId), warehouse: whs.find((w) => w.id === x.warehouseId), onHand: x.onHand, reserved: x.reserved, available: x.onHand - x.reserved, reorderPoint: x.reorderPoint, reorderQty: x.reorderQty })) };
      }
      const [total, variants] = await Promise.all([
        db.productVariant.count({ where }),
        db.productVariant.findMany({ where, orderBy: { sku: "asc" }, skip: (query.page - 1) * 40, take: 40, include: { levels: { include: { warehouse: { select: { id: true, code: true, name: true } } } } } }),
      ]);
      const names = await variantNames(svc, variants.map((v) => v.id), req.ctx.locale);
      const showCost = req.ctx.staff!.permissions.has("costs.view");
      return {
        total,
        rows: variants.map((v) => ({
          ...names.get(v.id),
          costMinor: showCost ? v.costMinor : null,
          levels: v.levels.map((l) => ({ warehouse: l.warehouse, onHand: l.onHand, reserved: l.reserved, damaged: l.damaged, available: l.onHand - l.reserved, reorderPoint: l.reorderPoint, reorderQty: l.reorderQty, bin: l.bin })),
          onHand: v.levels.reduce((n, l) => n + l.onHand, 0),
          available: v.levels.reduce((n, l) => n + l.onHand - l.reserved, 0),
        })),
      };
    },
  );

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/inventory/adjust", summary: "Count, add, remove or mark stock as damaged (with a reason)", tags: T, access: "staff", permission: "inventory.adjust", body: z.object({ variantId: z.string().max(40), warehouseId: z.string().max(40), kind: z.enum(["count", "add", "remove", "damage", "undamage", "write_off_damaged"]), quantity: z.number().int().min(0).max(100_000), note: z.string().trim().min(3).max(300) }) },
    async ({ req, body }) => {
      const effects = new StockEffects();
      await db.$transaction((tx) => adjustStock(tx, effects, { ...body, actorId: req.ctx.staff!.id }));
      await publishStock(svc, effects);
      await audit(svc, req, { action: `stock.${body.kind}`, entity: "ProductVariant", entityId: body.variantId, summary: `${body.quantity} at ${body.warehouseId}: ${body.note}` });
      return ok;
    },
  );

  route(
    r,
    svc,
    { method: "patch", path: "/api/v1/admin/inventory/levels", summary: "Set reorder point, reorder quantity and shelf location", tags: T, access: "staff", permission: "inventory.adjust", body: z.object({ variantId: z.string().max(40), warehouseId: z.string().max(40), reorderPoint: z.number().int().min(0).max(10_000), reorderQty: z.number().int().min(0).max(10_000), bin: z.string().max(30).nullable() }) },
    async ({ req, body }) => {
      await db.inventoryLevel.upsert({
        where: { warehouseId_variantId: { warehouseId: body.warehouseId, variantId: body.variantId } },
        create: { warehouseId: body.warehouseId, variantId: body.variantId, reorderPoint: body.reorderPoint, reorderQty: body.reorderQty, bin: body.bin },
        update: { reorderPoint: body.reorderPoint, reorderQty: body.reorderQty, bin: body.bin },
      });
      await audit(svc, req, { action: "stock.levels", entity: "ProductVariant", entityId: body.variantId, after: body });
      return ok;
    },
  );

  route(
    r,
    svc,
    { method: "get", path: "/api/v1/admin/inventory/movements", summary: "The stock ledger: every movement with who and why", tags: T, access: "staff", permission: "inventory.view", query: z.object({ variantId: z.string().max(40).optional(), warehouseId: z.string().max(40).optional(), page: z.coerce.number().int().min(1).max(1000).default(1) }) },
    async ({ req, query }) => {
      const where = { variantId: query.variantId, warehouseId: query.warehouseId };
      const [total, rows] = await Promise.all([db.stockMovement.count({ where }), db.stockMovement.findMany({ where, orderBy: { createdAt: "desc" }, skip: (query.page - 1) * 50, take: 50, include: { warehouse: { select: { code: true } } } })]);
      const names = await variantNames(svc, rows.map((x) => x.variantId), req.ctx.locale);
      const actors = await db.user.findMany({ where: { id: { in: [...new Set(rows.map((x) => x.actorId).filter((x): x is string => Boolean(x)))] } }, select: { id: true, name: true } });
      const showCost = req.ctx.staff!.permissions.has("costs.view");
      return { total, rows: rows.map((m) => ({ id: m.id, createdAt: m.createdAt, variant: names.get(m.variantId), warehouse: m.warehouse.code, bucket: m.bucket, quantity: m.quantity, reason: m.reason, refType: m.refType, refId: m.refId, note: m.note, unitCostMinor: showCost ? m.unitCostMinor : null, actor: actors.find((a) => a.id === m.actorId)?.name ?? null })) };
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/admin/inventory/valuation", summary: "Stock value at cost and at retail price, by location and category", tags: T, access: "staff", permission: "costs.view" }, async () => {
    const rows = await db.$queryRaw<{ warehouse: string; category: string; units: bigint; cost: bigint; retail: bigint }[]>`
      SELECT w.code AS warehouse, c.slug AS category, SUM(l."onHand")::bigint AS units,
             SUM(l."onHand" * v."costMinor")::bigint AS cost, SUM(l."onHand" * v."priceMinor")::bigint AS retail
      FROM "InventoryLevel" l
      JOIN "ProductVariant" v ON v.id = l."variantId"
      JOIN "Product" p ON p.id = v."productId"
      JOIN "Category" c ON c.id = p."categoryId"
      JOIN "Warehouse" w ON w.id = l."warehouseId"
      WHERE l."onHand" > 0
      GROUP BY w.code, c.slug
      ORDER BY cost DESC`;
    const out = rows.map((x) => ({ warehouse: x.warehouse, category: x.category, units: Number(x.units), costMinor: Number(x.cost), retailMinor: Number(x.retail) }));
    return { rows: out, totalCostMinor: out.reduce((n, x) => n + x.costMinor, 0), totalRetailMinor: out.reduce((n, x) => n + x.retailMinor, 0), units: out.reduce((n, x) => n + x.units, 0) };
  });

  // ── Serial numbers and IMEIs ──
  route(
    r,
    svc,
    { method: "get", path: "/api/v1/admin/serials", summary: "Find a unit by IMEI or serial number, with its whole history", tags: T, access: "staff", permission: ["inventory.view", "repairs.view", "pos.sell"], query: z.object({ q: z.string().trim().min(3).max(40) }) },
    async ({ req, query }) => {
      const imei = normalizeImei(query.q);
      const units = await db.serialUnit.findMany({
        where: { OR: [{ serial: query.q }, ...(imei ? [{ imei }, { imei2: imei }] : [])] },
        include: { warehouse: { select: { code: true, name: true } }, warranties: true, repairs: { select: { number: true, status: true, createdAt: true } } },
        take: 10,
      });
      const names = await variantNames(svc, units.map((u) => u.variantId), req.ctx.locale);
      const moves = await db.stockMovement.findMany({ where: { serialUnitId: { in: units.map((u) => u.id) } }, orderBy: { createdAt: "asc" } });
      return units.map((u) => ({ ...u, variant: names.get(u.variantId), history: moves.filter((m) => m.serialUnitId === u.id).map((m) => ({ at: m.createdAt, reason: m.reason, quantity: m.quantity, refType: m.refType, refId: m.refId })) }));
    },
  );

  route(
    r,
    svc,
    { method: "get", path: "/api/v1/admin/serials/available", summary: "Units in stock at a location, to pick one at the till or for a transfer", tags: T, access: "staff", permission: ["inventory.view", "pos.sell"], query: z.object({ variantId: z.string().max(40), warehouseId: z.string().max(40) }) },
    async ({ query }) => db.serialUnit.findMany({ where: { variantId: query.variantId, warehouseId: query.warehouseId, status: "IN_STOCK" }, select: { id: true, serial: true, imei: true, imei2: true, condition: true, receivedAt: true }, orderBy: { receivedAt: "asc" }, take: 200 }),
  );

  // ── Suppliers ──
  const supplierBody = z.object({ name: z.string().trim().min(2).max(120), contactName: z.string().max(100).nullable().optional(), email: z.string().email().max(200).nullable().optional(), phone: z.string().max(30).nullable().optional(), address: z.string().max(300).nullable().optional(), companyNumber: z.string().max(20).nullable().optional(), paymentTermsDays: z.number().int().min(0).max(365).nullable().optional(), notes: z.string().max(2000).nullable().optional(), isActive: z.boolean().default(true) });
  route(r, svc, { method: "get", path: "/api/v1/admin/suppliers", summary: "Suppliers", tags: T, access: "staff", permission: "purchasing.manage" }, async () => db.supplier.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { purchaseOrders: true, products: true } } } }));
  route(r, svc, { method: "post", path: "/api/v1/admin/suppliers", summary: "Add a supplier", tags: T, access: "staff", permission: "purchasing.manage", body: supplierBody, status: 201 }, async ({ req, body }) => {
    const s = await db.supplier.create({ data: body });
    await audit(svc, req, { action: "supplier.create", entity: "Supplier", entityId: s.id, summary: body.name });
    return { id: s.id };
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/suppliers/:id", summary: "Edit a supplier", tags: T, access: "staff", permission: "purchasing.manage", params: idParams, body: supplierBody }, async ({ req, params, body }) => {
    await db.supplier.update({ where: { id: params.id }, data: body });
    await audit(svc, req, { action: "supplier.update", entity: "Supplier", entityId: params.id, summary: body.name });
    return ok;
  });
  route(
    r,
    svc,
    { method: "put", path: "/api/v1/admin/suppliers/:id/products", summary: "Set what a supplier sells, at what cost", tags: T, access: "staff", permission: "purchasing.manage", params: idParams, body: z.object({ items: z.array(z.object({ variantId: z.string().max(40), supplierSku: z.string().max(60).nullable().optional(), costMinor: z.number().int().min(0), leadTimeDays: z.number().int().min(0).max(365).nullable().optional(), isPreferred: z.boolean().default(false) })).max(2000) }) },
    async ({ req, params, body }) => {
      await db.$transaction([db.supplierProduct.deleteMany({ where: { supplierId: params.id } }), db.supplierProduct.createMany({ data: body.items.map((i) => ({ ...i, supplierId: params.id })) })]);
      await audit(svc, req, { action: "supplier.products", entity: "Supplier", entityId: params.id, summary: `${body.items.length} items` });
      return ok;
    },
  );

  // ── Purchase orders ──
  const poLine = z.object({ variantId: z.string().max(40), quantity: qty, unitCostMinor: z.number().int().min(0).max(100_000_000) });
  route(
    r,
    svc,
    { method: "get", path: "/api/v1/admin/purchase-orders", summary: "Purchase orders", tags: T, access: "staff", permission: "purchasing.manage", query: z.object({ status: z.string().max(20).optional(), page: z.coerce.number().int().min(1).max(500).default(1) }) },
    async ({ query }) => {
      const where = { status: query.status };
      const [total, rows] = await Promise.all([db.purchaseOrder.count({ where }), db.purchaseOrder.findMany({ where, orderBy: { createdAt: "desc" }, skip: (query.page - 1) * 30, take: 30, include: { supplier: { select: { name: true } }, warehouse: { select: { code: true } }, _count: { select: { lines: true } } } })]);
      return { total, rows };
    },
  );
  route(r, svc, { method: "get", path: "/api/v1/admin/purchase-orders/:id", summary: "A purchase order with its lines", tags: T, access: "staff", permission: ["purchasing.manage", "inventory.receive"], params: idParams }, async ({ req, params }) => {
    const po = await db.purchaseOrder.findUnique({ where: { id: params.id }, include: { supplier: true, warehouse: true, lines: true } });
    if (!po) throw notFound();
    const names = await variantNames(svc, po.lines.map((l) => l.variantId), req.ctx.locale);
    return { ...po, lines: po.lines.map((l) => ({ ...l, variant: names.get(l.variantId) })) };
  });
  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/purchase-orders", summary: "Draft a purchase order", tags: T, access: "staff", permission: "purchasing.manage", body: z.object({ supplierId: z.string().max(40), warehouseId: z.string().max(40), expectedAt: z.coerce.date().nullable().optional(), notes: z.string().max(2000).nullable().optional(), lines: z.array(poLine).min(1).max(300) }), status: 201 },
    async ({ req, body }) => {
      const po = await db.$transaction(async (tx) =>
        tx.purchaseOrder.create({
          data: { number: await nextNumber(tx, "po"), supplierId: body.supplierId, warehouseId: body.warehouseId, expectedAt: body.expectedAt ?? null, notes: body.notes ?? null, createdById: req.ctx.staff!.id, subtotalMinor: body.lines.reduce((n, l) => n + l.quantity * l.unitCostMinor, 0), lines: { create: body.lines } },
        }),
      );
      await audit(svc, req, { action: "po.create", entity: "PurchaseOrder", entityId: po.id, summary: po.number });
      return { id: po.id, number: po.number };
    },
  );
  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/purchase-orders/:id/status", summary: "Mark a purchase order as sent to the supplier, or cancel it", tags: T, access: "staff", permission: "purchasing.manage", params: idParams, body: z.object({ status: z.enum(["ORDERED", "CANCELLED"]) }) },
    async ({ req, params, body }) => {
      const po = await db.purchaseOrder.findUnique({ where: { id: params.id } });
      if (!po) throw notFound();
      if (body.status === "ORDERED" && po.status !== "DRAFT") throw conflict("bad_status", "Only a draft can be sent");
      if (body.status === "CANCELLED" && !["DRAFT", "ORDERED"].includes(po.status)) throw conflict("bad_status", "Goods were already received on this order");
      await db.purchaseOrder.update({ where: { id: po.id }, data: { status: body.status, orderedAt: body.status === "ORDERED" ? svc.now() : undefined } });
      await audit(svc, req, { action: `po.${body.status.toLowerCase()}`, entity: "PurchaseOrder", entityId: po.id, summary: po.number });
      return ok;
    },
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/admin/purchase-orders/:id/receive",
      summary: "Receive goods on a purchase order (with IMEI or serial numbers for serialised products)",
      tags: T,
      access: "staff",
      permission: "inventory.receive",
      params: idParams,
      body: z.object({ lines: z.array(z.object({ lineId: z.string().max(40), quantity: z.number().int().min(0).max(100_000), units: z.array(z.object({ serial: z.string().trim().max(40).optional(), imei: z.string().trim().max(20).optional(), imei2: z.string().trim().max(20).optional() })).max(1000).default([]) })).min(1).max(300) }),
    },
    async ({ req, params, body }) => {
      const effects = new StockEffects();
      const result = await db.$transaction(
        async (tx) => {
          const [po] = await tx.$queryRaw<{ id: string; status: string; warehouseId: string; number: string }[]>`SELECT id, status, "warehouseId", number FROM "PurchaseOrder" WHERE id = ${params.id} FOR UPDATE`;
          if (!po) throw notFound();
          if (!["ORDERED", "PARTIAL", "DRAFT"].includes(po.status)) throw conflict("bad_status", "This purchase order cannot receive goods");
          const lines = await tx.purchaseOrderLine.findMany({ where: { purchaseOrderId: po.id }, include: { variant: { include: { product: { select: { serialKind: true, condition: true } } } } } });
          let received = 0;
          for (const input of body.lines) {
            if (input.quantity === 0) continue;
            const line = lines.find((l) => l.id === input.lineId);
            if (!line) throw badRequest("bad_line", "A line is not on this purchase order");
            if (line.receivedQty + input.quantity > line.quantity) throw conflict("too_many", `${line.variant.sku}: only ${line.quantity - line.receivedQty} more are expected`);
            const serialKind = line.variant.product.serialKind;
            if (serialKind !== "NONE" && input.units.length !== input.quantity) throw badRequest("units_needed", `${line.variant.sku}: enter the ${serialKind === "IMEI" ? "IMEI" : "serial number"} of each of the ${input.quantity} units`);
            if (serialKind === "NONE") {
              await addStock(tx, effects, { variantId: line.variantId, warehouseId: po.warehouseId, quantity: input.quantity, reason: "PURCHASE_RECEIPT", unitCostMinor: line.unitCostMinor, refType: "po", refId: po.id, actorId: req.ctx.staff!.id });
            } else {
              for (const u of input.units) {
                const imei = u.imei ? normalizeImei(u.imei) : null;
                const imei2 = u.imei2 ? normalizeImei(u.imei2) : null;
                if (serialKind === "IMEI" && !imei) throw badRequest("bad_imei", `${line.variant.sku}: "${u.imei ?? ""}" is not a valid IMEI (15 digits with a correct check digit)`);
                if (u.imei2 && !imei2) throw badRequest("bad_imei", `${line.variant.sku}: the second IMEI "${u.imei2}" is not valid`);
                if (serialKind === "SERIAL" && !u.serial) throw badRequest("serial_needed", `${line.variant.sku}: enter each serial number`);
                const dup = await tx.serialUnit.findFirst({ where: { OR: [...(imei ? [{ imei }, { imei2: imei }] : []), ...(u.serial ? [{ serial: u.serial }] : [])] } });
                if (dup) throw conflict("duplicate_unit", `${imei ?? u.serial} is already in the system`);
                const unit = await tx.serialUnit.create({ data: { variantId: line.variantId, warehouseId: po.warehouseId, imei, imei2, serial: u.serial || null, costMinor: line.unitCostMinor, condition: line.variant.product.condition, poLineId: line.id } });
                await addStock(tx, effects, { variantId: line.variantId, warehouseId: po.warehouseId, quantity: 1, reason: "PURCHASE_RECEIPT", unitCostMinor: line.unitCostMinor, refType: "po", refId: po.id, actorId: req.ctx.staff!.id, serialUnitId: unit.id });
              }
            }
            await tx.purchaseOrderLine.update({ where: { id: line.id }, data: { receivedQty: { increment: input.quantity } } });
            await tx.supplierProduct.updateMany({ where: { variantId: line.variantId, supplier: { purchaseOrders: { some: { id: po.id } } } }, data: { costMinor: line.unitCostMinor } });
            received += input.quantity;
          }
          const after = await tx.purchaseOrderLine.findMany({ where: { purchaseOrderId: po.id } });
          const done = after.every((l) => l.receivedQty >= l.quantity);
          await tx.purchaseOrder.update({ where: { id: po.id }, data: { status: done ? "RECEIVED" : "PARTIAL", receivedAt: done ? svc.now() : null, orderedAt: po.status === "DRAFT" ? svc.now() : undefined } });
          return { received, status: done ? "RECEIVED" : "PARTIAL", number: po.number };
        },
        { timeout: 60_000 },
      );
      await publishStock(svc, effects);
      await audit(svc, req, { action: "po.receive", entity: "PurchaseOrder", entityId: params.id, summary: `${result.number}: ${result.received} units` });
      return result;
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/admin/purchasing/suggestions", summary: "What to reorder: low stock with the preferred supplier and cost", tags: T, access: "staff", permission: "purchasing.manage" }, async ({ req }) => {
    const low = await lowStock(db, 200);
    const names = await variantNames(svc, low.map((l) => l.variantId), req.ctx.locale);
    const sources = await db.supplierProduct.findMany({ where: { variantId: { in: low.map((l) => l.variantId) } }, include: { supplier: { select: { id: true, name: true } } }, orderBy: [{ isPreferred: "desc" }, { costMinor: "asc" }] });
    return low.map((l) => {
      const src = sources.find((s) => s.variantId === l.variantId);
      return { ...names.get(l.variantId), warehouseId: l.warehouseId, available: l.onHand - l.reserved, reorderPoint: l.reorderPoint, suggestQty: Math.max(l.reorderQty, l.reorderPoint - (l.onHand - l.reserved) + 1), supplier: src?.supplier ?? null, costMinor: src?.costMinor ?? null, leadTimeDays: src?.leadTimeDays ?? null };
    });
  });

  // ── Transfers between locations ──
  route(r, svc, { method: "get", path: "/api/v1/admin/transfers", summary: "Stock transfers between branches", tags: T, access: "staff", permission: "inventory.transfer" }, async () =>
    db.stockTransfer.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { fromWarehouse: { select: { code: true, name: true } }, toWarehouse: { select: { code: true, name: true } }, lines: true } }),
  );
  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/transfers", summary: "Send stock to another location (it leaves now and arrives when received)", tags: T, access: "staff", permission: "inventory.transfer", status: 201, body: z.object({ fromWarehouseId: z.string().max(40), toWarehouseId: z.string().max(40), notes: z.string().max(1000).nullable().optional(), lines: z.array(z.object({ variantId: z.string().max(40), quantity: qty, serialUnitIds: z.array(z.string().max(40)).max(1000).default([]) })).min(1).max(300) }) },
    async ({ req, body }) => {
      if (body.fromWarehouseId === body.toWarehouseId) throw badRequest("same_location", "Choose two different locations");
      const effects = new StockEffects();
      const t = await db.$transaction(
        async (tx) => {
          const number = await nextNumber(tx, "transfer");
          const transfer = await tx.stockTransfer.create({ data: { number, fromWarehouseId: body.fromWarehouseId, toWarehouseId: body.toWarehouseId, notes: body.notes ?? null, createdById: req.ctx.staff!.id, status: "IN_TRANSIT", shippedAt: svc.now(), lines: { create: body.lines } } });
          for (const line of body.lines) {
            const product = await tx.productVariant.findUniqueOrThrow({ where: { id: line.variantId }, select: { product: { select: { serialKind: true } } } });
            if (product.product.serialKind !== "NONE") {
              if (line.serialUnitIds.length !== line.quantity) throw badRequest("units_needed", "Choose which units are sent");
              const moved = await tx.serialUnit.updateMany({ where: { id: { in: line.serialUnitIds }, variantId: line.variantId, warehouseId: body.fromWarehouseId, status: "IN_STOCK" }, data: { status: "IN_TRANSIT" } });
              if (moved.count !== line.quantity) throw conflict("unit_unavailable", "One of the chosen units is not in stock at this location");
            }
            await takeStock(tx, effects, { variantId: line.variantId, warehouseId: body.fromWarehouseId, quantity: line.quantity, reason: "TRANSFER_OUT", refType: "transfer", refId: transfer.id, actorId: req.ctx.staff!.id });
          }
          return transfer;
        },
        { timeout: 30_000 },
      );
      await publishStock(svc, effects);
      await audit(svc, req, { action: "transfer.create", entity: "StockTransfer", entityId: t.id, summary: t.number });
      return { id: t.id, number: t.number };
    },
  );
  route(r, svc, { method: "post", path: "/api/v1/admin/transfers/:id/receive", summary: "Receive a transfer at its destination", tags: T, access: "staff", permission: ["inventory.transfer", "inventory.receive"], params: idParams }, async ({ req, params }) => {
    const effects = new StockEffects();
    await db.$transaction(async (tx) => {
      const [t] = await tx.$queryRaw<{ id: string; status: string; toWarehouseId: string }[]>`SELECT id, status, "toWarehouseId" FROM "StockTransfer" WHERE id = ${params.id} FOR UPDATE`;
      if (!t) throw notFound();
      if (t.status !== "IN_TRANSIT") throw conflict("bad_status", "This transfer is not on its way");
      const lines = await tx.stockTransferLine.findMany({ where: { transferId: t.id } });
      for (const line of lines) {
        await addStock(tx, effects, { variantId: line.variantId, warehouseId: t.toWarehouseId, quantity: line.quantity, reason: "TRANSFER_IN", refType: "transfer", refId: t.id, actorId: req.ctx.staff!.id });
        if (line.serialUnitIds.length) await tx.serialUnit.updateMany({ where: { id: { in: line.serialUnitIds } }, data: { status: "IN_STOCK", warehouseId: t.toWarehouseId } });
        await tx.stockTransferLine.update({ where: { id: line.id }, data: { receivedQty: line.quantity } });
      }
      await tx.stockTransfer.update({ where: { id: t.id }, data: { status: "RECEIVED", receivedAt: svc.now() } });
    });
    await publishStock(svc, effects);
    await audit(svc, req, { action: "transfer.receive", entity: "StockTransfer", entityId: params.id });
    return ok;
  });

  route(
    r,
    svc,
    { method: "get", path: "/api/v1/admin/inventory/availability", summary: "Available units of some variants at every location", tags: T, access: "staff", permission: ["inventory.view", "pos.sell"], query: z.object({ ids: z.string().max(4000) }) },
    async ({ query }) => {
      const ids = query.ids.split(",").filter(Boolean).slice(0, 100);
      if (!ids.length) throw new HttpError(400, "no_ids", "Give variant ids");
      const map = await availability(db, ids);
      return Object.fromEntries(map.entries());
    },
  );

  return r;
}
