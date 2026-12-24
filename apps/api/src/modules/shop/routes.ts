import { Router } from "express";
import { z } from "zod";
import { ORDER_STATUS_LABELS, parsePhone, pickText, RETURN_STATUS_LABELS, type LocalizedText, type OrderStatus, type ReturnStatus } from "@orbyte/shared";
import type { Request } from "express";
import type { Services } from "../../lib/context";
import { hmac, safeEqual, sha256 } from "../../lib/crypto";
import { HttpError } from "../../lib/errors";
import { route } from "../../lib/http";
import { withIdempotency } from "../../lib/idempotency";
import { nextNumber } from "../../lib/numbering";
import { getSetting } from "../../lib/settings";
import { placeOrder, placeOrderBody } from "../checkout/place";
import { invoiceHtml } from "../invoices/print";
import { handleProviderMessage, refreshPayment, startPayment } from "../payments/service";
import { signSandbox } from "../payments/sandbox";

const numberParams = z.object({ number: z.string().regex(/^OB-\d{6,9}$/) });
const tokenQuery = z.object({ token: z.string().max(80).optional() });

/**
 * A tracking link made after someone proved an order is theirs with its number and their email or
 * phone ("t.<expiry>.<signature>", valid 24 hours). The token from checkout itself is never stored.
 */
function signedTrackToken(secret: string, number: string, exp: number) {
  return `t.${exp}.${hmac(secret, `track|${number}|${exp}`, "base64url")}`;
}

function signedTrackOk(secret: string, number: string, token: string, now: Date) {
  const [kind, exp] = token.split(".");
  const at = Number(exp);
  return kind === "t" && Number.isInteger(at) && at > now.getTime() && safeEqual(token, signedTrackToken(secret, number, at));
}

/** The order, when the visitor holds its tracking token or is the signed-in customer who placed it. */
async function ownedOrder(svc: Services, req: Request, number: string, token: string | undefined) {
  const order = await svc.db.order.findUnique({ where: { number } });
  const mine = order && req.ctx.customer && order.customerId === req.ctx.customer.customerId;
  const tokenOk = order && token && (token.startsWith("t.") ? signedTrackOk(svc.env.appSecret, order.number, token, svc.now()) : safeEqual(sha256(token), order.trackingTokenHash));
  if (!order || (!mine && !tokenOk)) throw new HttpError(404, "not_found", "Order not found. Check the number and the link from your email.");
  return order;
}

