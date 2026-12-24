import type { Services } from "../../lib/context";
import type { Db, Tx } from "../../lib/db";
import { HttpError } from "../../lib/errors";
import type { MovementReason } from "../../generated/prisma/enums";

/**
 * Stock keeping, shared by the online shop, the tills, purchasing, transfers and repairs.
 *
 * Every change happens inside the caller's database transaction and is written twice: to the
 * InventoryLevel row (the current numbers) and to the StockMovement ledger (who, what, why). Rows are
 * locked before they are read for a decision, and the database itself refuses negative stock or a
 * reservation larger than the stock (CHECK constraints), so concurrent sales cannot oversell.
 *
 * Available to sell = onHand − reserved. Online orders reserve stock while the customer pays and
 * the reservation is consumed when the payment is confirmed (or released when it expires). A till
 * sells only what is not reserved.
 */

export class OutOfStock extends HttpError {
  constructor(details: { variantId: string; requested: number; available: number }[]) {
    super(409, "out_of_stock", "Not enough stock for some items", details);
  }
}

/** Collects which variants and locations changed, so live updates go out after the commit. */
export class StockEffects {
  readonly variants = new Set<string>();
  readonly warehouses = new Set<string>();
  touch(variantId: string, warehouseId: string) {
    this.variants.add(variantId);
    this.warehouses.add(warehouseId);
  }
}

interface MoveInput {
  variantId: string;
  warehouseId: string;
  quantity: number;
  reason: MovementReason;
  bucket?: "ON_HAND" | "RESERVED" | "DAMAGED";
  refType?: string;
  refId?: string;
  unitCostMinor?: number | null;
  serialUnitId?: string | null;
  actorId?: string | null;
  note?: string | null;
}

async function ledger(tx: Tx, m: MoveInput) {
  await tx.stockMovement.create({
    data: {
      variantId: m.variantId,
      warehouseId: m.warehouseId,
      quantity: m.quantity,
      reason: m.reason,
      bucket: m.bucket ?? "ON_HAND",
      refType: m.refType,
      refId: m.refId,
      unitCostMinor: m.unitCostMinor ?? null,
      serialUnitId: m.serialUnitId ?? null,
      actorId: m.actorId ?? null,
      note: m.note ?? null,
    },
  });
}

async function ensureLevel(tx: Tx, warehouseId: string, variantId: string) {
  await tx.inventoryLevel.upsert({ where: { warehouseId_variantId: { warehouseId, variantId } }, create: { warehouseId, variantId }, update: {} });
}

interface LockedLevel {
  id: string;
  warehouseId: string;
  onHand: number;
  reserved: number;
}

/** Locks the variant's stock rows in the given locations (in the given order) until the transaction ends. */
async function lockLevels(tx: Tx, variantId: string, warehouseIds: string[]): Promise<LockedLevel[]> {
  if (warehouseIds.length === 0) return [];
  const rows = await tx.$queryRaw<LockedLevel[]>`
    SELECT "id", "warehouseId", "onHand", "reserved" FROM "InventoryLevel"
    WHERE "variantId" = ${variantId} AND "warehouseId" = ANY(${warehouseIds}::text[])
    ORDER BY "id" FOR UPDATE`;
  const order = new Map(warehouseIds.map((w, i) => [w, i]));
  return rows.sort((a, b) => (order.get(a.warehouseId) ?? 0) - (order.get(b.warehouseId) ?? 0));
}

/** Locations online orders may take stock from, best first. */
export async function onlineWarehouses(db: Db | Tx): Promise<string[]> {
  const rows = await db.warehouse.findMany({ where: { isActive: true, sellsOnline: true }, orderBy: [{ priority: "asc" }, { code: "asc" }], select: { id: true } });
  return rows.map((r) => r.id);
}

