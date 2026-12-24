import { allTexts, normalizeText, wordForms, type LocalizedText } from "@orbyte/shared";
import type { Db, Tx } from "./db";

/**
 * Builds the search document of a product: its names and tagline in every language, brand,
 * category, SKUs, barcodes, option values and the text of its specifications, normalised the same
 * way as a visitor's query (see normalizeText) and with Arabic and Hebrew prefixes removed.
 */
export async function refreshSearchDoc(db: Db | Tx, productId: string) {
  const p = await db.product.findUnique({
    where: { id: productId },
    include: { brand: true, category: { include: { parent: true } }, variants: true, specs: true },
  });
  if (!p) return;
  const parts: string[] = [
    allTexts(p.name as LocalizedText, p.tagline as LocalizedText | null),
    p.brand.name,
    allTexts(p.category.name as LocalizedText, p.category.parent?.name as LocalizedText | undefined),
    ...p.variants.flatMap((v) => [v.sku, v.barcode ?? "", allTexts(v.name as LocalizedText | null), ...Object.values((v.options ?? {}) as Record<string, string>)]),
    ...p.specs.flatMap((s) => (typeof s.value === "string" ? [s.value] : Array.isArray(s.value) ? (s.value as string[]) : [])),
  ];
  const words = new Set<string>();
  for (const w of normalizeText(parts.join(" ")).split(" ")) if (w) for (const f of wordForms(w)) words.add(f);
  await db.product.update({ where: { id: productId }, data: { searchDoc: [...words].join(" ").slice(0, 20_000) } });
}
