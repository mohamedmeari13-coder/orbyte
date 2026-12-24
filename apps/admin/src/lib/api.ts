/**
 * The admin talks to the API on the same origin (/api/v1). Unsafe requests carry the x-orbyte
 * header the API asks for. Two answers are handled here for every screen:
 * - 401 (not signed in): back to the sign-in page.
 * - 403 confirm_password (a sensitive action): ask for the password once, then send it again.
 */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { path: string; message: string }[],
  ) {
    super(message);
  }
}

type Confirmer = () => Promise<boolean>;
let confirmer: Confirmer | null = null;
export const setConfirmer = (fn: Confirmer | null) => {
  confirmer = fn;
};

export interface ApiInit {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  idempotencyKey?: string;
  /** Leave a 401 to the caller instead of going to the sign-in page (used by the sign-in page). */
  quiet401?: boolean;
}

export async function api<T>(path: string, init: ApiInit = {}, retried = false): Promise<T> {
  const headers: Record<string, string> = { "x-orbyte": "1", accept: "application/json" };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.idempotencyKey) headers["Idempotency-Key"] = init.idempotencyKey;
  const res = await fetch(`/api/v1${path}`, { method: init.method ?? "GET", headers, body: init.body !== undefined ? JSON.stringify(init.body) : undefined, credentials: "same-origin", cache: "no-store" });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string; details?: { path: string; message: string }[] } } | null;
  if (res.ok) return data as T;
  const code = data?.error?.code ?? "error";
  if (res.status === 403 && code === "confirm_password" && confirmer && !retried) {
    if (await confirmer()) return api<T>(path, init, true);
  }
  if (res.status === 401 && !init.quiet401 && typeof window !== "undefined" && !window.location.pathname.startsWith("/admin/login")) {
    window.location.assign(`/admin/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }
  throw new ApiError(res.status, code, data?.error?.message ?? res.statusText, data?.error?.details);
}

/** A query string from the values that are set. */
export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "" && v !== false) u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : "";
}

export const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);
