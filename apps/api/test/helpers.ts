import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { inject } from "vitest";
import { createApp } from "../src/app";
import { loadEnv } from "../src/config/env";
import type { RateLimiter } from "../src/lib/rate-limit";
import { registerJobs } from "../src/jobs";
import { createServices } from "../src/services";

export const WEB = "http://localhost:3070";
export const OWNER_EMAIL = "owner@orbyte.test";

/** Never limits: most tests make many requests from one address. One test checks the real limiter. */
export const openLimiter: RateLimiter = {
  async hit() {
    return { ok: true, remaining: 999, retryAfterSeconds: 0 };
  },
  async reset() {},
};

/** A clock tests can move forward (elevation windows, payment holds, lead times). */
export function testClock(start = new Date()) {
  let t = start.getTime();
  return {
    now: () => new Date(t),
    advance(minutes: number) {
      t += minutes * 60_000;
    },
  };
}

/** The API on a random port, against the test database prepared in global-setup.ts. */
export async function startApi(opts: { now?: () => Date; limiter?: RateLimiter } = {}) {
  const env = loadEnv({
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: inject("databaseUrl"),
    // PGlite runs a single Postgres session: one connection keeps requests from interleaving
    // (the API does the same for the development database). A real server gets a normal pool.
    DATABASE_POOL_MAX: inject("realPostgres") ? "10" : "1",
    LOCAL_STORAGE_DIR: inject("storageDir"),
    LOG_LEVEL: process.env.TEST_LOG_LEVEL ?? "silent",
    PAYMENT_PROVIDERS: "sandbox",
    RUN_WORKER: "false",
    PUBLIC_WEB_URL: WEB,
    API_PUBLIC_URL: "http://localhost:4070",
  });
  const svc = await createServices(env, { limiter: opts.limiter ?? openLimiter, ...(opts.now ? { now: opts.now } : {}) });
  registerJobs(svc);
  const app = createApp(svc);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    svc,
    base,
    /** A browser-like visitor with its own cookies. */
    visitor: () => new Client(base),
    async close() {
      await new Promise((r) => server.close(r));
      await svc.close();
    },
  };
}

export interface Res<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

/** Sends what the storefront sends: JSON, the X-Orbyte header and the shop's Origin, with a cookie jar. */
export class Client {
  cookies = new Map<string, string>();
  headers: Record<string, string> = { "X-Orbyte": "1", Origin: WEB };
  constructor(readonly base: string) {}

  async req<T = any>(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<Res<T>> {
    const res = await fetch(this.base + path, {
      method,
      headers: {
        ...this.headers,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(this.cookies.size ? { Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } : {}),
        ...extra,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      redirect: "manual",
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair!.indexOf("=");
      const name = pair!.slice(0, i);
      const value = pair!.slice(i + 1);
      if (!value || /max-age=0|expires=thu, 01 jan 1970/i.test(c)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      // not JSON (CSV and so on)
    }
    return { status: res.status, body: parsed as T, headers: res.headers };
  }
  get<T = any>(path: string, extra?: Record<string, string>) {
    return this.req<T>("GET", path, undefined, extra);
  }
  post<T = any>(path: string, body: unknown = {}, extra?: Record<string, string>) {
    return this.req<T>("POST", path, body, extra);
  }
  put<T = any>(path: string, body: unknown = {}, extra?: Record<string, string>) {
    return this.req<T>("PUT", path, body, extra);
  }
  patch<T = any>(path: string, body: unknown = {}, extra?: Record<string, string>) {
    return this.req<T>("PATCH", path, body, extra);
  }
  del<T = any>(path: string, extra?: Record<string, string>) {
    return this.req<T>("DELETE", path, undefined, extra);
  }
  /** A file upload (multipart form), as the admin's media library sends it. */
  async upload<T = any>(path: string, file: { name: string; type: string; bytes: Uint8Array }, fields: Record<string, string> = {}): Promise<Res<T>> {
    const form = new FormData();
    form.set("file", new Blob([file.bytes], { type: file.type }), file.name);
    for (const [k, v] of Object.entries(fields)) form.set(k, v);
    const res = await fetch(this.base + path, {
      method: "POST",
      headers: { ...this.headers, ...(this.cookies.size ? { Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } : {}) },
      body: form,
    });
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : null) as T, headers: res.headers };
  }
}

/** Signs in to the admin as the seeded owner. A fresh sign-in may do sensitive things for 10 minutes. */
export async function ownerClient(api: { visitor(): Client }) {
  const c = api.visitor();
  const r = await c.post("/api/v1/admin/auth/login", { email: OWNER_EMAIL, password: inject("ownerPassword") });
  if (r.status !== 200) throw new Error(`owner sign-in failed: ${r.status} ${JSON.stringify(r.body)}`);
  return c;
}

export const idem = () => ({ "Idempotency-Key": `test-${crypto.randomUUID()}` });

type Api = Awaited<ReturnType<typeof startApi>>;

/** Contact details of a test shopper (example.com: never a real mailbox). */
export const contact = (tag: string) => ({ name: "Test Buyer", email: `buyer-${tag}@example.com`, phone: "050-123-4567" });

/** A demo variant by SKU, with its live stock in every location. */
export async function variant(api: Api, sku: string) {
  const v = await api.svc.db.productVariant.findUniqueOrThrow({ where: { sku }, include: { levels: true, product: true } });
  return { ...v, onHand: v.levels.reduce((n, l) => n + l.onHand, 0), reserved: v.levels.reduce((n, l) => n + l.reserved, 0) };
}

export async function branch(api: Api, code: string) {
  return api.svc.db.branch.findUniqueOrThrow({ where: { code } });
}

/** A visitor puts items in the cart and places the order; the payment is not made yet. */
export async function placeTestOrder(api: Api, tag: string, opts: { sku?: string; quantity?: number; fulfillment?: "PICKUP" | "DELIVERY"; promoCode?: string; client?: Client } = {}) {
  const c = opts.client ?? api.visitor();
  const v = await variant(api, opts.sku ?? "JOU-C2C-240-2M");
  const add = await c.post("/api/v1/cart/items", { variantId: v.id, quantity: opts.quantity ?? 1 });
  if (add.status !== 201) throw new Error(`add to cart: ${add.status} ${JSON.stringify(add.body)}`);
  const fulfillment = opts.fulfillment ?? "PICKUP";
  const body = {
    contact: contact(tag),
    fulfillment,
    ...(fulfillment === "PICKUP" ? { pickupBranchId: (await branch(api, "NAZ")).id } : { address: { city: "Haifa", street: "Test Street", houseNumber: "5" } }),
    provider: "sandbox",
    ...(opts.promoCode ? { promoCode: opts.promoCode } : {}),
  };
  const placed = await c.post("/api/v1/checkout", body, idem());
  if (placed.status !== 201) throw new Error(`checkout: ${placed.status} ${JSON.stringify(placed.body)}`);
  return {
    c,
    variantId: v.id,
    orderId: placed.body.orderId as string,
    number: placed.body.number as string,
    token: placed.body.trackingToken as string,
    totalMinor: placed.body.totalMinor as number,
    paymentId: placed.body.payment?.paymentId as string,
    track: `/api/v1/orders/${placed.body.number}?token=${placed.body.trackingToken}`,
  };
}

/** Finishes a test payment the way the development payment page does. */
export function pay(c: Client, paymentId: string, outcome: "captured" | "failed" = "captured") {
  return c.post(`/api/v1/payments/sandbox/${paymentId}`, { outcome });
}