/** Stock a shopper can buy now, per variant, across the online locations (or the given ones). */
export async function availability(db: Db | Tx, variantIds: string[], warehouseIds?: string[]) {
  const ids = warehouseIds ?? (await onlineWarehouses(db));
  const levels = variantIds.length
    ? await db.inventoryLevel.findMany({ where: { variantId: { in: variantIds }, warehouseId: { in: ids } }, select: { variantId: true, warehouseId: true, onHand: true, reserved: true } })
    : [];
  const out = new Map<string, { available: number; byWarehouse: Record<string, number> }>();
  for (const id of variantIds) out.set(id, { available: 0, byWarehouse: {} });
  for (const l of levels) {
    const entry = out.get(l.variantId)!;
    const free = Math.max(0, l.onHand - l.reserved);
    entry.available += free;
    entry.byWarehouse[l.warehouseId] = free;
  }
  return out;
}

/**
 * Holds stock for an order. Takes from the locations in order, splitting across them when one is
 * not enough. All lines succeed or the whole call fails with OutOfStock listing every short line.
 */
export async function reserveForOrder(
  tx: Tx,
  effects: StockEffects,
  input: { orderId: string; lines: { variantId: string; quantity: number }[]; warehouseIds: string[]; expiresAt: Date },
) {
  const short: { variantId: string; requested: number; available: number }[] = [];
  // Same variant on two lines (a bundle and a single item): reserve the sum once.
  const wanted = new Map<string, number>();
  for (const l of input.lines) wanted.set(l.variantId, (wanted.get(l.variantId) ?? 0) + l.quantity);
  // Lock in a fixed order (by variant id) so two checkouts never wait on each other in a circle.
  for (const variantId of [...wanted.keys()].sort()) {
    const need = wanted.get(variantId)!;
    const levels = await lockLevels(tx, variantId, input.warehouseIds);
    const free = levels.reduce((n, l) => n + Math.max(0, l.onHand - l.reserved), 0);
    if (free < need) {
      short.push({ variantId, requested: need, available: free });
      continue;
    }
    let left = need;
    for (const l of levels) {
      if (left === 0) break;
      const take = Math.min(left, Math.max(0, l.onHand - l.reserved));
      if (take === 0) continue;
      await tx.inventoryLevel.update({ where: { id: l.id }, data: { reserved: { increment: take } } });
      await tx.reservation.create({ data: { variantId, warehouseId: l.warehouseId, quantity: take, orderId: input.orderId, expiresAt: input.expiresAt } });
      await ledger(tx, { variantId, warehouseId: l.warehouseId, quantity: take, reason: "RESERVE", bucket: "RESERVED", refType: "order", refId: input.orderId });
      effects.touch(variantId, l.warehouseId);
      left -= take;
    }
  }
  if (short.length) throw new OutOfStock(short);
}

/** Gives back an order's held stock (payment failed, order cancelled or expired). */
export async function releaseOrder(tx: Tx, effects: StockEffects, orderId: string, actorId?: string) {
  const held = await tx.reservation.findMany({ where: { orderId, status: "ACTIVE" } });
  for (const r of held) {
    const claimed = await tx.reservation.updateMany({ where: { id: r.id, status: "ACTIVE" }, data: { status: "RELEASED", releasedAt: new Date() } });
    if (claimed.count === 0) continue;
    await tx.inventoryLevel.update({ where: { warehouseId_variantId: { warehouseId: r.warehouseId, variantId: r.variantId } }, data: { reserved: { decrement: r.quantity } } });
    await ledger(tx, { variantId: r.variantId, warehouseId: r.warehouseId, quantity: -r.quantity, reason: "RELEASE", bucket: "RESERVED", refType: "order", refId: orderId, actorId });
    effects.touch(r.variantId, r.warehouseId);
  }
  return held.length;
}

