import { pickText, type Locale, type LocalizedText, type SortKey } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { findProductIds } from "./listing";
import { dimsOf, picture } from "./serialize";
import { categoryTree, compareProducts, loadCards, productDetail } from "./service";

/**
 * The home page is a list of sections the owner arranges in the admin (order, visibility, texts and
 * which products they show). Each section's products are worked out here from live data: newest,
 * best sellers (from real sales), a category, chosen products, running deals or refurbished stock.
 */
export const HOME_SECTION_TYPES = [
  "hero",
  "categories",
  "flash_sale",
  "products",
  "spotlight",
  "builder",
  "compare",
  "brands",
  "services",
  "repair",
  "branches",
  "reviews",
  "assistant",
  "banner",
  "newsletter",
  "refurbished",
] as const;
export type HomeSectionType = (typeof HOME_SECTION_TYPES)[number];

type Settings = {
  title?: LocalizedText;
  subtitle?: LocalizedText;
  eyebrow?: LocalizedText;
  body?: LocalizedText;
  ctaLabel?: LocalizedText;
  ctaHref?: string;
  secondaryLabel?: LocalizedText;
  secondaryHref?: string;
  source?: "newest" | "bestselling" | "featured" | "category" | "slugs" | "deals" | "refurbished";
  category?: string;
  slugs?: string[];
  limit?: number;
  layout?: "rail" | "grid" | "showcase" | "bento";
  slug?: string;
  accent?: string;
  prompts?: LocalizedText[];
};

let cache: { at: number; locale: Locale; data: unknown }[] = [];
export function clearHomeCache() {
  cache = [];
}

async function productsFor(svc: Services, s: Settings, locale: Locale) {
  const limit = Math.min(s.limit ?? 8, 16);
  const now = svc.now();
  if (s.source === "slugs" && s.slugs?.length) {
    const rows = await svc.db.product.findMany({ where: { slug: { in: s.slugs }, status: "ACTIVE", visibility: "PUBLIC" }, select: { id: true, slug: true } });
    return loadCards(svc, s.slugs.map((slug) => rows.find((r) => r.slug === slug)?.id).filter((x): x is string => Boolean(x)), locale);
  }
  if (s.source === "deals") {
    const ids = await svc.db.$queryRaw<{ productId: string }[]>`
      SELECT DISTINCT v."productId" FROM "ProductVariant" v JOIN "Product" p ON p."id" = v."productId"
      WHERE p."status" = 'ACTIVE' AND p."visibility" = 'PUBLIC' AND v."isActive" AND (
        (v."compareAtMinor" IS NOT NULL AND v."compareAtMinor" > v."priceMinor")
        OR EXISTS (SELECT 1 FROM "FlashSaleItem" fi JOIN "FlashSale" f ON f."id" = fi."flashSaleId" WHERE fi."variantId" = v."id" AND f."isActive" AND f."startsAt" <= ${now} AND f."endsAt" > ${now}))
      LIMIT ${limit}`;
    return loadCards(svc, ids.map((r) => r.productId), locale);
  }
  let categoryIds: string[] | undefined;
  if (s.source === "category" && s.category) {
    const all = await svc.db.category.findMany({ select: { id: true, slug: true, parentId: true } });
    const root = all.find((c) => c.slug === s.category);
    if (root) {
      categoryIds = [root.id];
      for (let i = 0; i < categoryIds.length; i++) for (const c of all) if (c.parentId === categoryIds[i]) categoryIds.push(c.id);
    }
  }
  const sort: SortKey | "bestselling" | "featured" = s.source === "newest" ? "newest" : s.source === "bestselling" ? "bestselling" : "featured";
  const found = await findProductIds(svc.db, { categoryIds, refurbished: s.source === "refurbished" ? true : undefined, sort, pageSize: limit, inStock: s.source === "refurbished" ? true : undefined, now });
  return loadCards(svc, found.ids, locale);
}

/**
 * The device a hero slide puts on the stage: the product it links to, or the leading product of the
 * category it links to. The storefront draws it to scale with its measured figures.
 */
