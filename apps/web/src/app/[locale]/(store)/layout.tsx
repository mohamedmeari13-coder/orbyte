import { isLocale } from "@orbyte/shared";
import { notFound } from "next/navigation";
import { Assistant } from "@/components/store/Assistant";
import { CartDrawer } from "@/components/store/CartDrawer";
import { Footer } from "@/components/store/Footer";
import { Header } from "@/components/store/Header";
import { Toast } from "@/components/store/Toast";
import { InfoIcon } from "@/components/Icons";
import { href } from "@/lib/format";
import { t } from "@/lib/messages";
import { getBootstrap, isPreview } from "@/lib/server-api";
import { StoreProvider } from "@/lib/store-context";
import Link from "next/link";

export default async function StoreLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const boot = await getBootstrap(locale);
  const preview = await isPreview();
  const note = boot.announcements[0];
  return (
    <StoreProvider locale={locale} boot={boot}>
      <a className="skip" href="#main">
        {t(locale, "skip")}
      </a>
      {boot.store.demoBanner ? (
        <p className="demo-strip">
          <InfoIcon size={16} />
          <span>{t(locale, "demoNotice")}</span>
        </p>
      ) : null}
      {preview ? (
        <p className="demo-strip preview-strip">
          <span>{t(locale, "previewNotice")}</span> <a href="?preview=0">{t(locale, "exitPreview")}</a>
        </p>
      ) : null}
      {note ? (
        <p className="note-strip">
          {note.href ? <Link href={href(locale, note.href)}>{note.title}</Link> : note.title}
        </p>
      ) : null}
      <Header />
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <Footer boot={boot} locale={locale} />
      <CartDrawer />
      <Assistant />
      <Toast />
    </StoreProvider>
  );
}
