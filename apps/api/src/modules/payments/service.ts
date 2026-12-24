import { pickText, type Locale, type LocalizedText } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { randomToken, sha256 } from "../../lib/crypto";
import type { Tx } from "../../lib/db";
import { HttpError } from "../../lib/errors";
import { getSetting } from "../../lib/settings";
import { publishStock, StockEffects } from "../inventory/service";
import { markOrderPaid } from "../orders/service";
import type { ProviderCode } from "./currencies";
import { PROVIDER_ENUM } from "./registry";
import { ProviderError, type StartResult, type StoredPayment, type Verdict, type WebhookRequest } from "./types";

/**
 * Online card payments. The customer always pays on the provider's own page, so card numbers never
 * reach this server. A payment is believed only from a signed message or from a direct
 * server-to-server question to the provider, and only when the amount, currency and reference match.
 */

const CODE_OF: Record<string, ProviderCode> = Object.fromEntries(Object.entries(PROVIDER_ENUM).map(([code, e]) => [e, code as ProviderCode]));

type PaymentRow = Awaited<ReturnType<Services["db"]["payment"]["findUniqueOrThrow"]>>;

function stored(p: PaymentRow): StoredPayment {
  const data = (p.providerData ?? {}) as Record<string, unknown>;
  return {
    id: p.id,
    environment: p.environment === "live" ? "live" : "test",
    providerPaymentId: p.providerRef,
    providerData: Object.fromEntries(Object.entries(data).filter(([, v]) => typeof v === "string")) as Record<string, string>,
    amountMinor: p.amountMinor,
    currency: "ILS",
    capturedMinor: p.status === "CAPTURED" || p.status === "PARTIALLY_REFUNDED" ? p.amountMinor - p.refundedMinor : 0,
    createdAt: p.createdAt,
  };
}

/** Starts a hosted payment for what is still owed on an order. */
export async function startPayment(svc: Services, input: { orderId: string; provider: string; locale: Locale }): Promise<StartResult & { paymentId: string }> {
  const adapter = svc.payments.get(input.provider);
  if (!adapter) throw new HttpError(400, "provider_unavailable", "This payment method is not available");
  const order = await svc.db.order.findUniqueOrThrow({ where: { id: input.orderId }, include: { items: true, deliveryZone: true } });
  if (order.status !== "PENDING_PAYMENT") throw new HttpError(409, "not_payable", "This order is not waiting for payment");
  if (order.expiresAt && order.expiresAt <= svc.now()) throw new HttpError(409, "expired", "The time to pay this order has run out");
  const due = order.totalMinor - order.giftCardMinor;
  if (due <= 0) throw new HttpError(409, "nothing_due", "Nothing is left to pay");
  const checkout = await getSetting(svc.db, "checkout");

  // Earlier unfinished attempts can no longer complete the order.
  await svc.db.payment.updateMany({ where: { orderId: order.id, status: "PENDING", provider: { notIn: ["GIFT_CARD"] } }, data: { status: "CANCELLED" } });
  const callbackKey = randomToken(24);
  const payment = await svc.db.payment.create({
    data: { orderId: order.id, provider: PROVIDER_ENUM[adapter.code as ProviderCode], amountMinor: due, environment: svc.payments.environment, callbackKeyHash: sha256(callbackKey) },
  });
  const hook = `p=${payment.id}&k=${encodeURIComponent(callbackKey)}`;
  const api = svc.env.API_PUBLIC_URL.replace(/\/$/, "");
  const web = svc.env.PUBLIC_WEB_URL.replace(/\/$/, "");
  const back = `${web}/${input.locale}/checkout/complete?order=${encodeURIComponent(order.number)}`;
  // Each line at what is really paid for it; with delivery they add up exactly to the amount due.
  const items = order.items.map((i) => ({ name: pickText(i.name as LocalizedText, input.locale), quantity: i.quantity, unitMinor: Math.round(i.totalMinor / i.quantity) }));
  try {
    const result = await adapter.start({
      paymentId: payment.id,
      idempotencyKey: payment.id,
      amountMinor: due,
      currency: "ILS",
      locale: input.locale,
      maxInstallments: checkout.maxInstallments,
      order: {
        number: order.number,
        email: order.email,
        phone: order.phone,
        customerName: order.name,
        items,
        deliveryMinor: order.shippingMinor,
        deliveryLabel: "Delivery",
        addedTaxMinor: 0,
        taxLabel: "VAT",
        address: null,
      },
      urls: {
        success: back,
        cancel: `${back}&cancelled=1`,
        failure: `${back}&failed=1`,
        webhook: `${api}/api/v1/payments/webhooks/${adapter.code}?${hook}`,
        returnHandler: `${api}/api/v1/payments/return/${adapter.code}?${hook}`,
      },
    });
    await svc.db.payment.update({
      where: { id: payment.id },
      data: { providerRef: result.providerPaymentId ?? null, providerData: (result.providerData ?? {}) as never },
    });
    return { ...result, paymentId: payment.id };
  } catch (err) {
    await svc.db.payment.update({ where: { id: payment.id }, data: { status: "FAILED", failureReason: (err as Error).message.slice(0, 300) } });
    if (err instanceof ProviderError) throw new HttpError(502, "provider_error", "The payment provider could not start the payment. Please try again.");
    throw err;
  }
}