export async function orderView(svc: Services, orderId: string, locale: "ar" | "he" | "en") {
  const o = await svc.db.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { items: { include: { variant: { select: { options: true, product: { select: { slug: true } } } } } }, events: { where: { visibleToCustomer: true }, orderBy: { createdAt: "asc" } }, payments: true, shipments: true, pickupBranch: true, invoices: true, returns: true },
  });
  return {
    id: o.id,
    number: o.number,
    status: o.status,
    statusLabel: pickText(ORDER_STATUS_LABELS[o.status as OrderStatus], locale),
    placedAt: o.placedAt.toISOString(),
    paidAt: o.paidAt?.toISOString() ?? null,
    expiresAt: o.status === "PENDING_PAYMENT" ? (o.expiresAt?.toISOString() ?? null) : null,
    fulfillment: o.fulfillment,
    pickupBranch: o.pickupBranch ? { name: pickText(o.pickupBranch.name as LocalizedText, locale), address: o.pickupBranch.address, phone: o.pickupBranch.phone, hours: o.pickupBranch.hours } : null,
    shippingAddress: o.shippingAddress,
    eta: o.etaFrom && o.etaTo ? { from: o.etaFrom.toISOString(), to: o.etaTo.toISOString() } : null,
    contact: { name: o.name, email: o.email, phone: o.phone },
    items: o.items.map((i) => ({ id: i.id, slug: i.variant.product.slug, name: pickText(i.name as LocalizedText, locale), variantName: pickText(i.variantName as LocalizedText | null, locale), options: i.variant.options, sku: i.sku, quantity: i.quantity, unitPriceMinor: i.unitPriceMinor, discountMinor: i.discountMinor, totalMinor: i.totalMinor, returnedQty: i.returnedQty, warrantyMonths: i.warrantyMonths })),
    totals: { subtotalMinor: o.subtotalMinor, discountMinor: o.discountMinor, pointsMinor: o.pointsMinor, shippingMinor: o.shippingMinor, giftCardMinor: o.giftCardMinor, totalMinor: o.totalMinor, vatMinor: o.vatMinor, vatPercent: o.vatPercent, pointsEarned: o.pointsEarned },
    timeline: o.events.map((e) => ({ status: e.status, label: e.status ? pickText(ORDER_STATUS_LABELS[e.status as OrderStatus], locale) : null, note: e.status ? null : e.note, at: e.createdAt.toISOString() })),
    payments: o.payments.map((p) => ({ provider: p.provider, status: p.status, amountMinor: p.amountMinor, refundedMinor: p.refundedMinor, cardLast4: p.cardLast4, at: (p.capturedAt ?? p.createdAt).toISOString() })),
    shipments: o.shipments.map((s) => ({ carrier: s.carrier, trackingNumber: s.trackingNumber, trackingUrl: s.trackingUrl, status: s.status, shippedAt: s.shippedAt?.toISOString() ?? null })),
    invoices: o.invoices.map((i) => ({ id: i.id, number: i.number, type: i.type, totalMinor: i.totalMinor, issuedAt: i.issuedAt.toISOString(), providerUrl: i.providerUrl })),
    returns: o.returns.map((r) => ({ number: r.number, status: r.status, statusLabel: pickText(RETURN_STATUS_LABELS[r.status as ReturnStatus], locale), refundMinor: r.refundMinor, createdAt: r.createdAt.toISOString() })),
    canPay: o.status === "PENDING_PAYMENT" && (!o.expiresAt || o.expiresAt > svc.now()),
  };
}

