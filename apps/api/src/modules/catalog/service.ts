import {
  bestIndices,
  CONDITION_LABELS,
  CONDITION_NOTES,
  formatSpec,
  isCategoryKind,
  LAYOUT_OF,
  MODEL_OF,
  pickText,
  resolutionOf,
  SPEC_GROUP_LABELS,
  specDef,
  templateFor,
  valuesDiffer,
  type CategoryKind,
  type Condition,
  type Locale,
  type LocalizedText,
  type SpecGroup,
  type SpecValue,
} from "@orbyte/shared";
import type { Services } from "../../lib/context";
import type { Db } from "../../lib/db";
import { HttpError } from "../../lib/errors";
import { addWorkingDays, findZone } from "../checkout/quote";
import { availability } from "../inventory/service";
import { livePrices } from "./pricing";
import { CARD_INCLUDE, categoryTheme, mergeSpecs, picture, productCard, stockState, type ProductCard } from "./serialize";

/** Product cards for the given ids, in the same order. */
export async function loadCards(svc: Services, ids: string[], locale: Locale): Promise<ProductCard[]> {
  if (ids.length === 0) return [];
  const products = await svc.db.product.findMany({ where: { id: { in: ids } }, include: CARD_INCLUDE });
  const variantIds = products.flatMap((p) => p.variants.filter((v) => v.isActive).map((v) => v.id));
  const [prices, stock] = await Promise.all([livePrices(svc.db, variantIds, svc.now()), availability(svc.db, variantIds)]);
  const byId = new Map(products.map((p) => [p.id, p]));
  return ids.map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => Boolean(p)).map((p) => productCard(p, locale, svc.storage, prices, stock, svc.now()));
}

export interface CategoryNode {
  id: string;
  slug: string;
  kind: string;
  name: string;
  tagline: string;
  theme: ReturnType<typeof categoryTheme>;
  image: ReturnType<typeof picture> | null;
  isFeatured: boolean;
  productCount: number;
  children: CategoryNode[];
}

let treeCache: { at: number; locale: Locale; tree: CategoryNode[] }[] = [];

/** The category tree in a language, with product counts (cached for 30 seconds). */
export async function categoryTree(svc: Services, locale: Locale): Promise<CategoryNode[]> {
  const hit = treeCache.find((c) => c.locale === locale && Date.now() - c.at < 30_000);
  if (hit) return hit.tree;
  const live = { status: "ACTIVE", visibility: "PUBLIC" } as const;
  const [cats, counts, refurbished] = await Promise.all([
    svc.db.category.findMany({ where: { isActive: true }, orderBy: [{ position: "asc" }, { slug: "asc" }], include: { image: true } }),
    svc.db.product.groupBy({ by: ["categoryId"], where: live, _count: { _all: true } }),
    // The refurbished department lists every product sold in a refurbished condition, whatever its category.
    svc.db.product.count({ where: { ...live, condition: { not: "NEW" } } }),
  ]);
  const count = new Map(counts.map((c) => [c.categoryId, c._count._all]));
  const nodes = new Map<string, CategoryNode & { parentId: string | null }>();
  for (const c of cats) {
    nodes.set(c.id, {
      id: c.id,
      slug: c.slug,
      kind: c.kind,
      name: pickText(c.name as LocalizedText, locale),
      tagline: pickText(c.tagline as LocalizedText | null, locale),
      theme: categoryTheme(c.kind, c.theme),
      image: c.image ? picture(svc.storage, c.image, locale) : null,
      isFeatured: c.isFeatured,
      productCount: c.kind === "REFURBISHED" ? refurbished : (count.get(c.id) ?? 0),
      children: [],
      parentId: c.parentId,
    });
  }
  const roots: CategoryNode[] = [];
  for (const n of nodes.values()) {
    const parent = n.parentId ? nodes.get(n.parentId) : undefined;
    if (parent) parent.children.push(n);
    else roots.push(n);
  }
  const total = (n: CategoryNode): number => (n.productCount += n.children.reduce((s, c) => s + total(c), 0)) && n.productCount;
  roots.forEach(total);
  const strip = (n: CategoryNode & { parentId?: string | null }): CategoryNode => {
    const { parentId: _p, ...rest } = n;
    return { ...rest, children: n.children.map(strip) };
  };
  const tree = roots.map(strip);
  treeCache = [...treeCache.filter((c) => c.locale !== locale), { at: Date.now(), locale, tree }];
  return tree;
}

