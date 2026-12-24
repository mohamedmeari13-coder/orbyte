import { cache } from "react";
import { cookies, headers } from "next/headers";
import type { Locale } from "@orbyte/shared";
import type { Bootstrap, HomeSection } from "./types";

const API = process.env.API_INTERNAL_URL ?? "http://localhost:4070";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

interface GetOptions {
  locale: Locale;
  /** Send the visitor's cookies (cart, account, staff preview). Responses are then never cached. */
  session?: boolean;
  query?: Record<string, string | number | undefined | null>;
  /** Seconds a public response may be reused. */
  revalidate?: number;
}

/** True while a staff member previews unpublished content (?preview=1, see proxy.ts). */
export const isPreview = cache(async () => (await cookies()).get("ob_preview")?.value === "1");

export async function apiGet<T>(path: string, opts: GetOptions): Promise<T> {
  const url = new URL(path, API);
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  const preview = await isPreview();
  const session = opts.session || preview;
  if (preview) url.searchParams.set("preview", "1");
  const h: Record<string, string> = { accept: "application/json", "x-locale": opts.locale };
  if (session) {
    h.cookie = (await cookies()).toString();
    const fwd = (await headers()).get("x-forwarded-for");
    if (fwd) h["x-forwarded-for"] = fwd;
  }
  const res = await fetch(url, session ? { headers: h, cache: "no-store" } : { headers: h, next: { revalidate: opts.revalidate ?? 20 } });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    throw new ApiError(res.status, body?.error?.code ?? "error", body?.error?.message ?? res.statusText);
  }
  return (await res.json()) as T;
}

/** Like apiGet, but a 404 becomes null. */
export async function apiFind<T>(path: string, opts: GetOptions): Promise<T | null> {
  try {
    return await apiGet<T>(path, opts);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

export const getBootstrap = cache((locale: Locale) => apiGet<Bootstrap>("/api/v1/bootstrap", { locale }));
export const getHome = cache((locale: Locale) => apiGet<{ sections: HomeSection[] }>("/api/v1/home", { locale }));

/** The visitor's light/dark choice, or the store's setting. */
export async function getMode(boot: Bootstrap): Promise<"light" | "dark" | "system"> {
  const saved = (await cookies()).get("ob_mode")?.value;
  return saved === "light" || saved === "dark" || saved === "system" ? saved : boot.theme.mode;
}
