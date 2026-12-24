import { formatMoney, intlLocale, type Locale } from "@orbyte/shared";

export const money = (minor: number, locale: Locale) => formatMoney(minor, "ILS", locale);

export function num(n: number, locale: Locale, digits = 0): string {
  return new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: digits }).format(n);
}

export function date(iso: string | Date, locale: Locale, style: "short" | "long" | "day" = "long"): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  const opts: Intl.DateTimeFormatOptions =
    style === "day" ? { weekday: "long", day: "numeric", month: "long" } : style === "short" ? { day: "numeric", month: "numeric", year: "2-digit" } : { day: "numeric", month: "long", year: "numeric" };
  return new Intl.DateTimeFormat(intlLocale(locale), { ...opts, timeZone: "Asia/Jerusalem" }).format(d);
}

export function dateTime(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" }).format(new Date(iso));
}

/** A path inside the store, in the visitor's language. */
export function href(locale: Locale, path: string): string {
  if (/^(https?:|mailto:|tel:)/.test(path)) return path;
  return `/${locale}${path.startsWith("/") ? path : `/${path}`}`.replace(/\/$/, "") || `/${locale}`;
}

/** Relative luminance of a #RRGGBB colour (0 dark … 1 light). */
export function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 0.5;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(m[1]!.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** Text colour that reads on a filled background. */
export const inkOn = (hex: string) => (luminance(hex) > 0.22 ? "#24282C" : "#F7F7F4");
