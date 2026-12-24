import Link from "next/link";
import type { Locale } from "@orbyte/shared";
import { href } from "@/lib/format";
import { hoursToday } from "@/lib/hours";
import { t } from "@/lib/messages";
import type { Bootstrap } from "@/lib/types";
import { Logo } from "./Logo";
import { LocaleSwitch, ModeSwitch } from "./Switches";

export function Footer({ boot, locale }: { boot: Bootstrap; locale: Locale }) {
  const s = boot.store;
  return (
    <footer className="site-footer">
      <div className="wrap footer-grid">
        <div className="footer-brand">
          <Logo name={s.name} />
          <p>{s.tagline}</p>
          {s.phone ? (
            <p>
              <a href={`tel:${s.phone.replace(/[^\d+]/g, "")}`}>{s.phone}</a>
            </p>
          ) : null}
          {s.email ? (
            <p>
              <a href={`mailto:${s.email}`}>{s.email}</a>
            </p>
          ) : null}
        </div>
        <nav aria-labelledby="f-help">
          <h2 id="f-help">{t(locale, "footerHelp")}</h2>
          <ul>
            {boot.nav.footer.map((n) => (
              <li key={n.href}>
                <Link href={href(locale, n.href)}>{n.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-labelledby="f-legal">
          <h2 id="f-legal">{t(locale, "footerLegal")}</h2>
          <ul>
            {boot.nav.legal.map((n) => (
              <li key={n.href}>
                <Link href={href(locale, n.href)}>{n.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <div>
          <h2>{t(locale, "footerVisit")}</h2>
          <ul className="footer-branches">
            {boot.branches.map((b) => {
              const today = hoursToday(b);
              return (
                <li key={b.id}>
                  <Link href={href(locale, `/stores#${b.code.toLowerCase()}`)}>{b.name}</Link>
                  <span>{today ? t(locale, "todayInBranch", { hours: today }) : t(locale, "closedToday")}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <div className="wrap footer-base">
        <div className="footer-switches">
          <LocaleSwitch />
          <ModeSwitch />
        </div>
        <p>
          {t(locale, "pricesIncludeVat", { vat: boot.vatPercent })}
          {s.legalName && s.companyNumber ? ` ${t(locale, "footerCompany", { name: s.legalName, number: s.companyNumber })}` : null}
        </p>
      </div>
    </footer>
  );
}