export function clearCatalogCache() {
  treeCache = [];
}

/** A category and every category below it. */
export async function categoryWithDescendants(db: Db, slug: string) {
  const all = await db.category.findMany({ where: { isActive: true }, select: { id: true, slug: true, parentId: true, kind: true, name: true, tagline: true, description: true, theme: true } });
  const cat = all.find((c) => c.slug === slug);
  if (!cat) return null;
  const ids = [cat.id];
  for (let i = 0; i < ids.length; i++) for (const c of all) if (c.parentId === ids[i]) ids.push(c.id);
  const trail: typeof all = [];
  for (let c: (typeof all)[number] | undefined = cat; c; c = all.find((x) => x.id === c!.parentId)) trail.unshift(c);
  return { category: cat, ids, trail, children: all.filter((c) => c.parentId === cat.id) };
}

type Specs = Record<string, SpecValue>;

/** Specifications grouped for a product page, with labels, plain-language help and formatted values. */
export function groupedSpecs(specs: Specs, kind: CategoryKind, locale: Locale) {
  const template = templateFor(kind);
  const order = new Map(template.keys.map((k, i) => [k, i]));
  const groups = new Map<SpecGroup, { key: string; label: string; help: string; value: SpecValue; text: string }[]>();
  const keys = Object.keys(specs).sort((a, b) => (order.get(a) ?? 999) - (order.get(b) ?? 999));
  for (const key of keys) {
    const def = specDef(key);
    if (!def) continue;
    if (key === "display.res_h") continue;
    const value = specs[key]!;
    const text = key === "display.res_w" ? (resolutionOf(specs) ?? formatSpec(key, value, locale)) : formatSpec(key, value, locale);
    const row = { key, label: key === "display.res_w" ? pickText({ en: "Resolution", ar: "الدقة", he: "רזולוציה" }, locale) : pickText(def.label, locale), help: pickText(def.help, locale), value, text };
    const list = groups.get(def.group) ?? [];
    list.push(row);
    groups.set(def.group, list);
  }
  return [...groups.entries()].map(([group, rows]) => ({ group, label: pickText(SPEC_GROUP_LABELS[group], locale), rows }));
}

