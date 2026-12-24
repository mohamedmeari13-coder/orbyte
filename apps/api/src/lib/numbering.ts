import type { Db, Tx } from "./db";

/**
 * Gapless sequence numbers for documents that must not skip (invoices, credit notes) and friendly
 * numbers for everything else. The counter row is updated in the caller's transaction, so a
 * rolled-back sale does not use up a number.
 */
export async function nextValue(tx: Db | Tx, key: string): Promise<number> {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "Counter" ("key", "value") VALUES (${key}, 1)
    ON CONFLICT ("key") DO UPDATE SET "value" = "Counter"."value" + 1
    RETURNING "value"`;
  return Number(rows[0]!.value);
}

const FORMATS = {
  order: (n: number) => `OB-${100000 + n}`,
  pos: (n: number) => `S-${String(n).padStart(6, "0")}`,
  invoice: (n: number) => `${20000 + n}`,
  credit: (n: number) => `C-${String(n).padStart(5, "0")}`,
  repair: (n: number) => `R-${String(n).padStart(5, "0")}`,
  po: (n: number) => `PO-${String(n).padStart(5, "0")}`,
  transfer: (n: number) => `TR-${String(n).padStart(5, "0")}`,
  return: (n: number) => `RT-${String(n).padStart(5, "0")}`,
  ticket: (n: number) => `T-${String(n).padStart(5, "0")}`,
} as const;

export type NumberKind = keyof typeof FORMATS;

export async function nextNumber(tx: Db | Tx, kind: NumberKind): Promise<string> {
  return FORMATS[kind](await nextValue(tx, kind));
}