/** Turns an order's held stock into a sale: the units leave the shelves. */
export async function consumeOrder(tx: Tx, effects: StockEffects, orderId: string) {
  const held = await tx.reservation.findMany({ where: { orderId, status: "ACTIVE" }, include: { variant: { select: { costMinor: true } } } });
  for (const r of held) {
    const claimed = await tx.reservation.updateMany({ where: { id: r.id, status: "ACTIVE" }, data: { status: "CONSUMED" } });
    if (claimed.count === 0) continue;
    await tx.inventoryLevel.update({
      where: { warehouseId_variantId: { warehouseId: r.warehouseId, variantId: r.variantId } },
      data: { reserved: { decrement: r.quantity }, onHand: { decrement: r.quantity } },
    });
    await ledger(tx, { variantId: r.variantId, warehouseId: r.warehouseId, quantity: -r.quantity, reason: "SALE_ONLINE", refType: "order", refId: orderId, unitCostMinor: r.variant.costMinor });
    effects.touch(r.variantId, r.warehouseId);
  }
  return held;
}

/** Sells from one location straight away (the till). Reserved stock is never sold here. */
export async function takeStock(
  tx: Tx,
  effects: StockEffects,
  input: { variantId: string; warehouseId: string; quantity: number; reason: MovementReason; refType: string; refId: string; actorId?: string; serialUnitId?: string | null; note?: string },
) {
  const [level] = await lockLevels(tx, input.variantId, [input.warehouseId]);
  const free = level ? level.onHand - level.reserved : 0;
  if (!level || free < input.quantity) throw new OutOfStock([{ variantId: input.variantId, requested: input.quantity, available: Math.max(0, free) }]);
  await tx.inventoryLevel.update({ where: { id: level.id }, data: { onHand: { decrement: input.quantity } } });
  const variant = await tx.productVariant.findUniqueOrThrow({ where: { id: input.variantId }, select: { costMinor: true } });
  await ledger(tx, { ...input, quantity: -input.quantity, unitCostMinor: variant.costMinor });
  effects.touch(input.variantId, input.warehouseId);
  return variant.costMinor;
}

/**
 * Adds units to a location (deliveries, returns, transfers in, counts). Deliveries with a cost
 * update the variant's moving average cost: (old cost × units held + new cost × units received) ÷ total.
 */
export async function addStock(
  tx: Tx,
  effects: StockEffects,
  input: { variantId: string; warehouseId: string; quantity: number; reason: MovementReason; unitCostMinor?: number; refType?: string; refId?: string; actorId?: string; note?: string; serialUnitId?: string | null },
) {
  if (input.quantity <= 0) throw new HttpError(400, "bad_quantity", "Quantity must be positive");
  await ensureLevel(tx, input.warehouseId, input.variantId);
  if (input.unitCostMinor !== undefined && input.reason === "PURCHASE_RECEIPT") {
    const variant = await tx.productVariant.findUniqueOrThrow({ where: { id: input.variantId }, select: { costMinor: true } });
    const held = await tx.inventoryLevel.aggregate({ where: { variantId: input.variantId }, _sum: { onHand: true } });
    const units = held._sum.onHand ?? 0;
    const cost = Math.round((variant.costMinor * units + input.unitCostMinor * input.quantity) / (units + input.quantity));
    await tx.productVariant.update({ where: { id: input.variantId }, data: { costMinor: cost } });
  }
  await tx.inventoryLevel.update({ where: { warehouseId_variantId: { warehouseId: input.warehouseId, variantId: input.variantId } }, data: { onHand: { increment: input.quantity } } });
  await ledger(tx, input);
  effects.touch(input.variantId, input.warehouseId);
}

/**
 * Sets the counted quantity, or moves units between sellable and damaged. A count below what is
 * reserved is refused: the reserved units are promised to customers.
 */