export async function productDetail(svc: Services, slug: string, locale: Locale) {
  const now = svc.now();
  const p = await svc.db.product.findUnique({
    where: { slug },
    include: {
      brand: true,
      category: true,
      variants: { where: { isActive: true }, orderBy: { position: "asc" } },
      specs: { select: { key: true, value: true, variantId: true } },
      media: { include: { media: true }, orderBy: { position: "asc" } },
      documents: { include: { media: true }, orderBy: { position: "asc" } },
      faqs: { orderBy: { position: "asc" } },
      relations: { orderBy: { position: "asc" } },
    },
  });
  if (!p || p.status !== "ACTIVE" || p.visibility !== "PUBLIC") throw new HttpError(404, "not_found", "Product not found");
  const kind = (isCategoryKind(p.category.kind) ? p.category.kind : "GROUP") as CategoryKind;
  const variantIds = p.variants.map((v) => v.id);
  const branches = await svc.db.branch.findMany({ where: { isActive: true }, orderBy: { position: "asc" }, include: { warehouses: { where: { isActive: true }, select: { id: true } } } });
  const allWarehouses = branches.flatMap((b) => b.warehouses.map((w) => w.id));
  const [prices, online, inStores, history, reviewAgg, reviewDist, reviews, zone, trail] = await Promise.all([
    livePrices(svc.db, variantIds, now),
    availability(svc.db, variantIds),
    availability(svc.db, variantIds, allWarehouses),
    svc.db.priceHistory.findMany({ where: { variantId: { in: variantIds }, createdAt: { gt: new Date(now.getTime() - 365 * 86_400_000) } }, orderBy: { createdAt: "asc" } }),
    svc.db.review.aggregate({ where: { productId: p.id, status: "APPROVED" }, _avg: { rating: true }, _count: { _all: true } }),
    svc.db.review.groupBy({ by: ["rating"], where: { productId: p.id, status: "APPROVED" }, _count: { _all: true } }),
    svc.db.review.findMany({ where: { productId: p.id, status: "APPROVED" }, orderBy: { createdAt: "desc" }, take: 6 }),
    findZone(svc.db, null),
    categoryWithDescendants(svc.db, p.category.slug),
  ]);

  const axes = new Map<string, Set<string>>();
  for (const v of p.variants) for (const [k, val] of Object.entries((v.options ?? {}) as Record<string, string>)) (axes.get(k) ?? axes.set(k, new Set()).get(k)!).add(val);

  const variants = p.variants.map((v) => {
    const price = prices.get(v.id)!;
    const branchStock = branches.map((b) => {
      const qty = b.warehouses.reduce((n, w) => n + (inStores.get(v.id)?.byWarehouse[w.id] ?? 0), 0);
      return { branchId: b.id, state: stockState(qty) };
    });
    return {
      id: v.id,
      sku: v.sku,
      name: pickText(v.name as LocalizedText | null, locale),
      options: (v.options ?? {}) as Record<string, string>,
      colorHex: v.colorHex,
      isDefault: v.isDefault,
      priceMinor: price.priceMinor,
      compareAtMinor: price.compareAtMinor,
      flash: price.flash ? { endsAt: price.flash.endsAt.toISOString(), left: price.flash.left } : null,
      stock: stockState(online.get(v.id)?.available ?? 0),
      available: Math.min(online.get(v.id)?.available ?? 0, 10),
      branches: branchStock,
      specs: Object.fromEntries(p.specs.filter((s) => s.variantId === v.id).map((s) => [s.key, s.value])),
      mediaIds: p.media.filter((m) => m.variantId === v.id).map((m) => m.mediaId),
    };
  });
  const def = variants.find((v) => v.isDefault) ?? variants[0];
  const specs = mergeSpecs(p.specs, def?.id);

  const relatedIds = p.relations.map((r) => r.relatedId);
  // Accessories made for this model (cases, protectors) list it in their "fits" specification.
  const enName = pickText(p.name as LocalizedText, "en");
  const fits = enName
    ? await svc.db.$queryRaw<{ productId: string }[]>`
        SELECT DISTINCT s."productId" FROM "ProductSpec" s JOIN "Product" x ON x."id" = s."productId"
        WHERE s."key" = 'fit.models' AND x."status" = 'ACTIVE' AND x."visibility" = 'PUBLIC'
          AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(s."value") e WHERE lower(e) = lower(${enName}))
        LIMIT 12`
    : [];
  const accessoryIds = [...new Set([...p.relations.filter((r) => r.kind === "ACCESSORY").map((r) => r.relatedId), ...fits.map((f) => f.productId)])];
  const similar = await svc.db.product.findMany({
    where: { categoryId: p.categoryId, status: "ACTIVE", visibility: "PUBLIC", id: { notIn: [p.id, ...relatedIds] } },
    orderBy: [{ isFeatured: "desc" }, { ratingAvg: "desc" }],
    take: 8,
    select: { id: true },
  });
  const [accessories, related] = await Promise.all([
    loadCards(svc, accessoryIds.slice(0, 12), locale),
    loadCards(svc, [...p.relations.filter((r) => r.kind !== "ACCESSORY").map((r) => r.relatedId), ...similar.map((s) => s.id)].slice(0, 10), locale),
  ]);

  const gallery = p.media.filter((m) => m.media.kind === "IMAGE").map((m) => ({ ...picture(svc.storage, m.media, locale, pickText(p.name as LocalizedText, locale)), role: m.role, variantId: m.variantId }));
  const models = p.media.filter((m) => m.media.kind === "MODEL").map((m) => ({ url: svc.storage.publicUrl(m.media.storageKey), variantId: m.variantId }));
  const videos = p.media.filter((m) => m.media.kind === "VIDEO").map((m) => ({ url: svc.storage.publicUrl(m.media.storageKey), poster: null }));
  const condition = p.condition as Condition;
  const historyByVariant: Record<string, { at: string; priceMinor: number }[]> = {};
  for (const h of history) (historyByVariant[h.variantId] ??= []).push({ at: h.createdAt.toISOString(), priceMinor: h.priceMinor });

  const day = new Date(now.toISOString().slice(0, 10));
  void svc.db.productStatDay.upsert({ where: { productId_day: { productId: p.id, day } }, create: { productId: p.id, day, views: 1 }, update: { views: { increment: 1 } } }).catch(() => undefined);

  return {
    id: p.id,
    slug: p.slug,
    name: pickText(p.name as LocalizedText, locale),
    tagline: pickText(p.tagline as LocalizedText | null, locale),
    description: pickText(p.description as LocalizedText | null, locale),
    brand: { name: p.brand.name, slug: p.brand.slug },
    category: { slug: p.category.slug, kind, name: pickText(p.category.name as LocalizedText, locale), theme: categoryTheme(p.category.kind, p.category.theme) },
    breadcrumb: (trail?.trail ?? []).map((c) => ({ slug: c.slug, name: pickText(c.name as LocalizedText, locale) })),
    layout: LAYOUT_OF[kind],
    condition,
    conditionLabel: pickText(CONDITION_LABELS[condition] ?? CONDITION_LABELS.NEW, locale),
    conditionNote: condition !== "NEW" ? pickText(CONDITION_NOTES[condition], locale) : "",
    warranty: { months: p.warrantyMonths, note: pickText(p.warrantyNote as LocalizedText | null, locale) },
    serialTracked: p.serialKind !== "NONE",
    specsVerified: p.specsVerified,
    specSource: p.specSource,
    isDemo: p.isDemo,
    axes: [...axes.entries()].map(([key, values]) => ({ key, values: [...values] })),
    variants,
    defaultVariantId: def?.id ?? null,
    specs: groupedSpecs(specs, kind, locale),
    highlights: templateFor(kind)
      .highlights.filter((k) => specs[k] !== undefined)
      .map((k) => ({ key: k, label: pickText(specDef(k)?.label, locale), value: specs[k], text: formatSpec(k, specs[k], locale) })),
    rawSpecs: specs,
    gallery,
    models,
    model: (p.model3d as Record<string, unknown> | null) ?? (MODEL_OF[kind] ? { family: MODEL_OF[kind] } : null),
    videos,
    videoUrl: p.videoUrl,
    documents: p.documents.map((d) => ({ title: pickText(d.title as LocalizedText, locale), kind: d.kind, language: d.language, url: svc.storage.publicUrl(d.media.storageKey), sizeBytes: d.media.sizeBytes })),
    faqs: p.faqs.map((f) => ({ question: pickText(f.question as LocalizedText, locale), answer: pickText(f.answer as LocalizedText, locale) })),
    rating: {
      average: reviewAgg._count._all ? Math.round((reviewAgg._avg.rating ?? 0) * 10) / 10 : null,
      count: reviewAgg._count._all,
      distribution: [5, 4, 3, 2, 1].map((r) => ({ rating: r, count: reviewDist.find((d) => d.rating === r)?._count._all ?? 0 })),
    },
    reviews: reviews.map((r) => ({ id: r.id, author: r.authorName, rating: r.rating, title: r.title, body: r.body, verified: r.verifiedPurchase, reply: r.reply, at: r.createdAt.toISOString(), isDemo: r.isDemo })),
    priceHistory: historyByVariant,
    delivery: zone ? { etaFrom: addWorkingDays(now, zone.etaDaysMin).toISOString(), etaTo: addWorkingDays(now, zone.etaDaysMax).toISOString(), priceMinor: zone.priceMinor, freeOverMinor: zone.freeOverMinor } : null,
    branches: branches.filter((b) => b.isPickupPoint).map((b) => ({ id: b.id, name: pickText(b.name as LocalizedText, locale), city: b.city })),
    accessories,
    related,
  };
}

