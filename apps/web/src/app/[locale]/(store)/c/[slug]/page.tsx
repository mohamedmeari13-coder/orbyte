import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale } from "@orbyte/shared";
import { CategoryView } from "@/components/catalog/ListingView";
import { apiFind } from "@/lib/server-api";
import type { Listing } from "@/lib/types";

type Props = { params: Promise<{ locale: string; slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const pick = (sp: Record<string, string | string[] | undefined>) => Object.fromEntries(Object.entries(sp).filter(([, v]) => typeof v === "string")) as Record<string, string>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const l = await apiFind<Listing>(`/api/v1/categories/${encodeURIComponent(slug)}`, { locale, query: { pageSize: 1 } });
  if (!l?.category) return {};
  return { title: l.category.name, description: l.category.tagline || undefined, alternates: { canonical: `/${locale}/c/${slug}`, languages: { ar: `/ar/c/${slug}`, he: `/he/c/${slug}`, en: `/en/c/${slug}` } } };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const sp = pick(await searchParams);
  const listing = await apiFind<Listing>(`/api/v1/categories/${encodeURIComponent(slug)}`, { locale, query: sp });
  if (!listing?.category) notFound();
  return <CategoryView locale={locale} listing={listing} slug={slug} params={sp} />;
}
