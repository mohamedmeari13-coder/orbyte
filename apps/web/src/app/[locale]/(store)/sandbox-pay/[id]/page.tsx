import type { Metadata } from "next";
import { isLocale } from "@orbyte/shared";
import { t } from "@/lib/messages";
import { SandboxPay } from "@/components/flow/FlowPages";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: isLocale(locale) ? t(locale, "sandboxTitle") : undefined, robots: { index: false } };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="wrap page">
      <SandboxPay id={id} />
    </div>
  );
}
