import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale } from "@orbyte/shared";
import { Prose } from "@/components/content/Prose";
import { href } from "@/lib/format";
import { t } from "@/lib/messages";
import { apiFind, getBootstrap } from "@/lib/server-api";

type Props = { params: Promise<{ locale: string; slug: string }> };
interface ContentPage {
  slug: string;
  title: string;
  body: string;
  updatedAt?: string;
}

const load = (locale: "ar" | "he" | "en", slug: string) => (/^[a-z0-9-]{1,60}$/.test(slug) ? apiFind<ContentPage>(`/api/v1/pages/${slug}`, { locale }) : Promise.resolve(null));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const page = await load(locale, slug);
  return page
    ? {
        title: page.title,
        description: page.body.replace(/^## .*$/gm, "").replace(/\s+/g, " ").trim().slice(0, 160),
        alternates: { canonical: `/${locale}/p/${slug}`, languages: { ar: `/ar/p/${slug}`, he: `/he/p/${slug}`, en: `/en/p/${slug}` } },
      }
    : {};
}

export default async function InfoPage({ params }: Props) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const [page, boot] = await Promise.all([load(locale, slug), getBootstrap(locale)]);
  if (!page) notFound();
  const others = [...boot.nav.footer, ...boot.nav.legal].filter((n) => n.href.startsWith("/p/"));
  return (
    <div className="wrap page info-page">
      <header className="page-head">
        <ol className="crumbs">
          <li>
            <Link href={href(locale, "/")}>{t(locale, "home")}</Link>
          </li>
        </ol>
        <h1 className="page-title">{page.title}</h1>
      </header>
      <div className="info-grid">
        <article>
          <Prose text={page.body} />
        </article>
        <nav className="info-nav" aria-label={t(locale, "moreInfo")}>
          <ul>
            {others.map((n) => (
              <li key={n.href}>
                <Link href={href(locale, n.href)} aria-current={n.href === `/p/${slug}` ? "page" : undefined}>
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}