export interface SettleResult {
  status: "captured" | "failed" | "pending" | "ignored" | "mismatch";
  orderId: string | null;
  refundNeeded?: boolean;
}

/** Applies what the provider said about a payment. Safe to call many times with the same answer. */
export async function settle(svc: Services, paymentId: string, verdict: Verdict, source: string): Promise<SettleResult> {
  const effects = new StockEffects();
  const result = await svc.db.$transaction(async (tx: Tx): Promise<SettleResult> => {
    await tx.$queryRaw`SELECT "id" FROM "Payment" WHERE "id" = ${paymentId} FOR UPDATE`;
    const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (verdict.reference && verdict.reference !== p.id && verdict.reference !== p.id.replace(/-/g, "")) return { status: "mismatch", orderId: p.orderId };
    if (p.status === "CAPTURED" || p.status === "REFUNDED" || p.status === "PARTIALLY_REFUNDED") return { status: "captured", orderId: p.orderId };
    if (verdict.status === "captured") {
      if (verdict.amountMinor !== p.amountMinor || (verdict.currency ?? "").toUpperCase() !== "ILS") {
        await tx.payment.update({ where: { id: p.id }, data: { failureReason: `Provider reported ${verdict.amountMinor ?? "?"} ${verdict.currency ?? "?"}, expected ${p.amountMinor} ILS (${source})` } });
        svc.logger.error({ paymentId, verdict: { amount: verdict.amountMinor, currency: verdict.currency } }, "payment amount mismatch");
        return { status: "mismatch", orderId: p.orderId };
      }
      await tx.payment.update({
        where: { id: p.id },
        data: {
          status: "CAPTURED",
          capturedAt: svc.now(),
          providerRef: p.providerRef ?? verdict.providerPaymentId ?? null,
          providerData: { ...((p.providerData ?? {}) as object), ...(verdict.providerData ?? {}) } as never,
          cardBrand: verdict.cardBrand?.slice(0, 40) ?? null,
          cardLast4: verdict.cardLast4 ?? null,
          installments: verdict.installments && verdict.installments <= 36 ? verdict.installments : null,
          failureReason: null,
        },
      });
      if (!p.orderId) return { status: "captured", orderId: null };
      const paid = await markOrderPaid(svc, tx, effects, p.orderId);
      return { status: "captured", orderId: p.orderId, refundNeeded: paid.refundNeeded };
    }
    if (verdict.status === "failed" || verdict.status === "cancelled") {
      if (p.status === "PENDING") {
        await tx.payment.update({ where: { id: p.id }, data: { status: verdict.status === "failed" ? "FAILED" : "CANCELLED", failureReason: [verdict.failureCode, verdict.failureMessage].filter(Boolean).join(": ").slice(0, 300) || null } });
      }
      return { status: "failed", orderId: p.orderId };
    }
    return { status: "pending", orderId: p.orderId };
  });
  await publishStock(svc, effects);
  if (result.status === "captured" && result.orderId) {
    const o = await svc.db.order.findUnique({ where: { id: result.orderId }, select: { number: true, status: true } });
    if (o?.status === "PAID") svc.events.publish({ type: "order.paid", orderId: result.orderId, number: o.number });
  }
  if (result.refundNeeded) {
    await refundPayment(svc, paymentId, null, "Paid after the order expired and the stock was sold", null).catch((err) =>
      svc.logger.error({ err, paymentId }, "automatic refund of a late payment failed: refund it by hand"),
    );
  }
  return result;
}

