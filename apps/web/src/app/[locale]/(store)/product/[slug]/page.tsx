import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { isLocale, type Locale } from "@orbyte/shared";
import { CompatPanel, Faqs, KeyFigures, PriceHistory, Rail, ReviewList, ScreenFigure, SizeFigure, SpecTable } from "@/components/product/ProductSections";
import { ProductHero } from "@/components/product/ProductHero";
import { ReviewForm } from "@/components/product/ReviewForm";
import { href } from "@/lib/format";
import { t } from "@/lib/messages";
import { apiFind, getBootstrap } from "@/lib/server-api";
import type { Dims, ProductDetail } from "@/lib/types";

type Props = { params: Promise<{ locale: string; slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const SLOT_OF: Record<string, string> = { CPU: "cpu", MOTHERBOARD: "motherboard", GPU: "gpu", RAM: "ram", STORAGE: "storage", PSU: "psu", COOLER: "cooler", PC_CASE: "case" };

const load = (slug: string, locale: Locale) => apiFind<ProductDetail>(`/api/v1/products/${encodeURIComponent(slug)}`, { locale, revalidate: 20 });

function dimsOf(specs: Record<string, unknown>): Dims {
  const h = Number(specs["build.height_mm"]);
  const w = Number(specs["build.width_mm"]);
  const d = Number(specs["build.depth_mm"]);
  return h > 0 && w > 0 ? { h, w, d: d > 0 ? d : null } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const p = await load(slug, locale);
  if (!p) return {};
  const img = p.gallery[0];
  return {
    title: p.name,
    description: p.tagline || undefined,
    alternates: { canonical: `/${locale}/product/${slug}`, languages: { ar: `/ar/product/${slug}`, he: `/he/product/${slug}`, en: `/en/product/${slug}` } },
    openGraph: img ? { images: [{ url: img.url, alt: img.alt || p.name }] } : undefined,
  };
}

export default async function ProductPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const [p, boot, sp] = await Promise.all([load(slug, locale), getBootstrap(locale), searchParams]);
  if (!p) notFound();
  // A shared link can name the variant (?v=SKU).
  const sku = typeof sp.v === "string" ? sp.v : null;
  const chosen = sku ? p.variants.find((v) => v.sku === sku) : null;
  const product = chosen ? { ...p, defaultVariantId: chosen.id } : p;
  const dims = dimsOf(p.rawSpecs);
  const def = product.variants.find((v) => v.id === product.defaultVariantId) ?? product.variants[0]!;
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    description: p.tagline || undefined,
    sku: def.sku,
    brand: { "@type": "Brand", name: p.brand.name },
    image: p.gallery.map((g) => g.url),
    offers: p.variants.map((v) => ({
      "@type": "Offer",
      sku: v.sku,
      priceCurrency: "ILS",
      price: ((v.flash?.priceMinor ?? v.priceMinor) / 100).toFixed(2),
      availability: v.stock === "out" ? "https://schema.org/OutOfStock" : "https://schema.org/InStock",
      itemCondition: p.condition === "NEW" ? "https://schema.org/NewCondition" : "https://schema.org/RefurbishedCondition",
    })),
    aggregateRating: p.rating?.count && !p.isDemo ? { "@type": "AggregateRating", ratingValue: p.rating.average, reviewCount: p.rating.count } : undefined,
  };

  return (
    <article className="pdp" style={{ "--cat": p.category.theme.accent } as React.CSSProperties} data-layout={p.layout}>
      {!p.isDemo ? <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} /> : null}
      <div className="wrap">
        <ol className="crumbs pdp-crumbs">
          <li>
            <Link href={href(locale, "/")}>{t(locale, "home")}</Link>
          </li>
          {p.breadcrumb.map((b) => (
            <li key={b.slug}>
              <Link href={href(locale, `/c/${b.slug}`)}>{b.name}</Link>
            </li>
          ))}
        </ol>
        <ProductHero p={product} dims={dims} storeName={boot.store.name} returnDays={boot.checkout.returnDays} />

        <KeyFigures p={p} locale={locale} />
        {p.layout === "handheld" && dims ? <SizeFigure dims={dims} color={def.colorHex} locale={locale} /> : null}
        {p.layout === "display" ? <ScreenFigure p={p} locale={locale} /> : null}
        {p.layout === "component" || p.layout === "accessory" ? <CompatPanel p={p} locale={locale} slot={SLOT_OF[p.category.kind] ?? null} /> : null}

        {p.description ? (
          <section className="pdp-sec pdp-about" aria-labelledby="about-title">
            <h2 id="about-title" className="sec-title">
              {t(locale, "description")}
            </h2>
            <div className="prose">
              {p.description.split(/\n{2,}/).map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
          </section>
        ) : null}

        <SpecTable p={p} locale={locale} />
        <Rail id="goes-with" title={t(locale, "goesWith")} products={p.accessories} locale={locale} />
        <PriceHistory points={p.priceHistory[def.id] ?? []} locale={locale} />
        <Faqs faqs={p.faqs} locale={locale} />
        {p.documents.length ? (
          <section className="pdp-sec" aria-labelledby="docs-title">
            <h2 id="docs-title" className="sec-title">
              {t(locale, "documents")}
            </h2>
            <ul className="doc-list">
              {p.documents.map((d) => (
                <li key={d.url}>
                  <a href={d.url} rel="noopener">
                    {d.title}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <section className="pdp-sec" id="reviews" aria-labelledby="reviews-title">
          <div className="sec-head">
            <h2 id="reviews-title" className="sec-title">
              {t(locale, "reviews")}
            </h2>
            <ReviewForm slug={p.slug} />
          </div>
          <ReviewList p={p} locale={locale} storeName={boot.store.name} />
        </section>
        <Rail id="similar" title={t(locale, "similar")} products={p.related} locale={locale} />
      </div>
    </article>
  );
}
