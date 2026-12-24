import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { memoryLimiter } from "../src/lib/rate-limit";
import { Client, OWNER_EMAIL, ownerClient, placeTestOrder, startApi, variant, WEB } from "./helpers";

let api: Awaited<ReturnType<typeof startApi>>;
beforeAll(async () => {
  api = await startApi();
});
afterAll(async () => {
  await api?.close();
});

describe("forged requests", () => {
  it("refuses changes without the store's own request header", async () => {
    const v = await variant(api, "TAC-OFF-GLD");
    const res = await fetch(`${api.base}/api/v1/cart/items`, { method: "POST", headers: { "Content-Type": "application/json", Origin: WEB }, body: JSON.stringify({ variantId: v.id, quantity: 1 }) });
    expect(res.status).toBe(403);
  });

  it("refuses changes sent from another website", async () => {
    const c = api.visitor();
    c.headers.Origin = "https://evil.example.com";
    const v = await variant(api, "TAC-OFF-GLD");
    expect((await c.post("/api/v1/cart/items", { variantId: v.id, quantity: 1 })).status).toBe(403);
  });

  it("sends security headers and no server fingerprint", async () => {
    const res = await fetch(`${api.base}/api/v1/bootstrap`);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(res.headers.get("x-powered-by")).toBeNull();
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

describe("staff access", () => {
  it("keeps the admin closed to visitors and customers", async () => {
    const c = api.visitor();
    expect((await c.get("/api/v1/admin/orders")).status).toBe(401);
    expect((await c.get("/api/v1/pos/registers")).status).toBe(401);
  });

  it("lets each role do only its own work", async () => {
    const owner = await ownerClient(api);
    const role = await api.svc.db.role.findUniqueOrThrow({ where: { key: "cashier" } });
    const naz = await api.svc.db.branch.findUniqueOrThrow({ where: { code: "NAZ" } });
    const made = await owner.post("/api/v1/admin/staff", { name: "Test Cashier", email: "cashier.test@example.com", roleId: role.id, branchId: naz.id, password: "Till-Password-2026!" });
    expect(made.status).toBe(201);

    const cashier = api.visitor();
    expect((await cashier.post("/api/v1/admin/auth/login", { email: "cashier.test@example.com", password: "Till-Password-2026!" })).status).toBe(200);
    expect((await cashier.get("/api/v1/pos/registers")).status).toBe(200);
    expect((await cashier.get("/api/v1/admin/staff")).status).toBe(403);
    expect((await cashier.put("/api/v1/admin/settings/tax", { vatPercent: 0 })).status).toBe(403);
    const order = await placeTestOrder(api, "role-check");
    expect((await cashier.post(`/api/v1/admin/orders/${order.orderId}/cancel`, { reason: "Not allowed to do this" })).status).toBe(403);
    const products = await cashier.get("/api/v1/admin/products");
    if (products.status === 200) expect(JSON.stringify(products.body)).not.toMatch(/"costMinor":\d/);
  });

  it("asks for the password again before sensitive actions", async () => {
    const owner = await ownerClient(api);
    // Pretend the sign-in was long ago: the elevation window has passed.
    const session = await api.svc.db.session.findFirstOrThrow({ where: { user: { email: OWNER_EMAIL } }, orderBy: { createdAt: "desc" } });
    await api.svc.db.session.update({ where: { id: session.id }, data: { elevatedUntil: new Date(Date.now() - 1000) } });
    const role = await api.svc.db.role.findUniqueOrThrow({ where: { key: "support" } });
    const r = await owner.post("/api/v1/admin/staff", { name: "Another", email: "another@example.com", roleId: role.id, password: "Another-Password-2026!" });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe("confirm_password");
  });

  it("locks an account after repeated wrong passwords", async () => {
    const c = api.visitor();
    const owner = await ownerClient(api);
    const role = await api.svc.db.role.findUniqueOrThrow({ where: { key: "support" } });
    await owner.post("/api/v1/admin/staff", { name: "Lock Test", email: "lock.test@example.com", roleId: role.id, password: "Lock-Password-2026!" });
    for (let i = 0; i < 6; i++) expect((await c.post("/api/v1/admin/auth/login", { email: "lock.test@example.com", password: "wrong-password" })).status).toBe(401);
    const right = await c.post("/api/v1/admin/auth/login", { email: "lock.test@example.com", password: "Lock-Password-2026!" });
    expect(right.status).toBe(429);
    expect(right.body.error.code).toBe("locked");
  });

  it("never returns password hashes or two-step secrets", async () => {
    const owner = await ownerClient(api);
    const r = await owner.get("/api/v1/admin/staff");
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.body)).not.toMatch(/passwordHash|totpSecret|posPinHash|\$argon2|\$scrypt/);
  });
});

describe("rate limits", () => {
  it("slows down password guessing from one address", async () => {
    const limited = await startApi({ limiter: memoryLimiter() });
    try {
      const c = new Client(limited.base);
      const codes: number[] = [];
      for (let i = 0; i < 22; i++) codes.push((await c.post("/api/v1/account/login", { email: `nobody${i}@example.com`, password: "wrong-password" })).status);
      expect(codes).toContain(429);
    } finally {
      await limited.close();
    }
  });
});

describe("unsubscribe", () => {
  it("asks before unsubscribing, then stops marketing messages", async () => {
    const customer = await api.svc.db.customer.findFirstOrThrow({ where: { isDemo: true, emailOptIn: true } });
    const page = await fetch(`${api.base}/api/v1/unsubscribe/${customer.unsubscribeToken}`);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("<form");
    expect((await api.svc.db.customer.findUniqueOrThrow({ where: { id: customer.id } })).emailOptIn).toBe(true);

    const done = await fetch(`${api.base}/api/v1/unsubscribe/${customer.unsubscribeToken}`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
    expect(done.status).toBe(200);
    expect((await api.svc.db.customer.findUniqueOrThrow({ where: { id: customer.id } })).emailOptIn).toBe(false);
    expect((await fetch(`${api.base}/api/v1/unsubscribe/notarealtoken123`, { method: "POST" })).status).toBe(404);
  });
});

describe("demo data", () => {
  it("is marked, and left out of the dashboard figures unless asked for", async () => {
    expect(await api.svc.db.product.count({ where: { isDemo: false, isService: false } })).toBe(0);
    const owner = await ownerClient(api);
    const real = await owner.get("/api/v1/admin/dashboard");
    const demo = await owner.get("/api/v1/admin/dashboard?demo=1");
    expect(real.status).toBe(200);
    expect(real.body.hasDemoData).toBe(true);
    const sum = (b: { series: { onlineMinor: number; storeMinor: number }[] }) => b.series.reduce((n, d) => n + d.onlineMinor + d.storeMinor, 0);
    expect(sum(demo.body)).toBeGreaterThan(sum(real.body));
  });
});

describe("newsletter", () => {
  it("records consent only after the email link is confirmed", async () => {
    const c = api.visitor();
    const email = "newsletter.test@example.com";
    expect((await c.post("/api/v1/newsletter", { email, consent: true }, { "x-locale": "he" })).status).toBe(200);
    expect(await api.svc.db.customer.findUnique({ where: { email } })).toBeNull();
    const msg = await api.svc.db.outboxMessage.findFirstOrThrow({ where: { to: email, template: "newsletter_confirm" } });
    const url = String((msg.payload as { url: string }).url);
    const token = url.split("/confirm/")[1]!;
    const page = await fetch(`${api.base}/api/v1/newsletter/confirm/${token}`);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('lang="he"');
    expect((await fetch(`${api.base}/api/v1/newsletter/confirm/${token}`, { method: "POST" })).status).toBe(200);
    const customer = await api.svc.db.customer.findUniqueOrThrow({ where: { email } });
    expect(customer.emailOptIn).toBe(true);
    expect(customer.consentAt).not.toBeNull();
    // A tampered link is refused.
    expect((await fetch(`${api.base}/api/v1/newsletter/confirm/${token.slice(0, -2)}xx`, { method: "POST" })).status).toBe(400);
    // Without ticking consent, nothing is sent.
    expect((await c.post("/api/v1/newsletter", { email: "no.consent@example.com", consent: false })).status).toBe(400);
  });
});
