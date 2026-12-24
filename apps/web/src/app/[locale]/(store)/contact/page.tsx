import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale } from "@orbyte/shared";
import { ContactForm } from "@/components/flow/ContactForm";
import { PhoneIcon } from "@/components/Icons";
import { href } from "@/lib/format";
import { t } from "@/lib/messages";
import { getBootstrap } from "@/lib/server-api";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return isLocale(locale) ? { title: t(locale, "contactTitle"), description: t(locale, "contactIntro") } : {};
}

export default async function ContactPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const [boot, sp] = await Promise.all([getBootstrap(locale), searchParams]);
  const order = typeof sp.order === "string" && /^OB-\d{6,9}$/.test(sp.order) ? sp.order : "";
  return (
    <div className="wrap page">
      <header className="page-head">
        <h1 className="page-title">{t(locale, "contactTitle")}</h1>
        <p className="page-sub">{t(locale, "contactIntro")}</p>
      </header>
      <div className="flow-grid">
        <ContactForm initialOrder={order} />
        <aside className="panel flow-side" aria-labelledby="contact-branches">
          <h2 id="contact-branches" className="side-title">
            {t(locale, "contactOther")}
          </h2>
          <ul className="contact-branches">
            {boot.branches.map((b) => (
              <li key={b.id}>
                <Link href={href(locale, `/stores#${b.code.toLowerCase()}`)}>{b.name}</Link>
                {b.phone ? (
                  <a className="branch-phone" href={`tel:${b.phone.replace(/[^\d+]/g, "")}`}>
                    <PhoneIcon size={16} /> <span dir="ltr">{b.phone}</span>
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}