/** A message from a provider (webhook, or the browser coming back from its page). */
export async function handleProviderMessage(svc: Services, code: string, request: WebhookRequest): Promise<{ status: number; result?: SettleResult; orderNumber?: string }> {
  const adapter = svc.payments.get(code);
  if (!adapter) return { status: 404 };
  const outcome = await adapter.parseWebhook(request);
  if (outcome.kind === "rejected") {
    svc.logger.warn({ provider: code, reason: outcome.reason }, "payment message rejected");
    return { status: outcome.status };
  }
  const provider = PROVIDER_ENUM[adapter.code as ProviderCode];
  const eventKey = `${code}:${outcome.eventId}`.slice(0, 300);
  let event = await svc.db.paymentEvent.findUnique({ where: { eventKey } });
  if (event?.processedAt) return { status: 200 };
  event ??= await svc.db.paymentEvent
    .create({ data: { provider, eventKey, type: outcome.eventType.slice(0, 80), verified: outcome.signatureValid, payload: outcome.payload as never } })
    .catch(async () => svc.db.paymentEvent.findUniqueOrThrow({ where: { eventKey } }));
  if (outcome.kind === "ignored") {
    await svc.db.paymentEvent.update({ where: { id: event.id }, data: { processedAt: svc.now() } });
    return { status: 200 };
  }
  const payment = outcome.paymentId
    ? await svc.db.payment.findUnique({ where: { id: outcome.paymentId } })
    : outcome.providerPaymentId
      ? await svc.db.payment.findUnique({ where: { provider_providerRef: { provider, providerRef: outcome.providerPaymentId } } })
      : null;
  if (!payment || payment.provider !== provider) {
    await svc.db.paymentEvent.update({ where: { id: event.id }, data: { error: "payment not found", processedAt: svc.now() } });
    return { status: 200 };
  }
  // Unsigned messages carry the secret from the callback address we gave the provider.
  if (outcome.callbackKey !== undefined && (!payment.callbackKeyHash || sha256(outcome.callbackKey) !== payment.callbackKeyHash)) {
    await svc.db.paymentEvent.update({ where: { id: event.id }, data: { error: "wrong callback key", paymentId: payment.id, processedAt: svc.now() } });
    return { status: 401 };
  }
  try {
    let verdict = outcome.verdict;
    if (!verdict) {
      const adapterPayment = stored(payment);
      if (!adapterPayment.providerPaymentId && outcome.providerPaymentId) adapterPayment.providerPaymentId = outcome.providerPaymentId;
      verdict = await adapter.lookup(adapterPayment, outcome.lookupHint);
    }
    const result = await settle(svc, payment.id, verdict, `webhook:${outcome.eventType}`);
    if (result.status === "captured" && adapter.acknowledge) await adapter.acknowledge(stored(payment), verdict).catch((err) => svc.logger.warn({ err }, "payment acknowledgement failed"));
    await svc.db.paymentEvent.update({ where: { id: event.id }, data: { paymentId: payment.id, processedAt: svc.now(), error: result.status === "mismatch" ? "amount or reference mismatch" : null } });
    const order = payment.orderId ? await svc.db.order.findUnique({ where: { id: payment.orderId }, select: { number: true } }) : null;
    return { status: 200, result, orderNumber: order?.number };
  } catch (err) {
    await svc.db.paymentEvent.update({ where: { id: event.id }, data: { paymentId: payment.id, error: (err as Error).message.slice(0, 300) } });
    // A provider we could not reach: answer with an error so the provider sends the message again.
    if (err instanceof ProviderError && err.retryable) return { status: 503 };
    throw err;
  }
}

/** Asks the provider where an open payment stands (return page, expiry check, staff button). */
export async function refreshPayment(svc: Services, paymentId: string): Promise<SettleResult> {
  const p = await svc.db.payment.findUniqueOrThrow({ where: { id: paymentId } });
  if (p.status !== "PENDING") return { status: p.status === "CAPTURED" ? "captured" : "ignored", orderId: p.orderId };
  const code = CODE_OF[p.provider];
  const adapter = code ? svc.payments.get(code) : undefined;
  if (!adapter || code === "sandbox") return { status: "pending", orderId: p.orderId };
  let verdict = await adapter.lookup(stored(p));
  if (verdict.status === "approved" && adapter.capture) verdict = await adapter.capture(stored(p));
  const result = await settle(svc, p.id, verdict, "lookup");
  if (result.status === "captured" && adapter.acknowledge) await adapter.acknowledge(stored(p), verdict).catch(() => undefined);
  return result;
}

