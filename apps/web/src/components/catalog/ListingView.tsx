import Link from "next/link";
import type { Locale } from "@orbyte/shared";
import { href, inkOn } from "@/lib/format";
import { t } from "@/lib/messages";
import type { CategoryNode, Listing, ProductCard as Card } from "@/lib/types";
import { DeviceDrawing, familyFor } from "../drawing/DeviceDrawing";
import { ProductCard } from "../product/ProductCard";
import { Filters, SortSelect } from "./Filters";

/** Page links that keep the current filters. */
export function Pagination({ locale, path, params, page, pageSize, total }: { locale: Locale; path: string; params: Record<string, string | string[] | undefined>; page: number; pageSize: number; total: number }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const link = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (typeof v === "string" && k !== "page") q.set(k, v);
    if (p > 1) q.set("page", String(p));
    const qs = q.toString();
    return `${href(locale, path)}${qs ? `?${qs}` : ""}`;
  };
  return (
    <nav className="pager" aria-label={t(locale, "pageOf", { page, pages })}>
      {page > 1 ? (
        <Link className="btn btn-ghost" href={link(page - 1)} rel="prev">
          {t(locale, "prev")}
        </Link>
      ) : (
        <span />
      )}
      <span className="pager-of">{t(locale, "pageOf", { page, pages })}</span>
      {page < pages ? (
        <Link className="btn btn-ghost" href={link(page + 1)} rel="next">
          {t(locale, "next")}
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

export function ProductGrid({ products, locale }: { products: Card[]; locale: Locale }) {
  return (
    <ul className="results">
      {products.map((p) => (
        <li key={p.id}>
          <ProductCard p={p} locale={locale} />
        </li>
      ))}
    </ul>
  );
}

/** A category page: its colour band and drawing, sub-categories, filters, sorting and results. */
export function CategoryView({ locale, listing, slug, params }: { locale: Locale; listing: Listing; slug: string; params: Record<string, string | string[] | undefined> }) {
  const c = listing.category!;
  const kind = c.kind === "GROUP" ? (listing.products[0]?.category.kind ?? "SOFTWARE") : c.kind;
  return (
    <div className="listing" style={{ "--cat": c.theme.accent, "--patch-ink": inkOn(c.theme.accent) } as React.CSSProperties}>
      <header className="cat-band">
        <div className="wrap cat-band-grid">
          <div className="cat-band-copy">
            <ol className="crumbs">
              <li>
                <Link href={href(locale, "/")}>{t(locale, "home")}</Link>
              </li>
              {(listing.breadcrumb ?? []).slice(0, -1).map((b) => (
                <li key={b.slug}>
                  <Link href={href(locale, `/c/${b.slug}`)}>{b.name}</Link>
                </li>
              ))}
            </ol>
            <h1 className="page-title">{c.name}</h1>
            {c.tagline ? <p className="cat-tagline">{c.tagline}</p> : null}
          </div>
          <div className="cat-band-drawing" aria-hidden="true">
            <DeviceDrawing family={familyFor(kind)} line />
          </div>
        </div>
      </header>
      <div className="wrap">
        {listing.children?.length ? <SubCategories locale={locale} items={listing.children} /> : null}
        <div className="listing-grid">
          <Filters filters={listing.filters} total={listing.total} />
          <section className="listing-main" aria-label={c.name}>
            <div className="toolbar">
              <p className="toolbar-count" role="status">
                {listing.total === 1 ? t(locale, "oneProduct") : t(locale, "resultCount", { n: listing.total })}
              </p>
              <SortSelect />
            </div>
            {listing.products.length ? <ProductGrid products={listing.products} locale={locale} /> : <p className="empty">{t(locale, "noResults")}</p>}
            <Pagination locale={locale} path={`/c/${slug}`} params={params} page={listing.page} pageSize={listing.pageSize} total={listing.total} />
          </section>
        </div>
        {c.description ? <div className="cat-about">{c.description.split(/\n{2,}/).map((para, i) => <p key={i}>{para}</p>)}</div> : null}
      </div>
    </div>
  );
}

function SubCategories({ locale, items }: { locale: Locale; items: CategoryNode[] }) {
  return (
    <ul className="subcats">
      {items.map((s) => (
        <li key={s.slug}>
          <Link href={href(locale, `/c/${s.slug}`)} className="subcat" style={{ "--cat": s.theme.accent } as React.CSSProperties}>
            <span className="swatch" aria-hidden="true" />
            <span>{s.name}</span>
            <span className="facet-count">{s.productCount}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