export async function adjustStock(
  tx: Tx,
  effects: StockEffects,
  input: { variantId: string; warehouseId: string; kind: "count" | "add" | "remove" | "damage" | "undamage" | "write_off_damaged"; quantity: number; actorId?: string; note: string },
) {
  await ensureLevel(tx, input.warehouseId, input.variantId);
  const [level] = await lockLevels(tx, input.variantId, [input.warehouseId]);
  const row = await tx.inventoryLevel.findUniqueOrThrow({ where: { id: level!.id } });
  const base = { variantId: input.variantId, warehouseId: input.warehouseId, actorId: input.actorId, note: input.note, refType: "adjustment" };
  const q = input.quantity;
  switch (input.kind) {
    case "count": {
      if (q < row.reserved) throw new HttpError(409, "below_reserved", `${row.reserved} units are reserved for orders; the count cannot be lower`);
      const delta = q - row.onHand;
      if (delta === 0) return;
      await tx.inventoryLevel.update({ where: { id: row.id }, data: { onHand: q } });
      await ledger(tx, { ...base, quantity: delta, reason: "COUNT" });
      break;
    }
    case "add":
      await tx.inventoryLevel.update({ where: { id: row.id }, data: { onHand: { increment: q } } });
      await ledger(tx, { ...base, quantity: q, reason: "ADJUSTMENT" });
      break;
    case "remove":
      if (row.onHand - row.reserved < q) throw new OutOfStock([{ variantId: input.variantId, requested: q, available: row.onHand - row.reserved }]);
      await tx.inventoryLevel.update({ where: { id: row.id }, data: { onHand: { decrement: q } } });
      await ledger(tx, { ...base, quantity: -q, reason: "ADJUSTMENT" });
      break;
    case "damage":
      if (row.onHand - row.reserved < q) throw new OutOfStock([{ variantId: input.variantId, requested: q, available: row.onHand - row.reserved }]);
      await tx.inventoryLevel.update({ where: { id: row.id }, data: { onHand: { decrement: q }, damaged: { increment: q } } });
      await ledger(tx, { ...base, quantity: -q, reason: "DAMAGE" });
      await ledger(tx, { ...base, quantity: q, reason: "DAMAGE", bucket: "DAMAGED" });
      break;
    case "undamage":
      if (row.damaged < q) throw new HttpError(409, "not_enough_damaged", "Fewer damaged units than that");
      await tx.inventoryLevel.update({ where: { id: row.id }, data: { onHand: { increment: q }, damaged: { decrement: q } } });
      await ledger(tx, { ...base, quantity: q, reason: "REFURBISH" });
      await ledger(tx, { ...base, quantity: -q, reason: "REFURBISH", bucket: "DAMAGED" });
      break;
    case "write_off_damaged":
      if (row.damaged < q) throw new HttpError(409, "not_enough_damaged", "Fewer damaged units than that");
      await tx.inventoryLevel.update({ where: { id: row.id }, data: { damaged: { decrement: q } } });
      await ledger(tx, { ...base, quantity: -q, reason: "ADJUSTMENT", bucket: "DAMAGED" });
      break;
  }
  effects.touch(input.variantId, input.warehouseId);
}

/** Sends live updates and low-stock alerts for what a committed transaction changed. */
export async function publishStock(svc: Services, effects: StockEffects) {
  if (effects.variants.size === 0) return;
  svc.events.publish({ type: "stock.changed", variantIds: [...effects.variants], warehouseIds: [...effects.warehouses] });
  const low = await svc.db.inventoryLevel.findMany({
    where: { variantId: { in: [...effects.variants] }, warehouseId: { in: [...effects.warehouses] }, reorderPoint: { gt: 0 } },
    select: { variantId: true, warehouseId: true, onHand: true, reserved: true, reorderPoint: true },
  });
  for (const l of low) {
    const available = l.onHand - l.reserved;
    if (available <= l.reorderPoint) svc.events.publish({ type: "stock.low", variantId: l.variantId, warehouseId: l.warehouseId, available });
  }
}

/** Stock levels at or under their reorder point, for the dashboard and the purchasing screen. */
export async function lowStock(db: Db, limit = 50) {
  return db.$queryRaw<{ variantId: string; warehouseId: string; onHand: number; reserved: number; reorderPoint: number; reorderQty: number }[]>`
    SELECT "variantId", "warehouseId", "onHand", "reserved", "reorderPoint", "reorderQty"
    FROM "InventoryLevel"
    WHERE "reorderPoint" > 0 AND "onHand" - "reserved" <= "reorderPoint"
    ORDER BY ("onHand" - "reserved") - "reorderPoint" ASC
    LIMIT ${limit}`;
}
