import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale } from "@orbyte/shared";
import { Pagination, ProductGrid } from "@/components/catalog/ListingView";
import { SortSelect } from "@/components/catalog/Filters";
import { href } from "@/lib/format";
import { t } from "@/lib/messages";
import { apiGet, getBootstrap } from "@/lib/server-api";
import type { ProductCard } from "@/lib/types";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

interface SearchResult {
  query: string;
  understood: { kind: string; label: string }[];
  correctedTo: string | null;
  relaxed: boolean;
  exactSku: string | null;
  total: number;
  page?: number;
  products: ProductCard[];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return { title: isLocale(locale) ? t(locale, "searchTitle") : undefined, robots: { index: false } };
}

export default async function SearchPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const sp = Object.fromEntries(Object.entries(await searchParams).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const q = (sp.q ?? "").trim();
  const page = Math.max(1, Number(sp.page) || 1);
  const [res, boot] = await Promise.all([apiGet<SearchResult>("/api/v1/search", { locale, query: { ...sp, q, pageSize: 24 }, revalidate: 30 }), getBootstrap(locale)]);
  return (
    <div className="wrap page">
      <header className="page-head">
        <h1 className="page-title">{q ? t(locale, "searchFor", { q }) : t(locale, "searchTitle")}</h1>
        {res.correctedTo ? <p className="page-sub">{t(locale, "searchCorrected", { q: res.correctedTo })}</p> : null}
        {res.understood.length ? (
          <div className="understood">
            <span>{t(locale, "searchUnderstood")}</span>
            <ul>
              {res.understood.map((u, i) => (
                <li key={i} className="tag">
                  {u.label}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </header>
      {res.total ? (
        <>
          <div className="toolbar">
            <p className="toolbar-count" role="status">
              {res.total === 1 ? t(locale, "oneProduct") : t(locale, "resultCount", { n: res.total })}
            </p>
            <SortSelect search />
          </div>
          <ProductGrid products={res.products} locale={locale} />
          <Pagination locale={locale} path="/search" params={sp} page={page} pageSize={24} total={res.total} />
        </>
      ) : (
        <div className="search-empty">
          <p className="empty">{q ? t(locale, "searchEmpty", { q }) : t(locale, "searchHint")}</p>
          <h2 className="sec-title">{t(locale, "categories")}</h2>
          <ul className="subcats">
            {boot.categories.map((c) => (
              <li key={c.slug}>
                <Link href={href(locale, `/c/${c.slug}`)} className="subcat" style={{ "--cat": c.theme.accent } as React.CSSProperties}>
                  <span className="swatch" aria-hidden="true" />
                  <span>{c.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
