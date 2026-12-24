import type { Metadata } from "next";
import { Suspense } from "react";
import { isLocale } from "@orbyte/shared";
import { notFound } from "next/navigation";
import { Builder } from "@/components/catalog/Builder";
import { t } from "@/lib/messages";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return isLocale(locale) ? { title: t(locale, "builderTitle"), description: t(locale, "builderIntro") } : {};
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <div className="wrap page">
      <header className="page-head">
        <h1 className="page-title">{t(locale, "builderTitle")}</h1>
        <p className="page-sub">{t(locale, "builderIntro")}</p>
      </header>
      <Suspense>
        <Builder />
      </Suspense>
    </div>
  );
}
