import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { isLocale, type Locale } from "@orbyte/shared";
import { href } from "@/lib/format";
import { t } from "@/lib/messages";
import { getBootstrap } from "@/lib/server-api";

export const metadata: Metadata = { title: "404", robots: { index: false } };

export default async function NotFound() {
  const first = ((await headers()).get("x-pathname") ?? "").split("/")[1] ?? "";
  const locale: Locale = isLocale(first) ? first : "ar";
  const boot = await getBootstrap(locale);
  // The store's own menu: its top links, then the first few categories.
  const places = [...(boot.nav.main.find((n) => n.children?.length)?.children?.slice(0, 4) ?? []), ...boot.nav.main.filter((n) => !n.children?.length)];
  return (
    <div className="wrap page lost">
      <div className="lost-plate stage-bench" aria-hidden="true">
        <svg viewBox="0 0 240 140" className="lost-drawing">
          <rect x="70" y="20" width="100" height="100" rx="10" fill="none" stroke="var(--ink-2)" strokeWidth="1.5" strokeDasharray="6 6" />
          <path d="M70 132h100M70 127v10M170 127v10" stroke="var(--ink)" strokeWidth="1.2" fill="none" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="lost-reading">0 mm</span>
      </div>
      <div className="lost-text">
        <h1 className="page-title">{t(locale, "notFoundTitle")}</h1>
        <p className="page-sub">{t(locale, "notFound")}</p>
        <form action={href(locale, "/search")} className="lost-search" role="search">
          <label className="sr-only" htmlFor="lost-q">
            {t(locale, "searchTitle")}
          </label>
          <input id="lost-q" name="q" type="search" className="input" placeholder={t(locale, "searchPlaceholder")} maxLength={120} />
          <button type="submit" className="btn btn-primary">
            {t(locale, "searchTitle")}
          </button>
        </form>
        <nav aria-labelledby="lost-places">
          <h2 id="lost-places" className="side-title">
            {t(locale, "popularPlaces")}
          </h2>
          <ul className="lost-links">
            <li>
              <Link href={href(locale, "/")}>{t(locale, "home")}</Link>
            </li>
            {places.map((n) => (
              <li key={n.href + n.label}>
                <Link href={href(locale, n.href)}>{n.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}
