import { specDef, type SpecFilter, type SortKey } from "@orbyte/shared";
import { Prisma, type Db } from "../../lib/db";

/**
 * The catalogue query behind category pages, search results, the assistant and the PC builder:
 * filters by category, kind, brand, price (including running flash sales), condition, stock and any
 * specification, matches words with PostgreSQL full-text search (prefix matching, every language),
 * and sorts by relevance, price, rating, popularity, novelty or a specification value.
 */
export interface ListingQuery {
  categoryIds?: string[];
  kinds?: string[];
  brandSlugs?: string[];
  priceMinMinor?: number;
  priceMaxMinor?: number;
  refurbished?: boolean;
  specs?: SpecFilter[];
  /** Each group matches when any one of its filters does (a "65 W" that may be a charger or a PSU). */
  specAny?: SpecFilter[][];
  /** Word groups: every group must match, any form within a group may (Arabic and Hebrew prefixes). */
  wordForms?: string[][];
  /** Any of these values (the filter panel's checkboxes). */
  specIn?: { key: string; values: (string | number)[] }[];
  inStock?: boolean;
  /** Normalised words; each must match (as a word start) unless `anyWord`. */
  words?: string[];
  anyWord?: boolean;
  productIds?: string[];
  excludeIds?: string[];
  sort?: SortKey | "bestselling" | "featured";
  page?: number;
  pageSize?: number;
  now: Date;
}

const SAFE_WORD = /^[\p{L}\p{N}]+$/u;

/** words → 'w1:* & w2:*' for to_tsquery, dropping anything that is not letters or digits. */
export function tsQuery(words: string[], any = false): string | null {
  const clean = words.flatMap((w) => w.split(/[^\p{L}\p{N}]+/u)).filter((w) => w && SAFE_WORD.test(w)).slice(0, 12);
  if (clean.length === 0) return null;
  return clean.map((w) => `${w}:*`).join(any ? " | " : " & ");
}

function specCondition(f: SpecFilter): Prisma.Sql | null {
  const def = specDef(f.key);
  if (!def) return null;
  const base = Prisma.sql`s."productId" = p."id" AND s."key" = ${f.key}`;
  if (def.type === "number" && typeof f.value === "number") {
    const op = f.op === "gte" ? Prisma.sql`>=` : f.op === "lte" ? Prisma.sql`<=` : Prisma.sql`=`;
    return Prisma.sql`EXISTS (SELECT 1 FROM "ProductSpec" s WHERE ${base} AND s."valueNum" ${op} ${f.value})`;
  }
  if (def.type === "bool") return Prisma.sql`EXISTS (SELECT 1 FROM "ProductSpec" s WHERE ${base} AND s."valueText" = ${String(Boolean(f.value))})`;
  if (def.type === "list") return Prisma.sql`EXISTS (SELECT 1 FROM "ProductSpec" s WHERE ${base} AND s."value" @> ${JSON.stringify([String(f.value)])}::jsonb)`;
  return Prisma.sql`EXISTS (SELECT 1 FROM "ProductSpec" s WHERE ${base} AND lower(s."valueText") = lower(${String(f.value)}))`;
}

function specInCondition(f: { key: string; values: (string | number)[] }): Prisma.Sql | null {
  const def = specDef(f.key);
  if (!def || f.values.length === 0) return null;
  const base = Prisma.sql`s."productId" = p."id" AND s."key" = ${f.key}`;
  if (def.type === "number") {
    const nums = f.values.map(Number).filter(Number.isFinite);
    if (!nums.length) return null;
    return Prisma.sql`EXISTS (SELECT 1 FROM "ProductSpec" s WHERE ${base} AND s."valueNum" = ANY(${nums}::float8[]))`;
  }
  const texts = f.values.map((v) => String(v).toLowerCase());
  if (def.type === "list") {
    return Prisma.sql`EXISTS (SELECT 1 FROM "ProductSpec" s WHERE ${base} AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(s."value") e WHERE lower(e) = ANY(${texts}::text[])))`;
  }
  return Prisma.sql`EXISTS (SELECT 1 FROM "ProductSpec" s WHERE ${base} AND lower(s."valueText") = ANY(${texts}::text[]))`;
}

function livePriceSql(now: Date) {
  return Prisma.sql`
    SELECT v."productId", MIN(COALESCE(fs.price, v."priceMinor")) AS price
    FROM "ProductVariant" v
    LEFT JOIN LATERAL (
      SELECT MIN(fi."salePriceMinor") AS price FROM "FlashSaleItem" fi
      JOIN "FlashSale" f ON f."id" = fi."flashSaleId"
      WHERE fi."variantId" = v."id" AND f."isActive" AND f."startsAt" <= ${now} AND f."endsAt" > ${now}
        AND (fi."quantityLimit" IS NULL OR fi."soldCount" < fi."quantityLimit") AND fi."salePriceMinor" < v."priceMinor"
    ) fs ON TRUE
    WHERE v."isActive"
    GROUP BY v."productId"`;
}

