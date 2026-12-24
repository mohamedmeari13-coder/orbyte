import "../globals.css";
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { direction, isLocale, LOCALES } from "@orbyte/shared";
import { fontVariables } from "@/lib/fonts";
import { getBootstrap, getMode } from "@/lib/server-api";

type Props = { children: React.ReactNode; params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const boot = await getBootstrap(locale);
  return {
    metadataBase: new URL(process.env.PUBLIC_WEB_URL ?? "http://localhost:3070"),
    title: { default: `${boot.store.name}: ${boot.store.tagline}`, template: `%s | ${boot.store.name}` },
    description: boot.store.tagline,
    alternates: { languages: Object.fromEntries(LOCALES.map((l) => [l, `/${l}`])) },
    openGraph: { siteName: boot.store.name, locale, type: "website" },
    robots: boot.store.demoBanner || boot.preview ? { index: false, follow: false } : undefined,
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#E4E6E3" },
    { media: "(prefers-color-scheme: dark)", color: "#1E2328" },
  ],
};

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const boot = await getBootstrap(locale);
  const mode = await getMode(boot);
  // The store's chosen accent (settings), when it differs from the design default.
  const style = boot.theme.accent.toUpperCase() !== "#E9B714" ? ({ "--probe": boot.theme.accent } as React.CSSProperties) : undefined;
  return (
    <html lang={locale} dir={direction(locale)} className={fontVariables} data-mode={mode} data-headline={boot.theme.fontDisplay} data-motion={boot.theme.motion} style={style} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
