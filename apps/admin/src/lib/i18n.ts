import { formatMoney, intlLocale, pickText, type Locale, type LocalizedText } from "@orbyte/shared";

/** Interface words are written in place as L(english, arabic, hebrew). */
export const L = (en: string, ar: string, he: string): LocalizedText => ({ en, ar, he });

export function tx(locale: Locale, text: LocalizedText | string, vars?: Record<string, string | number>): string {
  const s = typeof text === "string" ? text : pickText(text, locale);
  return vars ? s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? "")) : s;
}

export const money = (minor: number | null | undefined, locale: Locale) => (minor === null || minor === undefined ? "—" : formatMoney(minor, "ILS", locale));
export const num = (n: number | null | undefined, locale: Locale, digits = 0) => (n === null || n === undefined ? "—" : new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: digits }).format(n));
export function date(iso: string | Date | null | undefined, locale: Locale): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jerusalem" }).format(new Date(iso));
}
export function dateTime(iso: string | Date | null | undefined, locale: Locale): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Jerusalem" }).format(new Date(iso));
}
/** Today's date in Israel as YYYY-MM-DD. */
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
export const daysAgo = (n: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date(Date.now() - n * 86_400_000));

/** Shekels typed by a person, to agorot. "1,299.90" → 129990. Empty → null. */
export function toMinor(v: string): number | null {
  const clean = v.replace(/[^\d.,-]/g, "").replace(/,/g, "");
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}
export const fromMinor = (m: number | null | undefined) => (m === null || m === undefined ? "" : (m / 100).toFixed(m % 100 === 0 ? 0 : 2));