/** [[a, b], [c]] → '(a:* | b:*) & c:*' (or joined with | when `any`). */
export function tsQueryForms(groups: string[][], any = false): string | null {
  const parts = groups
    .map((forms) => [...new Set(forms.flatMap((w) => w.split(/[^\p{L}\p{N}]+/u)).filter((w) => w && SAFE_WORD.test(w)))].slice(0, 4))
    .filter((forms) => forms.length > 0)
    .slice(0, 10)
    .map((forms) => (forms.length === 1 ? `${forms[0]}:*` : `(${forms.map((f) => `${f}:*`).join(" | ")})`));
  return parts.length ? parts.join(any ? " | " : " & ") : null;
}

function textQuery(q: ListingQuery): string | null {
  if (q.wordForms?.length) return tsQueryForms(q.wordForms, q.anyWord);
  return q.words?.length ? tsQuery(q.words, q.anyWord) : null;
}

export function whereClause(q: ListingQuery, tsq: string | null): Prisma.Sql {
  const parts: Prisma.Sql[] = [Prisma.sql`p."status" = 'ACTIVE'`, Prisma.sql`p."visibility" = 'PUBLIC'`];
  if (q.categoryIds?.length) parts.push(Prisma.sql`p."categoryId" = ANY(${q.categoryIds}::text[])`);
  if (q.kinds?.length) parts.push(Prisma.sql`c."kind" = ANY(${q.kinds}::text[])`);
  if (q.brandSlugs?.length) parts.push(Prisma.sql`b."slug" = ANY(${q.brandSlugs}::text[])`);
  if (q.productIds) parts.push(Prisma.sql`p."id" = ANY(${q.productIds}::text[])`);
  if (q.excludeIds?.length) parts.push(Prisma.sql`NOT (p."id" = ANY(${q.excludeIds}::text[]))`);
  if (q.refurbished === true) parts.push(Prisma.sql`p."condition" <> 'NEW'`);
  if (q.refurbished === false) parts.push(Prisma.sql`p."condition" = 'NEW'`);
  if (q.priceMinMinor !== undefined) parts.push(Prisma.sql`lp.price >= ${q.priceMinMinor}`);
  if (q.priceMaxMinor !== undefined) parts.push(Prisma.sql`lp.price <= ${q.priceMaxMinor}`);
  for (const f of q.specs ?? []) {
    const c = specCondition(f);
    if (c) parts.push(c);
  }
  for (const group of q.specAny ?? []) {
    const conds = group.map(specCondition).filter((c): c is Prisma.Sql => Boolean(c));
    if (conds.length) parts.push(Prisma.sql`(${Prisma.join(conds, " OR ")})`);
  }
  for (const f of q.specIn ?? []) {
    const c = specInCondition(f);
    if (c) parts.push(c);
  }
  if (q.inStock) {
    parts.push(Prisma.sql`EXISTS (
      SELECT 1 FROM "InventoryLevel" l JOIN "ProductVariant" v2 ON v2."id" = l."variantId" JOIN "Warehouse" w ON w."id" = l."warehouseId"
      WHERE v2."productId" = p."id" AND v2."isActive" AND w."sellsOnline" AND w."isActive" AND l."onHand" - l."reserved" > 0)`);
  }
  if (tsq) parts.push(Prisma.sql`to_tsvector('simple', p."searchDoc") @@ to_tsquery('simple', ${tsq})`);
  return Prisma.join(parts, " AND ");
}

