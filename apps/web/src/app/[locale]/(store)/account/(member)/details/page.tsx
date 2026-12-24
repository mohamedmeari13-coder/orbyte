import type { Metadata } from "next";
import { isLocale } from "@orbyte/shared";
import { DetailsForm } from "@/components/account/Account";
import { t } from "@/lib/messages";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: isLocale(locale) ? t(locale, "myDetails") : undefined, robots: { index: false } };
}

export default function Page() {
  return <DetailsForm />;
}
