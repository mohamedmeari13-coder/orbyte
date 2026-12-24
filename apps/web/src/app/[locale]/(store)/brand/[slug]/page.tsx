import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale } from "@orbyte/shared";
import { Pagination, ProductGrid } from "@/components/catalog/ListingView";
import { SortSelect } from "@/components/catalog/Filters";
import { href } from "@/lib/format";
import { t } from "@/lib/messages";
import { apiFind } from "@/lib/server-api";
import type { ProductCard } from "@/lib/types";

type Props = { params: Promise<{ locale: string; slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
interface BrandPage {
  brand: { slug: string; name: string; description: string | null; website: string | null; isDemo: boolean };
  total: number;
  products: ProductCard[];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const b = await apiFind<BrandPage>(`/api/v1/brands/${encodeURIComponent(slug)}`, { locale, query: { pageSize: 1 } });
  return b ? { title: b.brand.name, description: b.brand.description ?? undefined } : {};
}

export default async function BrandPageView({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const sp = Object.fromEntries(Object.entries(await searchParams).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const page = Math.max(1, Number(sp.page) || 1);
  const b = await apiFind<BrandPage>(`/api/v1/brands/${encodeURIComponent(slug)}`, { locale, query: { ...sp, pageSize: 24 } });
  if (!b) notFound();
  return (
    <div className="wrap page">
      <header className="page-head">
        <ol className="crumbs">
          <li>
            <Link href={href(locale, "/")}>{t(locale, "home")}</Link>
          </li>
          <li>{t(locale, "brands")}</li>
        </ol>
        <h1 className="page-title brand-title">{b.brand.name}</h1>
        {b.brand.description ? <p className="page-sub">{b.brand.description}</p> : null}
      </header>
      <div className="toolbar">
        <p className="toolbar-count" role="status">
          {b.total === 1 ? t(locale, "oneProduct") : t(locale, "resultCount", { n: b.total })}
        </p>
        <SortSelect />
      </div>
      <ProductGrid products={b.products} locale={locale} />
      <Pagination locale={locale} path={`/brand/${slug}`} params={sp} page={page} pageSize={24} total={b.total} />
    </div>
  );
}