/**
 * Refunds a card payment, fully (amount null) or in part. The refund row is written before the
 * provider is asked, so a lost answer never leads to a second refund. Providers without a refund API
 * for this account give a MANUAL refund: the owner refunds in the provider's back office.
 */
export async function refundPayment(svc: Services, paymentId: string, amountMinor: number | null, reason: string, actorId: string | null, returnId?: string) {
  const p = await svc.db.payment.findUniqueOrThrow({ where: { id: paymentId } });
  if (p.status !== "CAPTURED" && p.status !== "PARTIALLY_REFUNDED") throw new HttpError(409, "not_refundable", "Only a captured payment can be refunded");
  const left = p.amountMinor - p.refundedMinor;
  const amount = amountMinor ?? left;
  if (amount <= 0 || amount > left) throw new HttpError(400, "bad_amount", `At most ${left} can be refunded`);

  const refund = await svc.db.$transaction(async (tx) => {
    const claimed = await tx.payment.updateMany({ where: { id: p.id, refundedMinor: p.refundedMinor }, data: { refundedMinor: { increment: amount }, status: amount === left ? "REFUNDED" : "PARTIALLY_REFUNDED" } });
    if (claimed.count === 0) throw new HttpError(409, "refund_in_progress", "Another refund changed this payment; reload and try again");
    return tx.refund.create({ data: { paymentId: p.id, amountMinor: amount, reason: reason.slice(0, 300), status: "PENDING", actorId, returnId } });
  });

  if (p.provider === "CASH" || p.provider === "CARD_TERMINAL" || p.provider === "STORE_CREDIT") {
    // Money handed back at the till or on the card terminal itself.
    return svc.db.refund.update({ where: { id: refund.id }, data: { status: p.provider === "CARD_TERMINAL" ? "MANUAL" : "SUCCEEDED" } });
  }
  if (p.provider === "GIFT_CARD" && p.giftCardId) {
    await svc.db.$transaction([
      svc.db.giftCard.update({ where: { id: p.giftCardId }, data: { balanceMinor: { increment: amount } } }),
      svc.db.giftCardTransaction.create({ data: { giftCardId: p.giftCardId, amountMinor: amount, kind: "REFUND", orderId: p.orderId, posSaleId: p.posSaleId, actorId } }),
    ]);
    return svc.db.refund.update({ where: { id: refund.id }, data: { status: "SUCCEEDED" } });
  }
  const code = CODE_OF[p.provider];
  const adapter = code ? svc.payments.get(code) : undefined;
  if (!adapter) return svc.db.refund.update({ where: { id: refund.id }, data: { status: "MANUAL" } });
  try {
    const r = await adapter.refund(stored(p), amount, refund.id);
    if (r.status === "failed") {
      await svc.db.$transaction([
        svc.db.payment.update({ where: { id: p.id }, data: { refundedMinor: { decrement: amount }, status: p.refundedMinor === 0 ? "CAPTURED" : "PARTIALLY_REFUNDED" } }),
        svc.db.refund.update({ where: { id: refund.id }, data: { status: "FAILED", reason: `${reason} | ${r.message}`.slice(0, 300) } }),
      ]);
      throw new HttpError(502, "refund_failed", `The provider refused the refund: ${r.message}`);
    }
    return svc.db.refund.update({
      where: { id: refund.id },
      data: { status: r.status === "manual" ? "MANUAL" : r.status === "pending" ? "PENDING" : "SUCCEEDED", providerRef: "providerRefundId" in r ? r.providerRefundId : null },
    });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    // We do not know whether the provider refunded: a person checks before anything is retried.
    await svc.db.refund.update({ where: { id: refund.id }, data: { status: "UNKNOWN", reason: `${reason} | ${(err as Error).message}`.slice(0, 300) } });
    throw new HttpError(502, "refund_unknown", "The provider did not answer. Check the refund in the provider's back office before trying again.");
  }
}
