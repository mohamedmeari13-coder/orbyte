import type { Branch } from "./types";

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

/** Today's day key in Israel. */
export function todayKey(now = new Date()): (typeof DAYS)[number] {
  const name = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "Asia/Jerusalem" }).format(now).toLowerCase().slice(0, 3);
  return (DAYS as readonly string[]).includes(name) ? (name as (typeof DAYS)[number]) : "sun";
}

/** "09:30–20:00" for today, or null when closed. */
export function hoursToday(b: Branch, now = new Date()): string | null {
  const spans = b.hours?.[todayKey(now)] ?? [];
  return spans.length ? spans.map(([a, z]) => `${a}–${z}`).join(", ") : null;
}

export { DAYS };
