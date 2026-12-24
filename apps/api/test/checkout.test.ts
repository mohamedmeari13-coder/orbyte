import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signSandbox } from "../src/modules/payments/sandbox";
import { contact, idem, ownerClient, pay, placeTestOrder, startApi, variant } from "./helpers";

let api: Awaited<ReturnType<typeof startApi>>;
beforeAll(async () => {
  api = await startApi();
});
afterAll(async () => {
  await api?.close();
});

describe("checkout", () => {
  it("holds stock while the shopper pays, then sells it once the payment is confirmed", async () => {
    const before = await variant(api, "JOU-C2C-240-2M");
    const o = await placeTestOrder(api, "hold");
    const held = await variant(api, "JOU-C2C-240-2M");
    expect(held.reserved).toBe(before.reserved + 1);
    expect(held.onHand).toBe(before.onHand);

    const pending = await o.c.get(o.track);
    expect(pending.status).toBe(200);
    expect(pending.body.status).toBe("PENDING_PAYMENT");

    const paid = await pay(o.c, o.paymentId);
    expect(paid.status).toBe(200);
    expect(paid.body.status).toBe("captured");

    const after = await variant(api, "JOU-C2C-240-2M");
    expect(after.reserved).toBe(before.reserved);
    expect(after.onHand).toBe(before.onHand - 1);

    const view = await o.c.get(o.track);
    expect(view.body.status).toBe("PAID");
    const invoices = await api.svc.db.invoice.findMany({ where: { orderId: o.orderId } });
    expect(invoices).toHaveLength(1);
    expect(invoices[0]!.totalMinor).toBe(o.totalMinor);
  });

  it("keeps the order open after a declined payment, and the shopper can pay again", async () => {
    const o = await placeTestOrder(api, "declined");
    const declined = await pay(o.c, o.paymentId, "failed");
    expect(declined.body.status).toBe("failed");
    expect((await o.c.get(o.track)).body.status).toBe("PENDING_PAYMENT");

    const again = await o.c.post(`/api/v1/orders/${o.number}/pay`, { token: o.token, provider: "sandbox" });
    expect(again.status).toBe(200);
    const second = await pay(o.c, again.body.paymentId);
    expect(second.body.status).toBe("captured");
    expect((await o.c.get(o.track)).body.status).toBe("PAID");
  });

  it("shows an order only with its tracking token", async () => {
    const o = await placeTestOrder(api, "token");
    const stranger = api.visitor();
    expect((await stranger.get(`/api/v1/orders/${o.number}`)).status).toBe(404);
    expect((await stranger.get(`/api/v1/orders/${o.number}?token=wrong-token-123`)).status).toBe(404);
    expect((await stranger.get(o.track)).status).toBe(200);
  });

  it("finds an order by its number and the email or phone it was placed with", async () => {
    const o = await placeTestOrder(api, "lookup", { fulfillment: "DELIVERY" });
    const c = api.visitor();
    const byEmail = await c.post("/api/v1/orders/track", { number: o.number.toLowerCase(), contact: "BUYER-lookup@example.com" });
    expect(byEmail.status).toBe(200);
    expect((await c.get(`/api/v1/orders/${o.number}?token=${encodeURIComponent(byEmail.body.token)}`)).status).toBe(200);
    const byPhone = await c.post("/api/v1/orders/track", { number: o.number, contact: "+972 50 123 4567" });
    expect(byPhone.status).toBe(200);
    // A wrong contact and an unknown number get the same answer.
    const wrong = await c.post("/api/v1/orders/track", { number: o.number, contact: "someone@example.com" });
    const unknown = await c.post("/api/v1/orders/track", { number: "OB-999999", contact: "BUYER-lookup@example.com" });
    expect(wrong.status).toBe(404);
    expect(unknown.status).toBe(404);
    expect(wrong.body).toEqual(unknown.body);
    // A signed link for one order does not open another, and a forged one opens nothing.
    const other = await placeTestOrder(api, "lookup-2", { fulfillment: "DELIVERY" });
    expect((await c.get(`/api/v1/orders/${other.number}?token=${encodeURIComponent(byEmail.body.token)}`)).status).toBe(404);
    const [, exp] = String(byEmail.body.token).split(".");
    expect((await c.get(`/api/v1/orders/${o.number}?token=t.${Number(exp) + 1}.forged`)).status).toBe(404);
  });

  it("refuses the order when the price changed since the shopper saw it", async () => {
    const c = api.visitor();
    const v = await variant(api, "TAC-OFF-GLD");
    await c.post("/api/v1/cart/items", { variantId: v.id, quantity: 1 });
    const r = await c.post("/api/v1/checkout", { contact: contact("price"), fulfillment: "DELIVERY", address: { city: "Haifa", street: "Test", houseNumber: "1" }, provider: "sandbox", expectedTotalMinor: 1 }, idem());
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("price_changed");
  });

  it("places an order once when the same request is sent twice", async () => {
    const c = api.visitor();
    const v = await variant(api, "TAC-OFF-GLD");
    await c.post("/api/v1/cart/items", { variantId: v.id, quantity: 1 });
    const key = idem();
    const body = { contact: contact("twice"), fulfillment: "DELIVERY", address: { city: "Haifa", street: "Test", houseNumber: "1" }, provider: "sandbox" };
    const first = await c.post("/api/v1/checkout", body, key);
    const second = await c.post("/api/v1/checkout", body, key);
    expect(first.status).toBe(201);
    expect(second.body.number).toBe(first.body.number);
    expect(await api.svc.db.order.count({ where: { email: "buyer-twice@example.com" } })).toBe(1);
  });

  it("charges delivery by zone, free above the zone's threshold, and checks promo code rules", async () => {
    const c = api.visitor();
    const cheap = await variant(api, "JOU-C2C-240-2M");
    await c.post("/api/v1/cart/items", { variantId: cheap.id, quantity: 1 });
    const q = (await c.post("/api/v1/cart/quote", { fulfillment: "DELIVERY", city: "Haifa", promoCode: "WELCOME10" })).body.quote;
    expect(q.shippingMinor).toBe(2900);
    expect(q.problems.map((p: { code: string }) => p.code)).toContain("promo_min_subtotal");

    const far = (await c.post("/api/v1/cart/quote", { fulfillment: "DELIVERY", city: "Eilat" })).body.quote;
    expect(far.shippingMinor).toBe(3900);

    const big = await variant(api, "PRS-V27Q-180");
    await c.post("/api/v1/cart/items", { variantId: big.id, quantity: 1 });
    const free = { body: (await c.post("/api/v1/cart/quote", { fulfillment: "DELIVERY", city: "Haifa", promoCode: "WELCOME10" })).body.quote };
    expect(free.body.shippingMinor).toBe(0);
    expect(free.body.discountMinor).toBeGreaterThan(0);
    expect(free.body.totalMinor).toBe(free.body.subtotalMinor - free.body.discountMinor + free.body.shippingMinor);
  });
});

