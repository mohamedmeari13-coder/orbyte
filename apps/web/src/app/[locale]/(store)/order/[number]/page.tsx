import type { Metadata } from "next";
import { isLocale } from "@orbyte/shared";
import { t } from "@/lib/messages";
import { notFound } from "next/navigation";
import { OrderPage } from "@/components/flow/FlowPages";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: isLocale(locale) ? t(locale, "trackTitle") : undefined, robots: { index: false }, referrer: "no-referrer" };
}

export default async function Page({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { number } = await params;
  if (!/^OB-\d{6,9}$/.test(number)) notFound();
  const sp = await searchParams;
  return (
    <div className="wrap page">
      <OrderPage number={number} token={typeof sp.token === "string" ? sp.token.slice(0, 80) : null} />
    </div>
  );
}
