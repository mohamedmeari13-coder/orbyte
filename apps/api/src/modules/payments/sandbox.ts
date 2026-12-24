import { hmac, safeEqual } from "../../lib/crypto";
import type { PaymentAdapter, Verdict } from "./types";

/**
 * A local test gateway for development and automated tests. It behaves like a hosted payment page:
 * the customer is sent to /sandbox-pay/<payment>, chooses "approve" or "decline", and the result
 * comes back as a signed message through the same code path as real providers. It never moves
 * money, and the API refuses to start with it in production.
 */
export const signSandbox = (secret: string, body: string) => hmac(`sandbox:${secret}`, body);

export function sandboxAdapter(opts: { secret: string; webUrl: string }): PaymentAdapter {
  return {
    code: "sandbox",
    async start(input) {
      return { kind: "redirect", url: `${opts.webUrl}/sandbox-pay/${input.paymentId}`, providerPaymentId: `sbx_${input.paymentId}` };
    },
    async lookup() {
      return { status: "pending" };
    },
    async parseWebhook({ headers, rawBody }) {
      const given = headers.get("x-sandbox-signature");
      if (!given || !safeEqual(given, signSandbox(opts.secret, rawBody))) return { kind: "rejected", status: 401, reason: "bad signature" };
      let body: { id: string; paymentId: string; outcome: "captured" | "failed"; amountMinor: number; currency: string; last4?: string };
      try {
        body = JSON.parse(rawBody);
      } catch {
        return { kind: "rejected", status: 400, reason: "not JSON" };
      }
      const verdict: Verdict = {
        status: body.outcome,
        reference: body.paymentId,
        amountMinor: body.amountMinor,
        currency: body.currency,
        method: "card",
        cardBrand: "TEST",
        cardLast4: body.last4 ?? "4242",
        providerData: { transactionId: body.id },
        ...(body.outcome === "failed" ? { failureCode: "declined", failureMessage: "Declined on the test page" } : {}),
      };
      return {
        kind: "event",
        eventId: body.id,
        eventType: `payment.${body.outcome}`,
        signatureValid: true,
        payload: { outcome: body.outcome, amountMinor: body.amountMinor },
        paymentId: body.paymentId,
        providerPaymentId: `sbx_${body.paymentId}`,
        verdict,
      };
    },
    async refund(_payment, _amount, key) {
      return { status: "succeeded", providerRefundId: `sbx_refund_${key.slice(0, 16)}` };
    },
  };
}
