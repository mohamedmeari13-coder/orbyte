import type { Metadata } from "next";
import { isLocale } from "@orbyte/shared";
import { t } from "@/lib/messages";
import { CompletePage } from "@/components/flow/FlowPages";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: isLocale(locale) ? t(locale, "orderSummary") : undefined, robots: { index: false } };
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const order = typeof sp.order === "string" && /^OB-\d{6,9}$/.test(sp.order) ? sp.order : null;
  return (
    <div className="wrap page">
      <CompletePage number={order} failed={sp.failed === "1"} />
    </div>
  );
}
