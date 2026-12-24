import "./globals.css";
import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { direction, isLocale } from "@orbyte/shared";
import { fontVariables } from "@/lib/fonts";

export const metadata: Metadata = {
  title: { default: "Orbyte admin", template: "%s | Orbyte admin" },
  robots: { index: false, follow: false },
  manifest: "/admin/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#E4E6E3" },
    { media: "(prefers-color-scheme: dark)", color: "#1E2328" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const saved = (await cookies()).get("ob_admin_locale")?.value;
  const locale = isLocale(saved) ? saved : "ar";
  return (
    <html lang={locale} dir={direction(locale)} className={fontVariables} data-mode="system" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
