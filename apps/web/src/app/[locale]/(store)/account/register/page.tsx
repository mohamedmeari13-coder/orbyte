import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { isLocale } from "@orbyte/shared";
import { RegisterForm } from "@/components/account/Account";
import { t } from "@/lib/messages";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: isLocale(locale) ? t(locale, "registerTitle") : undefined, robots: { index: false } };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <div className="wrap page auth-page">
      <header className="page-head">
        <h1 className="page-title">{t(locale, "registerTitle")}</h1>
        <p className="page-sub">{t(locale, "registerWhy")}</p>
      </header>
      <Suspense>
        <RegisterForm />
      </Suspense>
    </div>
  );
}
