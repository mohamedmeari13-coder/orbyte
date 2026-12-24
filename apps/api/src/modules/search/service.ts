import {
  allowedTypos,
  editDistance,
  normalizeBarcode,
  normalizeText,
  parseQuery,
  pickText,
  resolveFilterKeys,
  wordForms,
  type CategoryKind,
  type Locale,
  type LocalizedText,
  type ParsedQuery,
  type SortKey,
  type SpecFilter,
  localizeUnderstood,
} from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { findProductIds, type ListingQuery } from "../catalog/listing";
import { categoryTree, loadCards } from "../catalog/service";

/**
 * Store search. A query is first read for meaning (kind of product, budget, specifications, use,
 * condition: see parseQuery), the remaining words are matched with full-text search in every
 * language, and when nothing matches the words are corrected against the store's own vocabulary
 * (typo tolerance). SKUs and barcodes go straight to their product.
 */

let vocab: { at: number; words: string[] } | null = null;

/** Every word in the search documents (cached for 5 minutes). */
async function vocabulary(svc: Services): Promise<string[]> {
  if (vocab && Date.now() - vocab.at < 300_000) return vocab.words;
  const rows = await svc.db.$queryRaw<{ word: string }[]>`
    SELECT DISTINCT w AS word FROM "Product" p, regexp_split_to_table(p."searchDoc", '\\s+') AS w
    WHERE p."status" = 'ACTIVE' AND length(w) BETWEEN 3 AND 30 LIMIT 50000`;
  vocab = { at: Date.now(), words: rows.map((r) => r.word) };
  return vocab.words;
}

export function clearSearchCache() {
  vocab = null;
}

/** The closest known word, when one is within the typo allowance. */
function correct(word: string, words: string[]): string | null {
  const allowed = allowedTypos(word);
  if (allowed === 0) return null;
  let best: string | null = null;
  let bestD = allowed + 1;
  for (const w of words) {
    if (Math.abs(w.length - word.length) > allowed) continue;
    const d = editDistance(word, w, allowed);
    if (d < bestD || (d === bestD && best !== null && w.length < best.length)) {
      best = w;
      bestD = d;
      if (d === 1 && w.length === word.length) break;
    }
  }
  return best && bestD <= allowed && best !== word ? best : null;
}

/** An exact SKU or barcode: the product it belongs to. */
async function exactCode(svc: Services, raw: string) {
  const compact = raw.replace(/\s+/g, "");
  if (!/^[\w.-]{4,40}$/.test(compact)) return null;
  const barcode = /^\d{8,14}$/.test(compact) ? normalizeBarcode(compact) : null;
  const v = await svc.db.productVariant.findFirst({
    where: { OR: [{ sku: { equals: compact, mode: "insensitive" } }, ...(barcode ? [{ barcode }] : [])], isActive: true, product: { status: "ACTIVE", visibility: "PUBLIC" } },
    select: { id: true, productId: true, sku: true },
  });
  return v;
}

function filtersFrom(parsed: ParsedQuery) {
  const kinds = parsed.kinds as CategoryKind[];
  const specs: SpecFilter[] = [];
  const specAny: SpecFilter[][] = [];
  for (const f of parsed.specs) {
    const resolved = resolveFilterKeys(f, kinds);
    if (resolved.length === 1) specs.push(resolved[0]!);
    else if (resolved.length > 1) specAny.push(resolved);
  }
  return { kinds, specs, specAny };
}

export interface SearchInput {
  q: string;
  locale: Locale;
  page?: number;
  pageSize?: number;
  sort?: SortKey;
  extra?: Partial<ListingQuery>;
  log?: boolean;
}

