import type { Metadata } from "next";
import { isLocale } from "@orbyte/shared";
import { notFound } from "next/navigation";
import { TrackForm } from "@/components/flow/FlowPages";
import { t } from "@/lib/messages";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: isLocale(locale) ? t(locale, "trackTitle") : undefined };
}

export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const sp = await searchParams;
  return (
    <div className="wrap page narrow">
      <header className="page-head">
        <h1 className="page-title">{t(locale, "trackTitle")}</h1>
        <p className="page-sub">{t(locale, "trackIntro")}</p>
      </header>
      <TrackForm initial={typeof sp.order === "string" ? sp.order.slice(0, 20) : ""} />
    </div>
  );
}
