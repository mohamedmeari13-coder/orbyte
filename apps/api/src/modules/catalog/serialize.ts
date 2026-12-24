import {
  CONDITION_LABELS,
  DEFAULT_THEMES,
  isCategoryKind,
  LAYOUT_OF,
  MODEL_OF,
  pickText,
  templateFor,
  type CategoryKind,
  type CategoryTheme,
  type Condition,
  type Locale,
  type LocalizedText,
  type SpecValue,
} from "@orbyte/shared";
import type { Storage } from "../../lib/storage";
import type { LivePrice } from "./pricing";

/** Shapes the API sends to the storefront. Texts arrive already in the visitor's language. */
export type SpecRow = { key: string; value: unknown; variantId: string | null };

/** Product values first, then the chosen variant's own values on top. */
export function mergeSpecs(rows: SpecRow[], variantId?: string | null): Record<string, SpecValue> {
  const out: Record<string, SpecValue> = {};
  for (const r of rows) if (!r.variantId) out[r.key] = r.value as SpecValue;
  if (variantId) for (const r of rows) if (r.variantId === variantId) out[r.key] = r.value as SpecValue;
  return out;
}

export interface MediaRef {
  id: string;
  kind: string;
  storageKey: string;
  width: number | null;
  height: number | null;
  alt: unknown;
  variants: unknown;
  blurDataUrl: string | null;
  mime: string;
}

export interface PictureOut {
  id: string;
  kind: string;
  url: string;
  width: number | null;
  height: number | null;
  alt: string;
  blur: string | null;
  sources: { format: string; width: number; url: string }[];
}

export function picture(storage: Storage, m: MediaRef, locale: Locale, fallbackAlt = ""): PictureOut {
  const sources = Array.isArray(m.variants) ? (m.variants as { format: string; width: number; key: string }[]).map((v) => ({ format: v.format, width: v.width, url: storage.publicUrl(v.key) })) : [];
  return {
    id: m.id,
    kind: m.kind,
    url: storage.publicUrl(m.storageKey),
    width: m.width,
    height: m.height,
    alt: pickText(m.alt as LocalizedText | null, locale) || fallbackAlt,
    blur: m.blurDataUrl,
    sources,
  };
}

export function categoryTheme(kind: string, override: unknown): CategoryTheme {
  const base = isCategoryKind(kind) ? DEFAULT_THEMES[kind] : DEFAULT_THEMES.GROUP;
  const o = (override ?? {}) as Partial<CategoryTheme>;
  return { ...base, ...Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === "string" && v)) } as CategoryTheme;
}

export type StockState = "in_stock" | "low" | "out";

export function stockState(available: number): StockState {
  if (available <= 0) return "out";
  if (available <= 3) return "low";
  return "in_stock";
}

export interface CardInput {
  id: string;
  slug: string;
  name: unknown;
  tagline: unknown;
  condition: string;
  isFeatured: boolean;
  releaseDate: Date | null;
  createdAt: Date;
  ratingAvg: number;
  ratingCount: number;
  model3d: unknown;
  isDemo: boolean;
  brand: { name: string; slug: string };
  category: { slug: string; kind: string; name: unknown; theme: unknown };
  variants: { id: string; isDefault: boolean; colorHex: string | null; options: unknown; isActive: boolean; position: number }[];
  media: { media: MediaRef; role: string; position: number }[];
  specs: SpecRow[];
}

/** Height, width and depth in millimetres, when the specifications give height and width. */
export function dimsOf(specs: Record<string, unknown>): { h: number; w: number; d: number | null } | null {
  const h = specs["build.height_mm"];
  const w = specs["build.width_mm"];
  const d = specs["build.depth_mm"];
  return typeof h === "number" && typeof w === "number" ? { h, w, d: typeof d === "number" ? d : null } : null;
}

/** A product card: everything a listing tile needs. */
export function productCard(p: CardInput, locale: Locale, storage: Storage, prices: Map<string, LivePrice>, stock: Map<string, { available: number }>, now: Date) {
  const active = p.variants.filter((v) => v.isActive).sort((a, b) => a.position - b.position);
  const def = active.find((v) => v.isDefault) ?? active[0];
  const priced = active.map((v) => ({ v, price: prices.get(v.id) })).filter((x) => x.price);
  const cheapest = priced.sort((a, b) => a.price!.priceMinor - b.price!.priceMinor)[0];
  const kind = (isCategoryKind(p.category.kind) ? p.category.kind : "GROUP") as CategoryKind;
  const specs = mergeSpecs(p.specs, def?.id);
  const highlights = templateFor(kind)
    .highlights.filter((k) => specs[k] !== undefined)
    .map((k) => ({ key: k, value: specs[k] }));
  const available = active.reduce((n, v) => n + (stock.get(v.id)?.available ?? 0), 0);
  const image = [...p.media].sort((a, b) => (a.role === "HERO" ? -1 : 0) - (b.role === "HERO" ? -1 : 0) || a.position - b.position).find((m) => m.media.kind === "IMAGE");
  const released = p.releaseDate ?? p.createdAt;
  const colors = [...new Map(active.filter((v) => v.colorHex).map((v) => [v.colorHex!, (v.options as Record<string, string>)?.color ?? ""])).entries()].map(([hex, name]) => ({ hex, name }));
  const flash = cheapest?.price?.flash ?? null;
  return {
    id: p.id,
    slug: p.slug,
    name: pickText(p.name as LocalizedText, locale),
    tagline: pickText(p.tagline as LocalizedText | null, locale),
    brand: p.brand.name,
    brandSlug: p.brand.slug,
    category: { slug: p.category.slug, kind, name: pickText(p.category.name as LocalizedText, locale), theme: categoryTheme(p.category.kind, p.category.theme) },
    condition: p.condition as Condition,
    conditionLabel: pickText(CONDITION_LABELS[p.condition as Condition] ?? CONDITION_LABELS.NEW, locale),
    priceMinor: cheapest?.price?.priceMinor ?? 0,
    compareAtMinor: cheapest?.price?.compareAtMinor ?? null,
    priceVaries: new Set(priced.map((x) => x.price!.priceMinor)).size > 1,
    flash: flash ? { endsAt: flash.endsAt.toISOString(), left: flash.left } : null,
    defaultVariantId: def?.id ?? null,
    colors,
    highlights,
    /** Measured outside size in millimetres (when known): the storefront draws the device to scale. */
    dims: dimsOf(specs),
    rating: p.ratingCount ? { average: Math.round(p.ratingAvg * 10) / 10, count: p.ratingCount } : null,
    stock: stockState(available),
    isNew: now.getTime() - released.getTime() < 90 * 86_400_000,
    image: image ? picture(storage, image.media, locale, pickText(p.name as LocalizedText, locale)) : null,
    model: (p.model3d as Record<string, unknown> | null) ?? (MODEL_OF[kind] ? { family: MODEL_OF[kind] } : null),
    layout: LAYOUT_OF[kind],
    isDemo: p.isDemo,
  };
}

export type ProductCard = ReturnType<typeof productCard>;

/** The Prisma include that loads what productCard needs. */
export const CARD_INCLUDE = {
  brand: { select: { name: true, slug: true } },
  category: { select: { slug: true, kind: true, name: true, theme: true } },
  variants: { select: { id: true, isDefault: true, colorHex: true, options: true, isActive: true, position: true } },
  media: { include: { media: true }, orderBy: { position: "asc" as const }, take: 3 },
  specs: { select: { key: true, value: true, variantId: true } },
} as const;
