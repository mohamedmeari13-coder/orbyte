/** The store's clock: Israel time, with summer time handled by the platform's time-zone data. */
export const STORE_TZ = "Asia/Jerusalem";

const fmt = new Intl.DateTimeFormat("en-US", { timeZone: STORE_TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });

function parts(at: Date) {
  const p = Object.fromEntries(fmt.formatToParts(at).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour), min: Number(p.minute), s: Number(p.second) };
}

/** Minutes the store's clock is ahead of UTC at a moment (120 in winter, 180 in summer). */
export function offsetMinutes(at: Date) {
  const p = parts(at);
  return Math.round((Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
}

/** The store's date of a moment, as YYYY-MM-DD. */
export function storeDate(at: Date) {
  const p = parts(at);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

/** The hour (0–23) on the store's clock. */
export function storeHour(at: Date) {
  return parts(at).h;
}

/** The moment a store day (YYYY-MM-DD) starts. */
export function startOfStoreDay(date: string) {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const utcMidnight = Date.UTC(y, m - 1, d);
  let t = utcMidnight - offsetMinutes(new Date(utcMidnight)) * 60_000;
  const again = offsetMinutes(new Date(t));
  t = utcMidnight - again * 60_000;
  return new Date(t);
}

/** Start of the store day after the given one (23, 24 or 25 hours later). */
export function nextStoreDay(date: string) {
  const start = startOfStoreDay(date);
  return startOfStoreDay(storeDate(new Date(start.getTime() + 26 * 3_600_000)));
}
