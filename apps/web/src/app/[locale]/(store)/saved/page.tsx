import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale } from "@orbyte/shared";
import { SavedList } from "@/components/account/Account";
import { t } from "@/lib/messages";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: isLocale(locale) ? t(locale, "savedTitle") : undefined, robots: { index: false } };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <div className="wrap page">
      <header className="page-head">
        <h1 className="page-title">{t(locale, "savedTitle")}</h1>
      </header>
      <SavedList />
    </div>
  );
}
