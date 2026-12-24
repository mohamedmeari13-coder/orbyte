import type { Metadata } from "next";
import { Suspense } from "react";
import { isLocale } from "@orbyte/shared";
import { notFound } from "next/navigation";
import { CompareView } from "@/components/catalog/CompareView";
import { t } from "@/lib/messages";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: isLocale(locale) ? t(locale, "compareTitle") : undefined, robots: { index: false } };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <div className="wrap page">
      <header className="page-head">
        <h1 className="page-title">{t(locale, "compareTitle")}</h1>
      </header>
      <Suspense>
        <CompareView />
      </Suspense>
    </div>
  );
}