export async function search(svc: Services, input: SearchInput) {
  const raw = input.q.trim().slice(0, 200);
  const now = svc.now();
  const exact = raw ? await exactCode(svc, raw) : null;
  const parsed = parseQuery(raw);
  const { kinds, specs, specAny } = filtersFrom(parsed);
  const words = parsed.text ? normalizeText(parsed.text).split(" ").filter(Boolean) : [];
  const base: ListingQuery = {
    kinds: kinds.length ? kinds : undefined,
    priceMinMinor: parsed.priceMinMinor,
    priceMaxMinor: parsed.priceMaxMinor,
    refurbished: parsed.refurbished,
    specs,
    specAny,
    sort: input.sort ?? parsed.sort ?? (words.length ? "relevance" : parsed.useCase === "gaming" ? "spec_desc:gpu.vram_gb" : "featured"),
    page: input.page,
    pageSize: input.pageSize ?? 24,
    now,
    ...input.extra,
    ...(input.extra?.specs ? { specs: [...specs, ...input.extra.specs] } : {}),
  };
  let correctedTo: string | null = null;
  let relaxed = false;
  let found = await findProductIds(svc.db, { ...base, wordForms: words.map(wordForms) });
  if (found.total === 0 && words.length) {
    const known = await vocabulary(svc);
    const fixed = words.map((w) => (known.includes(w) ? w : (correct(w, known) ?? w)));
    if (fixed.some((w, i) => w !== words[i])) {
      found = await findProductIds(svc.db, { ...base, wordForms: fixed.map(wordForms) });
      if (found.total > 0) correctedTo = fixed.join(" ");
    }
    if (found.total === 0 && words.length > 1) {
      found = await findProductIds(svc.db, { ...base, wordForms: fixed.map(wordForms), anyWord: true, sort: "relevance" });
      relaxed = found.total > 0;
    }
  }
  let ids = found.ids;
  if (exact && (input.page ?? 1) === 1) ids = [exact.productId, ...ids.filter((id) => id !== exact.productId)];
  const products = await loadCards(svc, ids, input.locale);
  if (input.log !== false && raw && (input.page ?? 1) === 1) {
    void svc.db.searchLog.create({ data: { query: raw.slice(0, 200), results: found.total, locale: input.locale, kinds } }).catch(() => undefined);
  }
  return {
    query: raw,
    understood: localizeUnderstood(parsed.understood, input.locale, await kindNames(svc, input.locale)),
    useCase: parsed.useCase ?? null,
    kinds,
    compatibleWithBuild: Boolean(parsed.compatibleWithBuild),
    exactSku: exact?.sku ?? null,
    correctedTo,
    relaxed,
    total: found.total + (exact && !found.ids.includes(exact.productId) ? 1 : 0),
    products,
  };
}

/** Instant suggestions while typing: products, categories, brands and what the words were read as. */
export async function suggest(svc: Services, q: string, locale: Locale) {
  const raw = q.trim().slice(0, 100);
  if (raw.length < 2) return { products: [], categories: [], brands: [], understood: [] };
  const norm = normalizeText(raw);
  const [result, cats, brands] = await Promise.all([
    search(svc, { q: raw, locale, pageSize: 6, log: false }),
    svc.db.category.findMany({ where: { isActive: true }, select: { slug: true, name: true, kind: true } }),
    svc.db.brand.findMany({ select: { slug: true, name: true } }),
  ]);
  const starts = (text: string) => normalizeText(text).split(" ").some((w) => w.startsWith(norm) || norm.split(" ").some((n) => n.length >= 3 && w.startsWith(n)));
  return {
    products: result.products.map((p) => ({ slug: p.slug, name: p.name, brand: p.brand, priceMinor: p.priceMinor, image: p.image, kind: p.category.kind })),
    categories: cats
      .filter((c) => Object.values(c.name as LocalizedText).some((n) => n && starts(n)))
      .slice(0, 4)
      .map((c) => ({ slug: c.slug, name: pickText(c.name as LocalizedText, locale), kind: c.kind })),
    brands: brands.filter((b) => starts(b.name)).slice(0, 4),
    understood: result.understood,
    correctedTo: result.correctedTo,
    total: result.total,
  };
}

/** A category kind's name in a language (the first category of that kind, groups last). */
async function kindNames(svc: Services, locale: Locale): Promise<(kind: string) => string> {
  const flat = (await categoryTree(svc, locale)).flatMap((n) => [n, ...n.children]);
  return (kind) => flat.find((c) => c.kind === kind)?.name ?? kind.toLowerCase().replace(/_/g, " ");
}
