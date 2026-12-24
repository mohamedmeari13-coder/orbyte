import { Router, type Request } from "express";
import { z } from "zod";
import { isLocale, type Locale } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { route } from "../../lib/http";
import { sendPage } from "../newsletter/page";
import { handleProviderMessage } from "./service";
import type { WebhookRequest } from "./types";

const provider = z.object({ provider: z.string().regex(/^[a-z]{2,20}$/) });

/** The exact message the provider sent: headers, raw bytes (for signatures) and the address's query. */
function messageOf(req: Request): WebhookRequest {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (v === undefined) continue;
    headers.set(k, Array.isArray(v) ? v.join(", ") : v);
  }
  const at = req.originalUrl.indexOf("?");
  return { headers, rawBody: req.rawBody?.toString("utf8") ?? "", query: new URLSearchParams(at >= 0 ? req.originalUrl.slice(at + 1) : "") };
}

/**
 * Messages from the payment companies. The webhook is how a payment is confirmed: server to server,
 * signed or carrying the secret key from the address we gave, and each event is applied once. The
 * return address is where some providers send the shopper's browser back; it checks the payment
 * the same way and then shows the order's confirmation page.
 */
export function paymentRoutes(svc: Services) {
  const r = Router();

  for (const method of ["post", "get"] as const) {
    route(
      r,
      svc,
      { method, path: "/api/v1/payments/webhooks/:provider", summary: "Payment provider notification (verified, applied once)", tags: ["Payments"], webhook: true, params: provider },
      async ({ req, res, params }) => {
        const out = await handleProviderMessage(svc, params.provider, messageOf(req));
        res.status(out.status).type("text/plain").send(out.status === 200 ? "OK" : "ERROR");
      },
    );

    route(
      r,
      svc,
      { method, path: "/api/v1/payments/return/:provider", summary: "The shopper's browser coming back from the payment page", tags: ["Payments"], webhook: true, params: provider },
      async ({ req, res, params }) => {
        const web = svc.env.PUBLIC_WEB_URL.replace(/\/$/, "");
        let target = `${web}/`;
        try {
          const out = await handleProviderMessage(svc, params.provider, messageOf(req));
          if (out.orderNumber) {
            const order = await svc.db.order.findUnique({ where: { number: out.orderNumber }, select: { locale: true } });
            const locale: Locale = order && isLocale(order.locale) ? order.locale : "ar";
            const failed = out.result?.status === "failed" ? "&failed=1" : "";
            target = `${web}/${locale}/checkout/complete?order=${encodeURIComponent(out.orderNumber)}${failed}`;
          }
        } catch (err) {
          // The webhook and the confirmation page's own check will still settle the payment.
          svc.logger.warn({ err, provider: params.provider }, "payment return could not be processed");
        }
        res.redirect(303, target);
      },
    );
  }

  return r;
}

/** One-click unsubscribe from marketing messages (the link in every marketing email). */
export function unsubscribeRoutes(svc: Services) {
  const r = Router();
  const token = z.object({ token: z.string().regex(/^[a-z0-9]{10,40}$/i) });
  const localeOf = (v: string | undefined, fallback: Locale): Locale => (v && isLocale(v) ? v : fallback);

  // Opening the link shows a button (link checkers in mail systems open links without asking).
  route(r, svc, { method: "get", path: "/api/v1/unsubscribe/:token", summary: "Unsubscribe page", tags: ["Account"], params: token }, async ({ req, res, params }) => {
    const c = await svc.db.customer.findUnique({ where: { unsubscribeToken: params.token }, select: { id: true, locale: true } });
    if (!c) return sendPage(res, 404, req.ctx.locale, "unsubBad");
    sendPage(res, 200, localeOf(c.locale, req.ctx.locale), "unsubAsk", "unsubButton");
  });

  // The button above, and mail apps' one-click unsubscribe (RFC 8058), post here.
  route(r, svc, { method: "post", path: "/api/v1/unsubscribe/:token", summary: "Unsubscribe from marketing messages", tags: ["Account"], webhook: true, params: token }, async ({ req, res, params }) => {
    const c = await svc.db.customer.findUnique({ where: { unsubscribeToken: params.token }, select: { id: true, locale: true } });
    if (!c) return sendPage(res, 404, req.ctx.locale, "unsubBad");
    await svc.db.customer.update({ where: { id: c.id }, data: { emailOptIn: false, smsOptIn: false, whatsappOptIn: false } });
    sendPage(res, 200, localeOf(c.locale, req.ctx.locale), "unsubDone");
  });

  return r;
}
