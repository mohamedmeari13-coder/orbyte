import nodemailer, { type Transporter } from "nodemailer";
import { pickText, type LocalizedText } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import type { Db, Tx } from "../../lib/db";
import { getSetting } from "../../lib/settings";
import { render, type TemplateName } from "./templates";

/**
 * Messages are written to the outbox table inside the same transaction as the change that causes
 * them, then sent by the worker. Without a provider configured, development keeps them in the
 * outbox (readable in the admin) and production marks them SKIPPED, so the owner sees which
 * channel is not connected yet. Nothing is ever reported as delivered when it was not.
 */
export type Channel = "EMAIL" | "SMS" | "WHATSAPP";

export async function queueMessage(
  db: Db | Tx,
  msg: { channel: Channel; to: string; template: TemplateName; locale: string; payload: Record<string, unknown>; customerId?: string | null; sendAfter?: Date },
) {
  return db.outboxMessage.create({
    data: {
      channel: msg.channel,
      to: msg.to,
      template: msg.template,
      locale: msg.locale,
      payload: msg.payload as never,
      customerId: msg.customerId ?? null,
      sendAfter: msg.sendAfter ?? new Date(),
    },
  });
}

/**
 * Queues a message about the customer's own order or repair: by email, and by SMS or WhatsApp when
 * the customer chose them. A customer who left only a phone number (a walk-in repair) gets these
 * service messages by SMS. Marketing never goes through here: campaigns check consent themselves.
 */
export async function notifyCustomer(
  db: Db | Tx,
  to: { email?: string | null; phone?: string | null; locale: string; customerId?: string | null; smsOptIn?: boolean; whatsappOptIn?: boolean },
  template: TemplateName,
  payload: Record<string, unknown>,
) {
  if (to.email) await queueMessage(db, { channel: "EMAIL", to: to.email, template, locale: to.locale, payload, customerId: to.customerId });
  if (to.phone && (to.smsOptIn || !to.email)) await queueMessage(db, { channel: "SMS", to: to.phone, template, locale: to.locale, payload, customerId: to.customerId });
  if (to.phone && to.whatsappOptIn) await queueMessage(db, { channel: "WHATSAPP", to: to.phone, template, locale: to.locale, payload, customerId: to.customerId });
}

let transporter: Transporter | null = null;
type Result = "sent" | "dev" | "skipped";

async function sendEmail(svc: Services, to: string, subject: string, text: string, html: string): Promise<Result> {
  if (!svc.env.SMTP_URL) return svc.env.isProduction ? "skipped" : "dev";
  transporter ??= nodemailer.createTransport(svc.env.SMTP_URL);
  await transporter.sendMail({ from: svc.env.MAIL_FROM, to, subject, text, html });
  return "sent";
}

async function sendSms(svc: Services, to: string, text: string): Promise<Result> {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from } = svc.env;
  if (!sid || !token || !from) return svc.env.isProduction ? "skipped" : "dev";
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: to, From: from, Body: text.slice(0, 1200) }).toString(),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Twilio refused the message (${res.status})`);
  return "sent";
}

/**
 * WhatsApp Business (Cloud API). Messages a business starts must use a template approved by Meta,
 * so each of our templates maps to an approved template of the same name ("orbyte_<name>") with
 * one body parameter: the message text. Until those templates are approved, sends fail visibly.
 */
async function sendWhatsapp(svc: Services, to: string, template: string, locale: string, text: string): Promise<Result> {
  const { WHATSAPP_TOKEN: token, WHATSAPP_PHONE_NUMBER_ID: phoneId } = svc.env;
  if (!token || !phoneId) return svc.env.isProduction ? "skipped" : "dev";
  const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: to.replace(/^\+/, ""),
      type: "template",
      template: { name: `orbyte_${template}`, language: { code: locale === "he" ? "he" : locale === "ar" ? "ar" : "en" }, components: [{ type: "body", parameters: [{ type: "text", text: text.slice(0, 1000) }] }] },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`WhatsApp refused the message (${res.status})`);
  return "sent";
}

export async function flushOutbox(svc: Services, limit = 25) {
  const due = await svc.db.outboxMessage.findMany({ where: { status: "PENDING", sendAfter: { lte: svc.now() } }, orderBy: { createdAt: "asc" }, take: limit });
  if (due.length === 0) return 0;
  const store = await getSetting(svc.db, "store");
  for (const m of due) {
    // Claim the message so two workers never send it twice.
    const claimed = await svc.db.outboxMessage.updateMany({ where: { id: m.id, status: "PENDING" }, data: { status: "SENDING", attempts: { increment: 1 } } });
    if (claimed.count === 0) continue;
    const storeName = pickText(store.name as LocalizedText, m.locale as "ar") || "Orbyte";
    try {
      const content = render(m.template as TemplateName, m.locale, m.payload as Record<string, unknown>, storeName);
      const result =
        m.channel === "SMS"
          ? await sendSms(svc, m.to, `${content.subject}\n${content.text}`)
          : m.channel === "WHATSAPP"
            ? await sendWhatsapp(svc, m.to, m.template, m.locale, content.text)
            : await sendEmail(svc, m.to, content.subject, content.text, content.html);
      await svc.db.outboxMessage.update({
        where: { id: m.id },
        data: {
          status: result === "skipped" ? "SKIPPED" : "SENT",
          subject: content.subject,
          body: content.text.slice(0, 4000),
          provider: result === "sent" ? (m.channel === "EMAIL" ? "smtp" : m.channel === "SMS" ? "twilio" : "whatsapp") : null,
          sentAt: result === "sent" ? svc.now() : null,
          error: result === "skipped" ? `No ${m.channel.toLowerCase()} provider is connected` : result === "dev" ? "Development: kept in the outbox, not delivered" : null,
        },
      });
    } catch (err) {
      const failed = m.attempts + 1 >= 5;
      await svc.db.outboxMessage.update({
        where: { id: m.id },
        data: { status: failed ? "FAILED" : "PENDING", error: String((err as Error).message).slice(0, 500), sendAfter: new Date(svc.now().getTime() + 2 ** (m.attempts + 1) * 30_000) },
      });
      svc.logger.warn({ err, outboxId: m.id }, "message send failed");
    }
  }
  return due.length;
}