export function shopRoutes(svc: Services) {
  const r = Router();

  route(r, svc, { method: "post", path: "/api/v1/checkout", summary: "Place an order and start its payment (needs an Idempotency-Key header)", tags: ["Checkout"], limit: "checkout", body: placeOrderBody, status: 201 }, async ({ req, res, body }) =>
    withIdempotency(svc, req, "checkout", async () => {
      try {
        return await placeOrder(svc, req, res, body);
      } catch (err) {
        if (err instanceof HttpError && err.code === "provider_error") throw err;
        throw err;
      }
    }),
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/orders/track",
      summary: "Find an order by its number and the email or phone it was placed with",
      tags: ["Orders"],
      limit: "tracking",
      body: z.object({ number: z.string().trim().toUpperCase().max(20), contact: z.string().trim().min(3).max(120) }),
    },
    async ({ body }) => {
      const order = /^OB-\d{6,9}$/.test(body.number) ? await svc.db.order.findUnique({ where: { number: body.number }, select: { number: true, email: true, phone: true } }) : null;
      const email = body.contact.includes("@") ? body.contact.toLowerCase() : null;
      const phone = email ? null : (parsePhone(body.contact)?.e164 ?? null);
      const match = order && ((email && order.email && safeEqual(email, order.email.toLowerCase())) || (phone && order.phone && safeEqual(phone, order.phone)));
      // The same answer for a wrong number and a wrong contact, so neither can be guessed one at a time.
      if (!order || !match) throw new HttpError(404, "not_found", "No order matches these details");
      return { number: order.number, token: signedTrackToken(svc.env.appSecret, order.number, svc.now().getTime() + 86_400_000) };
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/orders/:number", summary: "An order's status, items, payments and documents", tags: ["Orders"], limit: "tracking", params: numberParams, query: tokenQuery }, async ({ req, params, query }) => {
    const order = await ownedOrder(svc, req, params.number, query.token);
    return orderView(svc, order.id, req.ctx.locale);
  });

  route(r, svc, { method: "post", path: "/api/v1/orders/:number/pay", summary: "Pay (again) for an order still waiting for payment", tags: ["Orders"], limit: "checkout", params: numberParams, body: z.object({ token: z.string().max(80).optional(), provider: z.string().max(20) }) }, async ({ req, params, body }) => {
    const order = await ownedOrder(svc, req, params.number, body.token);
    return startPayment(svc, { orderId: order.id, provider: body.provider, locale: req.ctx.locale });
  });

  route(r, svc, { method: "post", path: "/api/v1/orders/:number/refresh", summary: "Ask the payment provider again (after coming back from its page)", tags: ["Orders"], limit: "tracking", params: numberParams, body: z.object({ token: z.string().max(80).optional() }) }, async ({ req, params, body }) => {
    const order = await ownedOrder(svc, req, params.number, body.token);
    const open = await svc.db.payment.findMany({ where: { orderId: order.id, status: "PENDING" }, select: { id: true } });
    for (const p of open) await refreshPayment(svc, p.id).catch((err) => svc.logger.warn({ err }, "payment refresh failed"));
    return orderView(svc, order.id, req.ctx.locale);
  });

  r.get("/api/v1/orders/:number/invoices/:id", async (req, res) => {
    const params = numberParams.extend({ id: z.string().max(40) }).parse(req.params);
    const token = typeof req.query.token === "string" ? req.query.token : undefined;
    const order = await ownedOrder(svc, req, params.number, token);
    const inv = await svc.db.invoice.findFirst({ where: { id: params.id, orderId: order.id } });
    if (!inv) throw new HttpError(404, "not_found", "Invoice not found");
    res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:");
    res.type("html").send(await invoiceHtml(svc, inv.id));
  });

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/orders/:number/returns",
      summary: "Ask to return items of a paid order",
      tags: ["Orders"],
      limit: "checkout",
      params: numberParams,
      body: z.object({ token: z.string().max(80).optional(), reason: z.string().trim().min(3).max(1000), resolution: z.enum(["REFUND", "EXCHANGE", "REPAIR"]).default("REFUND"), items: z.array(z.object({ orderItemId: z.string().max(40), quantity: z.number().int().min(1).max(99) })).min(1).max(30) }),
      status: 201,
    },
    async ({ req, params, body }) => {
      const order = await ownedOrder(svc, req, params.number, body.token);
      if (!order.paidAt || ["CANCELLED", "REFUNDED", "PENDING_PAYMENT"].includes(order.status)) throw new HttpError(409, "not_returnable", "This order cannot be returned");
      const cfg = await getSetting(svc.db, "checkout");
      const since = order.completedAt ?? order.paidAt;
      if (svc.now().getTime() - since.getTime() > cfg.returnDays * 86_400_000) throw new HttpError(409, "return_window_closed", `Returns are accepted within ${cfg.returnDays} days`);
      const items = await svc.db.orderItem.findMany({ where: { orderId: order.id } });
      const open = await svc.db.returnItem.findMany({ where: { orderItem: { orderId: order.id }, returnReq: { status: { in: ["REQUESTED", "APPROVED", "RECEIVED"] } } } });
      for (const it of body.items) {
        const item = items.find((i) => i.id === it.orderItemId);
        const pending = open.filter((o) => o.orderItemId === it.orderItemId).reduce((n, o) => n + o.quantity, 0);
        if (!item || it.quantity > item.quantity - item.returnedQty - pending) throw new HttpError(400, "bad_quantity", "More items than can be returned");
      }
      const ret = await svc.db.$transaction(async (tx) =>
        tx.returnRequest.create({
          data: {
            number: await nextNumber(tx, "return"),
            orderId: order.id,
            customerId: order.customerId,
            reason: body.reason,
            resolution: body.resolution,
            items: { create: body.items.map((it) => ({ orderItemId: it.orderItemId, quantity: it.quantity, variantId: items.find((i) => i.id === it.orderItemId)!.variantId })) },
          },
        }),
      );
      return { number: ret.number, status: ret.status };
    },
  );

  // Provider messages (server to server). Bodies are kept raw for signature checks.
  r.post("/api/v1/payments/webhooks/:code", async (req, res) => {
    const out = await handleProviderMessage(svc, String(req.params.code), {
      headers: new Headers(Object.entries(req.headers).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : Array.isArray(v) ? [[k, v.join(", ")]] : [])) as [string, string][]),
      rawBody: req.rawBody?.toString("utf8") ?? "",
      query: new URLSearchParams(req.url.split("?")[1] ?? ""),
    });
    res.status(out.status).json({ ok: out.status < 300 });
  });

  // Providers that send the shopper back with a form post (Tranzila): read it like a message, then go to the order page.
  const back = async (req: Request, res: import("express").Response) => {
    const code = String(req.params.code);
    let number: string | undefined;
    try {
      const out = await handleProviderMessage(svc, code, {
        headers: new Headers(),
        rawBody: req.rawBody?.toString("utf8") ?? (req.body && typeof req.body === "object" ? new URLSearchParams(req.body as Record<string, string>).toString() : ""),
        query: new URLSearchParams(req.url.split("?")[1] ?? ""),
      });
      number = out.orderNumber;
    } catch (err) {
      svc.logger.warn({ err }, "payment return could not be read");
    }
    const web = svc.env.PUBLIC_WEB_URL.replace(/\/$/, "");
    res.redirect(303, number ? `${web}/${req.ctx.locale}/checkout/complete?order=${encodeURIComponent(number)}` : `${web}/${req.ctx.locale}/account`);
  };
  r.get("/api/v1/payments/return/:code", back);
  r.post("/api/v1/payments/return/:code", back);

  // The development test page posts its result here; it becomes a signed message like a real provider's.
  route(
    r,
    svc,
    { method: "post", path: "/api/v1/payments/sandbox/:id", summary: "Development only: finish a test payment", tags: ["Payments"], params: z.object({ id: z.string().max(40) }), body: z.object({ outcome: z.enum(["captured", "failed"]) }) },
    async ({ params, body }) => {
      if (!svc.payments.get("sandbox")) throw new HttpError(404, "not_found", "Not available");
      const p = await svc.db.payment.findUnique({ where: { id: params.id }, include: { order: { select: { number: true } } } });
      if (!p || p.provider !== "SANDBOX") throw new HttpError(404, "not_found", "Payment not found");
      const raw = JSON.stringify({ id: `sbx_evt_${p.id}_${body.outcome}`, paymentId: p.id, outcome: body.outcome, amountMinor: p.amountMinor, currency: "ILS" });
      const out = await handleProviderMessage(svc, "sandbox", { headers: new Headers({ "x-sandbox-signature": signSandbox(svc.env.appSecret, raw) }), rawBody: raw, query: new URLSearchParams() });
      return { status: out.result?.status ?? "pending", orderNumber: p.order?.number ?? null };
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/payments/sandbox/:id", summary: "Development only: the amount of a test payment", tags: ["Payments"], params: z.object({ id: z.string().max(40) }) }, async ({ params }) => {
    if (!svc.payments.get("sandbox")) throw new HttpError(404, "not_found", "Not available");
    const p = await svc.db.payment.findUnique({ where: { id: params.id }, include: { order: { select: { number: true } } } });
    if (!p || p.provider !== "SANDBOX") throw new HttpError(404, "not_found", "Payment not found");
    return { amountMinor: p.amountMinor, status: p.status, orderNumber: p.order?.number ?? null };
  });


  return r;
}