function orderClause(q: ListingQuery, tsq: string | null): Prisma.Sql {
  const sort = q.sort ?? (tsq ? "relevance" : "featured");
  const tail = Prisma.sql`p."createdAt" DESC, p."id"`;
  if (typeof sort === "string" && (sort.startsWith("spec_desc:") || sort.startsWith("spec_asc:"))) {
    const [dir, key] = sort.split(":") as [string, string];
    const val = Prisma.sql`(SELECT s."valueNum" FROM "ProductSpec" s WHERE s."productId" = p."id" AND s."key" = ${key} ORDER BY s."variantId" NULLS FIRST LIMIT 1)`;
    return dir === "spec_desc" ? Prisma.sql`${val} DESC NULLS LAST, ${tail}` : Prisma.sql`${val} ASC NULLS LAST, ${tail}`;
  }
  switch (sort) {
    case "price_asc":
      return Prisma.sql`lp.price ASC, ${tail}`;
    case "price_desc":
      return Prisma.sql`lp.price DESC, ${tail}`;
    case "newest":
      return Prisma.sql`COALESCE(p."releaseDate", p."createdAt") DESC, p."id"`;
    case "rating":
      return Prisma.sql`(p."ratingAvg" * ln(p."ratingCount" + 1)) DESC, ${tail}`;
    case "bestselling":
      return Prisma.sql`(
        COALESCE((SELECT SUM(oi."quantity") FROM "OrderItem" oi JOIN "Order" o ON o."id" = oi."orderId"
          WHERE oi."productId" = p."id" AND o."paidAt" > ${new Date(q.now.getTime() - 90 * 86_400_000)}), 0)
        + COALESCE((SELECT SUM(pl."quantity") FROM "PosSaleLine" pl JOIN "PosSale" ps ON ps."id" = pl."saleId"
          WHERE pl."productId" = p."id" AND ps."status" = 'COMPLETED' AND ps."createdAt" > ${new Date(q.now.getTime() - 90 * 86_400_000)}), 0)
      ) DESC, ${tail}`;
    case "relevance":
      if (tsq) return Prisma.sql`ts_rank(to_tsvector('simple', p."searchDoc"), to_tsquery('simple', ${tsq})) DESC, p."isFeatured" DESC, ${tail}`;
      return Prisma.sql`p."isFeatured" DESC, ${tail}`;
    default:
      return Prisma.sql`p."isFeatured" DESC, ${tail}`;
  }
}