describe("no overselling", () => {
  it("sells the last units to only as many shoppers as there are units", async () => {
    const v = await variant(api, "JOU-MAG-10K");
    const free = v.onHand - v.reserved;
    expect(free).toBeGreaterThan(0);
    const attempts = free + 3;
    const results = await Promise.all(
      Array.from({ length: attempts }, (_, i) => placeTestOrder(api, `last-${i}`, { sku: "JOU-MAG-10K" }).then(() => "ok", (err: Error) => err.message)),
    );
    expect(results.filter((r) => r === "ok")).toHaveLength(free);
    for (const r of results.filter((x) => x !== "ok")) expect(r).toMatch(/unavailable|out_of_stock|checkout_problem|add to cart/);
    const after = await variant(api, "JOU-MAG-10K");
    expect(after.reserved).toBeLessThanOrEqual(after.onHand);
    for (const l of after.levels) expect(l.reserved).toBeLessThanOrEqual(l.onHand);
  });

  it("never sells more flash-sale units than the sale allows", async () => {
    const v = await variant(api, "JOU-VOLT-20K");
    const item = await api.svc.db.flashSaleItem.findFirstOrThrow({ where: { variantId: v.id } });
    const left = (item.quantityLimit ?? 0) - item.soldCount;
    const results = await Promise.all(Array.from({ length: left + 2 }, (_, i) => placeTestOrder(api, `flash-${i}`, { sku: "JOU-VOLT-20K" }).then((o) => o, () => null)));
    const placed = results.filter((r) => r !== null);
    const after = await api.svc.db.flashSaleItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(after.soldCount).toBeLessThanOrEqual(item.quantityLimit!);
    const atSalePrice = await api.svc.db.orderItem.count({ where: { flashSaleItemId: item.id, orderId: { in: placed.map((p) => p!.orderId) } } });
    expect(atSalePrice).toBe(left);
  });
});