async function stageFor(svc: Services, href: string | null, locale: Locale) {
  const m = href?.match(/^\/(product|c)\/([a-z0-9-]+)/);
  if (!m) return null;
  let slug = m[2]!;
  if (m[1] === "c") {
    const first = await svc.db.product.findFirst({ where: { status: "ACTIVE", visibility: "PUBLIC", category: { slug } }, orderBy: [{ isFeatured: "desc" }, { createdAt: "desc" }], select: { slug: true } });
    if (!first) return null;
    slug = first.slug;
  }
  const p = await productDetail(svc, slug, locale).catch(() => null);
  if (!p) return null;
  const def = p.variants.find((v) => v.id === p.defaultVariantId) ?? p.variants[0];
  return { slug: p.slug, name: p.name, brand: p.brand, category: p.category, model: p.model, highlights: p.highlights.slice(0, 4), dims: dimsOf(p.rawSpecs), colorHex: def?.colorHex ?? null, priceMinor: def?.priceMinor ?? 0, gallery: p.gallery.slice(0, 1), isDemo: p.isDemo };
}

export async function resolveHome(svc: Services, locale: Locale) {
  const hit = cache.find((c) => c.locale === locale && Date.now() - c.at < 30_000);
  if (hit) return hit.data;
  const now = svc.now();
  const sections = await svc.db.homeSection.findMany({ where: { isVisible: true }, orderBy: { position: "asc" } });
  const t = (x: LocalizedText | undefined) => pickText(x, locale);
  const out: unknown[] = [];
  for (const sec of sections) {
    const s = (sec.settings ?? {}) as Settings;
    const base = { key: sec.key, type: sec.type, title: t(s.title), subtitle: t(s.subtitle), eyebrow: t(s.eyebrow), body: t(s.body), ctaLabel: t(s.ctaLabel), ctaHref: s.ctaHref ?? null, secondaryLabel: t(s.secondaryLabel), secondaryHref: s.secondaryHref ?? null, layout: s.layout ?? "rail", accent: s.accent ?? null };
    try {
      switch (sec.type as HomeSectionType) {
        case "hero": {
          const banners = await svc.db.banner.findMany({ where: { placement: "HERO", isActive: true, OR: [{ startsAt: null }, { startsAt: { lte: now } }], AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] }, orderBy: { position: "asc" }, include: { media: true } });
          const spotlight = s.slug ? await productDetail(svc, s.slug, locale).catch(() => null) : null;
          out.push({
            ...base,
            slides: await Promise.all(
              banners.map(async (b) => ({ title: t(b.title as LocalizedText), subtitle: t(b.subtitle as LocalizedText | undefined), ctaLabel: t(b.ctaLabel as LocalizedText | undefined), href: b.href, image: b.media ? picture(svc.storage, b.media, locale) : null, extra: b.extra, product: await stageFor(svc, b.href, locale) })),
            ),
            spotlight: spotlight ? { slug: spotlight.slug, name: spotlight.name, tagline: spotlight.tagline, brand: spotlight.brand, category: spotlight.category, model: spotlight.model, highlights: spotlight.highlights, dims: dimsOf(spotlight.rawSpecs), variants: spotlight.variants.map((v) => ({ id: v.id, colorHex: v.colorHex, options: v.options, priceMinor: v.priceMinor })), gallery: spotlight.gallery.slice(0, 1), isDemo: spotlight.isDemo } : null,
          });
          break;
        }
        case "categories": {
          const tree = await categoryTree(svc, locale);
          const flat = tree.flatMap((n) => [n, ...n.children]);
          const chosen = s.slugs?.length ? s.slugs.map((slug) => flat.find((c) => c.slug === slug)).filter(Boolean) : tree.filter((c) => c.isFeatured).concat(tree.filter((c) => !c.isFeatured)).slice(0, 10);
          out.push({ ...base, categories: chosen.map((c) => ({ ...c!, children: undefined })) });
          break;
        }
        case "flash_sale": {
          const sale = await svc.db.flashSale.findFirst({ where: { isActive: true, startsAt: { lte: now }, endsAt: { gt: now } }, orderBy: { endsAt: "asc" }, include: { items: { include: { variant: { select: { productId: true } } } } } });
          if (!sale) break;
          const cards = await loadCards(svc, [...new Set(sale.items.map((i) => i.variant.productId))], locale);
          out.push({ ...base, title: base.title || t(sale.name as LocalizedText), endsAt: sale.endsAt.toISOString(), products: cards });
          break;
        }
        case "products":
        case "refurbished": {
          const products = await productsFor(svc, sec.type === "refurbished" ? { ...s, source: "refurbished" } : s, locale);
          if (products.length) out.push({ ...base, category: s.category ?? null, products });
          break;
        }
        case "spotlight": {
          const p = s.slug ? await productDetail(svc, s.slug, locale).catch(() => null) : null;
          if (p) out.push({ ...base, product: { slug: p.slug, name: p.name, tagline: p.tagline, brand: p.brand, category: p.category, model: p.model, highlights: p.highlights, dims: dimsOf(p.rawSpecs), gallery: p.gallery.slice(0, 3), variants: p.variants.map((v) => ({ id: v.id, colorHex: v.colorHex, options: v.options, priceMinor: v.priceMinor, compareAtMinor: v.compareAtMinor })), specsVerified: p.specsVerified, isDemo: p.isDemo } });
          break;
        }
        case "compare": {
          const rows = s.slugs?.length ? await svc.db.product.findMany({ where: { slug: { in: s.slugs } }, select: { id: true, slug: true } }) : [];
          const ids = (s.slugs ?? []).map((slug) => rows.find((r) => r.slug === slug)?.id).filter((x): x is string => Boolean(x));
          if (ids.length >= 2) {
            const c = await compareProducts(svc, ids, locale);
            out.push({ ...base, products: c.products, rows: c.groups.flatMap((g) => g.rows).filter((r) => (r as { differs: boolean }).differs).slice(0, 6) });
          }
          break;
        }
        case "brands": {
          const brands = await svc.db.brand.findMany({ orderBy: [{ isFeatured: "desc" }, { position: "asc" }], take: 16, include: { logo: true } });
          out.push({ ...base, brands: brands.map((b) => ({ slug: b.slug, name: b.name, isDemo: b.isDemo, logo: b.logo ? picture(svc.storage, b.logo, locale, b.name) : null })) });
          break;
        }
        case "reviews": {
          const reviews = await svc.db.review.findMany({ where: { status: "APPROVED", rating: { gte: 4 } }, orderBy: { createdAt: "desc" }, take: 6, include: { product: { select: { slug: true, name: true } } } });
          if (reviews.length) out.push({ ...base, reviews: reviews.map((r) => ({ author: r.authorName, rating: r.rating, title: r.title, body: r.body, verified: r.verifiedPurchase, isDemo: r.isDemo, product: { slug: r.product.slug, name: t(r.product.name as LocalizedText) } })) });
          break;
        }
        case "branches": {
          const branches = await svc.db.branch.findMany({ where: { isActive: true }, orderBy: { position: "asc" } });
          out.push({ ...base, branches: branches.map((b) => ({ id: b.id, name: t(b.name as LocalizedText), city: b.city, address: b.address, phone: b.phone, hours: b.hours, hasRepairDesk: b.hasRepairDesk, isPickupPoint: b.isPickupPoint, isDemo: b.isDemo })) });
          break;
        }
        case "banner": {
          const banner = await svc.db.banner.findFirst({ where: { placement: s.slug ?? "HOME_STRIP", isActive: true, OR: [{ startsAt: null }, { startsAt: { lte: now } }], AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] }, orderBy: { position: "asc" }, include: { media: true } });
          if (banner) out.push({ ...base, banner: { title: t(banner.title as LocalizedText), subtitle: t(banner.subtitle as LocalizedText | undefined), ctaLabel: t(banner.ctaLabel as LocalizedText | undefined), href: banner.href, image: banner.media ? picture(svc.storage, banner.media, locale) : null, extra: banner.extra } });
          break;
        }
        case "assistant":
          out.push({ ...base, prompts: (s.prompts ?? []).map((p) => t(p)) });
          break;
        default:
          out.push(base);
      }
    } catch (err) {
      svc.logger.warn({ err, section: sec.key }, "home section failed");
    }
  }
  const data = { sections: out };
  cache = [...cache.filter((c) => c.locale !== locale), { at: Date.now(), locale, data }];
  return data;
}
