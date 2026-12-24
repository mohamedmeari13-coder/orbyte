import type { MetadataRoute } from "next";

const API = process.env.API_INTERNAL_URL ?? "http://localhost:4070";
const SITE = (process.env.PUBLIC_WEB_URL ?? "http://localhost:3070").replace(/\/$/, "");

export const revalidate = 600;

/** While the store still shows demonstration data, nothing is indexed. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const boot = await fetch(`${API}/api/v1/bootstrap`, { headers: { accept: "application/json", "x-locale": "en" }, next: { revalidate } })
    .then((r) => (r.ok ? (r.json() as Promise<{ store: { demoBanner: boolean } }>) : null))
    .catch(() => null);
  if (!boot || boot.store.demoBanner) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/media/private/", "/*/account", "/*/cart", "/*/checkout", "/*/order/", "/*/sandbox-pay/", "/*/track", "/*/saved", "/*/search"],
    },
    sitemap: `${SITE}/sitemap.xml`,
  };
}
