import type { Metadata } from "next";
import { Suspense } from "react";
import { isLocale } from "@orbyte/shared";
import { notFound } from "next/navigation";
import { Repairs } from "@/components/flow/Repairs";
import { t } from "@/lib/messages";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return isLocale(locale) ? { title: t(locale, "repairsTitle"), description: t(locale, "repairsIntro"), referrer: "no-referrer" } : {};
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <div className="wrap page">
      <header className="page-head">
        <h1 className="page-title">{t(locale, "repairsTitle")}</h1>
      </header>
      <Suspense>
        <Repairs />
      </Suspense>
    </div>
  );
}