/** Side-by-side comparison: only the specifications the store holds, best values and differences marked. */
export async function compareProducts(svc: Services, ids: string[], locale: Locale) {
  const unique = [...new Set(ids)].slice(0, 4);
  const products = await svc.db.product.findMany({ where: { id: { in: unique }, status: "ACTIVE", visibility: "PUBLIC" }, include: { ...CARD_INCLUDE, specs: { select: { key: true, value: true, variantId: true } } } });
  const ordered = unique.map((id) => products.find((p) => p.id === id)).filter((p): p is (typeof products)[number] => Boolean(p));
  const cards = await loadCards(svc, ordered.map((p) => p.id), locale);
  const specsOf = ordered.map((p) => mergeSpecs(p.specs, p.variants.find((v) => v.isDefault)?.id ?? p.variants[0]?.id));
  const kinds = new Set(ordered.map((p) => p.category.kind));
  const firstKind = (isCategoryKind(ordered[0]?.category.kind) ? ordered[0]!.category.kind : "GROUP") as CategoryKind;
  const order = templateFor(firstKind).keys;
  const keys = [...new Set(specsOf.flatMap((s) => Object.keys(s)))].sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  });
  const groups = new Map<SpecGroup, unknown[]>();
  for (const key of keys) {
    const def = specDef(key);
    if (!def || key === "display.res_h") continue;
    const values = specsOf.map((s) => s[key]);
    const row = {
      key,
      label: key === "display.res_w" ? pickText({ en: "Resolution", ar: "الدقة", he: "רזולוציה" }, locale) : pickText(def.label, locale),
      help: pickText(def.help, locale),
      cells: values.map((v, i) => (key === "display.res_w" ? (resolutionOf(specsOf[i]!) ?? "—") : formatSpec(key, v, locale))),
      best: bestIndices(key, values),
      differs: valuesDiffer(values),
      missing: values.map((v) => v === undefined),
    };
    (groups.get(def.group) ?? groups.set(def.group, []).get(def.group)!).push(row);
  }
  return {
    products: cards.map((c, i) => ({ ...c, specsVerified: ordered[i]!.specsVerified, specSource: ordered[i]!.specSource })),
    mixedKinds: kinds.size > 1,
    groups: [...groups.entries()].map(([group, rows]) => ({ group, label: pickText(SPEC_GROUP_LABELS[group], locale), rows })),
    note: pickText(
      {
        en: "Only specifications we hold for these products are compared. We do not invent benchmark scores; a dash means the figure is not known to us.",
        ar: "نقارن فقط المواصفات المتوفرة لدينا لهذه المنتجات. لا نخترع نتائج اختبارات أداء؛ الشرطة تعني أن القيمة غير معروفة لدينا.",
        he: "מושוות רק המפרטים שבידינו עבור מוצרים אלה. איננו ממציאים תוצאות מבחני ביצועים; מקף פירושו שהנתון אינו ידוע לנו.",
      },
      locale,
    ),
  };
}
