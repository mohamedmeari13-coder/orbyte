import { isLocale } from "@orbyte/shared";
import { notFound } from "next/navigation";
import { HeroStage } from "@/components/home/HeroStage";
import { AssistantSection, Brands, Branches, BuilderTeaser, CategoryChart, CompareTeaser, FlashSale, Newsletter, ProductRow, RepairTeaser, Reviews, Spotlight } from "@/components/home/Sections";
import { getHome } from "@/lib/server-api";
import type { HomeSection } from "@/lib/types";

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const { sections } = await getHome(locale);
  return <>{sections.map((s) => <Section key={s.key} s={s} locale={locale} />)}</>;
}

function Section({ s, locale }: { s: HomeSection; locale: "ar" | "he" | "en" }) {
  switch (s.type) {
    case "hero":
      return <HeroStage s={s} locale={locale} />;
    case "categories":
      return <CategoryChart s={s} locale={locale} />;
    case "flash_sale":
      return <FlashSale s={s} locale={locale} />;
    case "products":
    case "refurbished":
      return <ProductRow s={s} locale={locale} products={s.products} />;
    case "spotlight":
      return <Spotlight s={s} locale={locale} />;
    case "builder":
      return <BuilderTeaser s={s} locale={locale} />;
    case "compare":
      return <CompareTeaser s={s} locale={locale} />;
    case "repair":
      return <RepairTeaser s={s} locale={locale} />;
    case "assistant":
      return <AssistantSection s={s} />;
    case "brands":
      return <Brands s={s} locale={locale} />;
    case "reviews":
      return <Reviews s={s} locale={locale} />;
    case "branches":
      return <Branches s={s} locale={locale} />;
    case "newsletter":
      return <Newsletter s={s} />;
    default:
      return null;
  }
}