describe("payment messages", () => {
  const send = (raw: string, signature: string) =>
    fetch(`${api.base}/api/v1/payments/webhooks/sandbox`, { method: "POST", headers: { "Content-Type": "application/json", "x-sandbox-signature": signature }, body: raw });

  it("refuses a message without a valid signature", async () => {
    const o = await placeTestOrder(api, "forged");
    const raw = JSON.stringify({ id: `evt_forged_${o.paymentId}`, paymentId: o.paymentId, outcome: "captured", amountMinor: o.totalMinor, currency: "ILS" });
    const r = await send(raw, "0".repeat(64));
    expect(r.status).toBe(401);
    expect((await o.c.get(o.track)).body.status).toBe("PENDING_PAYMENT");
  });

  it("applies a repeated message once", async () => {
    const o = await placeTestOrder(api, "replay");
    const raw = JSON.stringify({ id: `evt_replay_${o.paymentId}`, paymentId: o.paymentId, outcome: "captured", amountMinor: o.totalMinor, currency: "ILS" });
    const sig = signSandbox(api.svc.env.appSecret, raw);
    expect((await send(raw, sig)).status).toBe(200);
    expect((await send(raw, sig)).status).toBe(200);
    expect(await api.svc.db.paymentEvent.count({ where: { eventKey: `sandbox:evt_replay_${o.paymentId}` } })).toBe(1);
    expect(await api.svc.db.invoice.count({ where: { orderId: o.orderId } })).toBe(1);
    expect((await o.c.get(o.track)).body.status).toBe("PAID");
  });

  it("does not mark an order paid when the amount does not match", async () => {
    const o = await placeTestOrder(api, "amount");
    const raw = JSON.stringify({ id: `evt_amount_${o.paymentId}`, paymentId: o.paymentId, outcome: "captured", amountMinor: o.totalMinor - 100, currency: "ILS" });
    expect((await send(raw, signSandbox(api.svc.env.appSecret, raw))).status).toBe(200);
    expect((await o.c.get(o.track)).body.status).toBe("PENDING_PAYMENT");
  });

  it("refunds a paid order through the provider and gives the stock back when it is cancelled", async () => {
    const o = await placeTestOrder(api, "refund", { sku: "TAC-OFF-GLD" });
    await pay(o.c, o.paymentId);
    const before = await variant(api, "TAC-OFF-GLD");
    const owner = await ownerClient(api);
    const cancelled = await owner.post(`/api/v1/admin/orders/${o.orderId}/cancel`, { reason: "Customer asked to cancel" });
    expect(cancelled.status).toBe(200);
    const payment = await api.svc.db.payment.findUniqueOrThrow({ where: { id: o.paymentId }, include: { refunds: true } });
    expect(payment.status).toBe("REFUNDED");
    expect(payment.refunds[0]?.status).toBe("SUCCEEDED");
    expect((await variant(api, "TAC-OFF-GLD")).onHand).toBe(before.onHand + 1);
    expect((await o.c.get(o.track)).body.status).toBe("CANCELLED");
  });
});
