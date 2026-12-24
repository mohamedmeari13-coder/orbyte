"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { LOCALES, type Locale } from "@orbyte/shared";
import { api } from "@/lib/api";
import { L } from "@/lib/i18n";
import { NAV } from "@/lib/nav";
import { useSession } from "@/lib/session";

const W = {
  menu: L("Menu", "القائمة", "תפריט"),
  signOut: L("Sign out", "تسجيل الخروج", "יציאה"),
  store: L("Open the store", "فتح المتجر", "פתיחת החנות"),
  language: L("Language", "اللغة", "שפה"),
  skip: L("Skip to content", "انتقل إلى المحتوى", "דילוג לתוכן"),
  sections: L("Admin sections", "أقسام الإدارة", "אזורי הניהול"),
};
const NAMES: Record<Locale, string> = { ar: "العربية", he: "עברית", en: "English" };

/** The admin frame: sections on the start edge (filtered by permission), the person and language on top. */
export function Shell({ children }: { children: ReactNode }) {
  const { staff, t, can, locale, setLocale } = useSession();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  const groups = NAV.map((g) => ({ ...g, items: g.items.filter((i) => can(...i.perms)) })).filter((g) => g.items.length);
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

  return (
    <div className="shell" data-nav-open={open || undefined}>
      <a className="skip" href="#main">
        {t(W.skip)}
      </a>
      <aside className="side" aria-label={t(W.sections)}>
        <div className="side-brand">
          <span className="mark" aria-hidden="true" />
          <span>Orbyte</span>
        </div>
        <nav className="side-nav">
          {groups.map((g) => (
            <div key={t(g.label)} className="side-group">
              <p className="side-label">{t(g.label)}</p>
              <ul>
                {g.items.map((i) => (
                  <li key={i.href}>
                    <Link href={i.href} aria-current={active(i.href) ? "page" : undefined}>
                      {t(i.label)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
      <div className="main-col">
        <header className="top">
          <button type="button" className="btn btn-sm nav-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {t(W.menu)}
          </button>
          <div className="top-end">
            <label className="lang">
              <span className="sr-only">{t(W.language)}</span>
              <select value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
                {LOCALES.map((l) => (
                  <option key={l} value={l}>
                    {NAMES[l]}
                  </option>
                ))}
              </select>
            </label>
            <a className="btn btn-sm" href={`/${locale}`} target="_blank" rel="noopener">
              {t(W.store)}
            </a>
            <span className="who">
              <span>{staff.name}</span>
              <span className="muted">{staff.email}</span>
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                await api("/admin/auth/logout", { method: "POST" }).catch(() => undefined);
                window.location.assign("/admin/login");
              }}
            >
              {t(W.signOut)}
            </button>
          </div>
        </header>
        <main id="main" className="main">
          {children}
        </main>
      </div>
      <button type="button" className="scrim" aria-hidden="true" tabIndex={-1} onClick={() => setOpen(false)} />
    </div>
  );
}
