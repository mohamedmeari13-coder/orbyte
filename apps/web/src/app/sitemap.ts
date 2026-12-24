import type { MetadataRoute } from "next";

const API = process.env.API_INTERNAL_URL ?? "http://localhost:4070";
const SITE = (process.env.PUBLIC_WEB_URL ?? "http://localhost:3070").replace(/\/$/, "");
const LOCALES = ["ar", "he", "en"] as const;

interface Feed {
  products: { slug: string; updatedAt: string }[];
  categories: { slug: string; updatedAt: string }[];
  brands: string[];
  pages: { slug: string; updatedAt: string }[];
}

export const revalidate = 3600;

/** Every public page in all three languages, each listing its other-language versions. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const res = await fetch(`${API}/api/v1/sitemap`, { headers: { accept: "application/json" }, next: { revalidate } });
  if (!res.ok) return [];
  const feed = (await res.json()) as Feed;
  const entry = (path: string, lastModified?: string, priority = 0.6): MetadataRoute.Sitemap =>
    LOCALES.map((l) => ({
      url: `${SITE}/${l}${path}`,
      lastModified,
      priority,
      alternates: { languages: Object.fromEntries(LOCALES.map((x) => [x, `${SITE}/${x}${path}`])) },
    }));
  return [
    ...entry("", undefined, 1),
    ...["/builder", "/compare", "/stores", "/repairs", "/contact"].flatMap((p) => entry(p, undefined, 0.5)),
    ...feed.categories.flatMap((c) => entry(`/c/${c.slug}`, c.updatedAt, 0.8)),
    ...feed.products.flatMap((p) => entry(`/product/${p.slug}`, p.updatedAt, 0.7)),
    ...feed.brands.flatMap((b) => entry(`/brand/${b}`, undefined, 0.5)),
    ...feed.pages.flatMap((p) => entry(`/p/${p.slug}`, p.updatedAt, 0.3)),
  ];
}
