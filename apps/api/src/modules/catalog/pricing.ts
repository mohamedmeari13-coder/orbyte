import type { Db, Tx } from "../../lib/db";

/**
 * The price a shopper pays right now for each variant: its own price, or a running flash sale's
 * price while units remain in the sale's allowance. The struck-through price is the regular price
 * during a flash sale, otherwise the variant's own "compare at" price.
 */
export interface LivePrice {
  priceMinor: number;
  compareAtMinor: number | null;
  flash: { saleId: string; itemId: string; endsAt: Date; left: number | null } | null;
}

export async function livePrices(db: Db | Tx, variantIds: string[], now: Date): Promise<Map<string, LivePrice>> {
  const out = new Map<string, LivePrice>();
  if (variantIds.length === 0) return out;
  // One after the other: inside a transaction both queries share one connection.
  const variants = await db.productVariant.findMany({ where: { id: { in: variantIds } }, select: { id: true, priceMinor: true, compareAtMinor: true } });
  const flash = await db.flashSaleItem.findMany({
    where: { variantId: { in: variantIds }, flashSale: { isActive: true, startsAt: { lte: now }, endsAt: { gt: now } } },
    include: { flashSale: { select: { endsAt: true } } },
    orderBy: { salePriceMinor: "asc" },
  });
  for (const v of variants) out.set(v.id, { priceMinor: v.priceMinor, compareAtMinor: v.compareAtMinor && v.compareAtMinor > v.priceMinor ? v.compareAtMinor : null, flash: null });
  for (const f of flash) {
    const base = out.get(f.variantId);
    if (!base || base.flash) continue;
    const left = f.quantityLimit === null ? null : f.quantityLimit - f.soldCount;
    if (left !== null && left <= 0) continue;
    if (f.salePriceMinor >= base.priceMinor) continue;
    out.set(f.variantId, {
      priceMinor: f.salePriceMinor,
      compareAtMinor: Math.max(base.priceMinor, base.compareAtMinor ?? 0),
      flash: { saleId: f.flashSaleId, itemId: f.id, endsAt: f.flashSale.endsAt, left },
    });
  }
  return out;
}