export async function findProductIds(db: Db, q: ListingQuery): Promise<{ ids: string[]; total: number }> {
  const tsq = textQuery(q);
  if ((q.words?.length || q.wordForms?.length) && !tsq) return { ids: [], total: 0 };
  const where = whereClause(q, tsq);
  const from = Prisma.sql`
    FROM "Product" p
    JOIN "Category" c ON c."id" = p."categoryId"
    JOIN "Brand" b ON b."id" = p."brandId"
    JOIN (${livePriceSql(q.now)}) lp ON lp."productId" = p."id"`;
  const pageSize = Math.min(Math.max(q.pageSize ?? 24, 1), 100);
  const offset = (Math.max(q.page ?? 1, 1) - 1) * pageSize;
  const [rows, count] = await Promise.all([
    db.$queryRaw<{ id: string }[]>`SELECT p."id" ${from} WHERE ${where} ORDER BY ${orderClause(q, tsq)} LIMIT ${pageSize} OFFSET ${offset}`,
    db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n ${from} WHERE ${where}`,
  ]);
  return { ids: rows.map((r) => r.id), total: Number(count[0]?.n ?? 0) };
}

/**
 * Filter panel contents for a base set (category and words, before the shopper's own filters):
 * brands, price range, and for each filterable specification its values or range with counts.
 */
export async function facets(db: Db, q: ListingQuery, specKeys: readonly string[]) {
  const tsq = textQuery(q);
  const base: ListingQuery = { categoryIds: q.categoryIds, kinds: q.kinds, refurbished: q.refurbished, words: q.words, wordForms: q.wordForms, anyWord: q.anyWord, productIds: q.productIds, now: q.now };
  const where = whereClause(base, tsq);
  const from = Prisma.sql`
    FROM "Product" p
    JOIN "Category" c ON c."id" = p."categoryId"
    JOIN "Brand" b ON b."id" = p."brandId"
    JOIN (${livePriceSql(q.now)}) lp ON lp."productId" = p."id"`;
  const [brands, price, specRows] = await Promise.all([
    db.$queryRaw<{ slug: string; name: string; n: bigint }[]>`SELECT b."slug", b."name", COUNT(*)::bigint AS n ${from} WHERE ${where} GROUP BY b."slug", b."name" ORDER BY b."name"`,
    db.$queryRaw<{ min: number | null; max: number | null }[]>`SELECT MIN(lp.price) AS min, MAX(lp.price) AS max ${from} WHERE ${where}`,
    specKeys.length
      ? db.$queryRaw<{ key: string; text: string | null; num: number | null; n: bigint }[]>`
          SELECT s."key", s."valueText" AS text, s."valueNum" AS num, COUNT(DISTINCT p."id")::bigint AS n
          ${from} JOIN "ProductSpec" s ON s."productId" = p."id"
          WHERE ${where} AND s."key" = ANY(${[...specKeys]}::text[])
          GROUP BY s."key", s."valueText", s."valueNum"`
      : Promise.resolve([]),
  ]);
  const specs: Record<string, { kind: "range" | "options" | "bool"; min?: number; max?: number; options?: { value: string | number; count: number }[]; count?: number }> = {};
  for (const key of specKeys) {
    const def = specDef(key);
    if (!def?.filter) continue;
    const rows = specRows.filter((r) => r.key === key);
    if (rows.length === 0) continue;
    if (def.filter === "range") {
      const nums = rows.map((r) => r.num).filter((n): n is number => n !== null);
      if (nums.length) specs[key] = { kind: "range", min: Math.min(...nums), max: Math.max(...nums) };
    } else if (def.filter === "bool") {
      const yes = rows.filter((r) => r.text === "true").reduce((n, r) => n + Number(r.n), 0);
      if (yes > 0) specs[key] = { kind: "bool", count: yes };
    } else {
      const map = new Map<string | number, number>();
      for (const r of rows) {
        const v = def.type === "number" ? r.num : r.text;
        if (v === null || v === undefined) continue;
        if (def.type === "list") for (const part of String(v).split(", ")) map.set(part, (map.get(part) ?? 0) + Number(r.n));
        else map.set(v, (map.get(v) ?? 0) + Number(r.n));
      }
      const options = [...map.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => (typeof a.value === "number" && typeof b.value === "number" ? a.value - b.value : String(a.value).localeCompare(String(b.value))));
      if (options.length > 1) specs[key] = { kind: "options", options };
    }
  }
  return {
    brands: brands.map((b) => ({ slug: b.slug, name: b.name, count: Number(b.n) })),
    price: { min: price[0]?.min ?? 0, max: price[0]?.max ?? 0 },
    specs,
  };
}

/** Stores valueNum/valueText next to a specification value so it can be filtered and sorted. */
export function specColumns(value: unknown): { valueNum: number | null; valueText: string | null } {
  if (typeof value === "number") return { valueNum: value, valueText: null };
  if (typeof value === "boolean") return { valueNum: value ? 1 : 0, valueText: String(value) };
  if (Array.isArray(value)) return { valueNum: null, valueText: value.join(", ").slice(0, 500) };
  if (typeof value === "string") return { valueNum: null, valueText: value.slice(0, 500) };
  return { valueNum: null, valueText: null };
}

/**
 * Reads the filter part of a listing address: brand=a,b · price=1000..5000 (shekels) ·
 * s.<spec>=8..16 (range) · s.<spec>=A|B (any of) · s.<spec>=1 (yes) · stock=1 · cond=new|refurb.
 */
export function filtersFromQuery(query: Record<string, unknown>): Pick<ListingQuery, "brandSlugs" | "priceMinMinor" | "priceMaxMinor" | "specs" | "specIn" | "inStock" | "refurbished"> {
  const out: ReturnType<typeof filtersFromQuery> = {};
  const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 300) : Array.isArray(v) ? String(v[0] ?? "").slice(0, 300) : "");
  const brand = str(query.brand);
  if (brand) out.brandSlugs = brand.split(",").map((b) => b.trim()).filter((b) => /^[a-z0-9-]{1,60}$/.test(b)).slice(0, 20);
  const price = /^(\d*)\.\.(\d*)$/.exec(str(query.price));
  if (price) {
    if (price[1]) out.priceMinMinor = Number(price[1]) * 100;
    if (price[2]) out.priceMaxMinor = Number(price[2]) * 100;
  }
  if (str(query.stock) === "1") out.inStock = true;
  if (str(query.cond) === "refurb") out.refurbished = true;
  if (str(query.cond) === "new") out.refurbished = false;
  for (const [k, raw] of Object.entries(query)) {
    if (!k.startsWith("s.")) continue;
    const key = k.slice(2);
    const def = specDef(key);
    const v = str(raw);
    if (!def || !v) continue;
    const range = /^(-?[\d.]*)\.\.(-?[\d.]*)$/.exec(v);
    if (def.type === "number" && range) {
      out.specs ??= [];
      if (range[1] !== "" && Number.isFinite(Number(range[1]))) out.specs.push({ key, op: "gte", value: Number(range[1]) });
      if (range[2] !== "" && Number.isFinite(Number(range[2]))) out.specs.push({ key, op: "lte", value: Number(range[2]) });
    } else if (def.type === "bool") {
      out.specs ??= [];
      out.specs.push({ key, op: "eq", value: v === "1" || v === "true" });
    } else {
      out.specIn ??= [];
      out.specIn.push({ key, values: v.split("|").map((x) => x.trim()).filter(Boolean).slice(0, 20) });
    }
  }
  return out;
}
