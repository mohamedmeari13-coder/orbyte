import { Router } from "express";
import { z } from "zod";
import { emailSchema, isLocale, type Locale } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { hmac, safeEqual } from "../../lib/crypto";
import { route } from "../../lib/http";
import { queueMessage } from "../notifications/outbox";
import { sendPage } from "./page";

/*
 * Newsletter sign-up with confirmation (double opt-in): the form only sends an email; consent is
 * recorded when the person confirms from their inbox. The link is signed and expires after 3 days,
 * so no table of pending sign-ups is needed. The answer is the same whether or not the address is
 * already subscribed, so the form cannot be used to find out who is a customer.
 */
const DAYS = 3;

function sign(secret: string, email: string, locale: Locale, exp: number) {
  return hmac(secret, `newsletter|${email}|${locale}|${exp}`, "base64url");
}

export function newsletterToken(secret: string, email: string, locale: Locale, now: Date): string {
  const exp = Math.floor(now.getTime() / 1000) + DAYS * 86_400;
  return `${Buffer.from(email).toString("base64url")}.${locale}.${exp}.${sign(secret, email, locale, exp)}`;
}

function readToken(secret: string, token: string, now: Date): { email: string; locale: Locale } | null {
  const [e, locale, expRaw, sig] = token.split(".");
  if (!e || !locale || !expRaw || !sig || !isLocale(locale)) return null;
  const exp = Number(expRaw);
  const email = Buffer.from(e, "base64url").toString();
  if (!Number.isFinite(exp) || exp * 1000 < now.getTime()) return null;
  return safeEqual(sig, sign(secret, email, locale, exp)) ? { email, locale } : null;
}

export function newsletterRoutes(svc: Services) {
  const r = Router();
  const T = ["Newsletter"];

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/newsletter", summary: "Sign up for deals and launches (sends a confirmation email)", tags: T, limit: "forms", body: z.object({ email: emailSchema, consent: z.literal(true) }) },
    async ({ req, body }) => {
      const email = body.email.toLowerCase();
      const existing = await svc.db.customer.findUnique({ where: { email }, select: { emailOptIn: true } });
      if (!existing?.emailOptIn) {
        const token = newsletterToken(svc.env.appSecret, email, req.ctx.locale, svc.now());
        await queueMessage(svc.db, { channel: "EMAIL", to: email, template: "newsletter_confirm", locale: req.ctx.locale, payload: { url: `${svc.env.PUBLIC_WEB_URL}/api/v1/newsletter/confirm/${token}` } });
      }
      return { ok: true };
    },
  );

  const tokenParam = z.object({ token: z.string().regex(/^[A-Za-z0-9_.-]{20,600}$/) });

  // Opening the link shows a button: mail systems open links on their own to check them.
  route(r, svc, { method: "get", path: "/api/v1/newsletter/confirm/:token", summary: "Confirmation page", tags: T, params: tokenParam }, async ({ req, res, params }) => {
    const found = readToken(svc.env.appSecret, params.token, svc.now());
    if (!found) return sendPage(res, 400, req.ctx.locale, "badLink");
    sendPage(res, 200, found.locale, "confirmAsk", "confirmButton");
  });

  route(r, svc, { method: "post", path: "/api/v1/newsletter/confirm/:token", summary: "Confirm the subscription", tags: T, webhook: true, params: tokenParam }, async ({ req, res, params }) => {
    const found = readToken(svc.env.appSecret, params.token, svc.now());
    if (!found) return sendPage(res, 400, req.ctx.locale, "badLink");
    const now = svc.now();
    const c = await svc.db.customer.findUnique({ where: { email: found.email } });
    if (c) {
      if (!c.emailOptIn) await svc.db.customer.update({ where: { id: c.id }, data: { emailOptIn: true, consentAt: now } });
    } else {
      await svc.db.customer.create({ data: { name: "", email: found.email, locale: found.locale, emailOptIn: true, consentAt: now, source: "NEWSLETTER" } });
    }
    sendPage(res, 200, found.locale, "confirmed");
  });

  return r;
}
