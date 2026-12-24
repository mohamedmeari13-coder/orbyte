import { Router } from "express";
import { z } from "zod";
import { addressSchema, emailSchema, localeSchema, passwordSchema, phoneSchema, pickText, REPAIR_STATUS_LABELS, ORDER_STATUS_LABELS, type LocalizedText, type OrderStatus, type RepairStatus } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { hashPassword, randomToken, sha256, verifyPassword } from "../../lib/crypto";
import { HttpError } from "../../lib/errors";
import { idParams, ok, route } from "../../lib/http";
import { createSession, endSession } from "../../lib/sessions";
import { mergeGuestCart } from "../checkout/cart";
import { queueMessage } from "../notifications/outbox";
import { loadCards } from "../catalog/service";

/** Customer accounts: sign-up, sign-in, password reset, profile, addresses, orders, points, repairs. */
export function accountRoutes(svc: Services) {
  const r = Router();

  const me = async (customerId: string) => {
    const c = await svc.db.customer.findUniqueOrThrow({ where: { id: customerId }, include: { addresses: { orderBy: { createdAt: "asc" } } } });
    return {
      id: c.id,
      name: c.name,
      email: c.email,
      phone: c.phone,
      locale: c.locale,
      loyaltyPoints: c.loyaltyPoints,
      optIn: { email: c.emailOptIn, sms: c.smsOptIn, whatsapp: c.whatsappOptIn },
      companyName: c.companyName,
      companyNumber: c.companyNumber,
      addresses: c.addresses.map((a) => ({ id: a.id, label: a.label, address: a.address, isDefault: a.isDefault })),
    };
  };

  route(r, svc, { method: "get", path: "/api/v1/account", summary: "The signed-in customer", tags: ["Account"] }, async ({ req }) => (req.ctx.customer ? { customer: await me(req.ctx.customer.customerId) } : { customer: null }));

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/account/register",
      summary: "Create a customer account",
      tags: ["Account"],
      limit: "auth",
      body: z.object({ name: z.string().trim().min(2).max(100), email: emailSchema, phone: phoneSchema.optional(), password: passwordSchema, locale: localeSchema.optional(), optIn: z.object({ email: z.boolean(), sms: z.boolean(), whatsapp: z.boolean() }).partial().optional() }),
      status: 201,
    },
    async ({ req, res, body }) => {
      const email = body.email.toLowerCase();
      if (await svc.db.user.findUnique({ where: { email } })) throw new HttpError(409, "email_taken", "An account with this email already exists. Sign in or reset the password.");
      const passwordHash = await hashPassword(body.password);
      const now = svc.now();
      const opt = body.optIn ?? {};
      const user = await svc.db.$transaction(async (tx) => {
        const u = await tx.user.create({ data: { email, name: body.name, phone: body.phone, passwordHash, locale: body.locale ?? req.ctx.locale } });
        // Earlier guest orders with the same email or phone join the new account.
        const existing = (await tx.customer.findUnique({ where: { email } })) ?? (body.phone ? await tx.customer.findUnique({ where: { phone: body.phone } }) : null);
        const consent = opt.email || opt.sms || opt.whatsapp ? { consentAt: now } : {};
        if (existing && !existing.userId) await tx.customer.update({ where: { id: existing.id }, data: { userId: u.id, name: body.name, emailOptIn: Boolean(opt.email) || existing.emailOptIn, smsOptIn: Boolean(opt.sms) || existing.smsOptIn, whatsappOptIn: Boolean(opt.whatsapp) || existing.whatsappOptIn, ...consent } });
        else await tx.customer.create({ data: { userId: u.id, name: body.name, email, phone: existing ? undefined : body.phone, locale: body.locale ?? req.ctx.locale, emailOptIn: Boolean(opt.email), smsOptIn: Boolean(opt.sms), whatsappOptIn: Boolean(opt.whatsapp), ...consent } });
        return u;
      });
      await createSession(svc, req, res, user.id, "CUSTOMER");
      const customer = await svc.db.customer.findUniqueOrThrow({ where: { userId: user.id } });
      await mergeGuestCart(svc.db, req.ctx.guestToken, customer.id);
      return { customer: await me(customer.id) };
    },
  );

  route(r, svc, { method: "post", path: "/api/v1/account/login", summary: "Sign in", tags: ["Account"], limit: "auth", body: z.object({ email: z.string().max(200), password: z.string().max(200) }) }, async ({ req, res, body }) => {
    const user = await svc.db.user.findUnique({ where: { email: body.email.trim().toLowerCase() }, include: { customer: true } });
    const now = svc.now();
    if (user?.lockedUntil && user.lockedUntil > now) throw new HttpError(429, "locked", "Too many attempts. Try again in a few minutes.");
    const valid = await verifyPassword(body.password, user?.kind === "CUSTOMER" ? user.passwordHash : null);
    if (!user || !valid || user.kind !== "CUSTOMER" || !user.isActive || !user.customer) {
      if (user) {
        const failed = user.failedLogins + 1;
        await svc.db.user.update({ where: { id: user.id }, data: { failedLogins: failed, lockedUntil: failed >= 8 ? new Date(now.getTime() + 15 * 60_000) : null } });
      }
      throw new HttpError(401, "bad_credentials", "Wrong email or password");
    }
    await svc.db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: now } });
    await createSession(svc, req, res, user.id, "CUSTOMER");
    await mergeGuestCart(svc.db, req.ctx.guestToken, user.customer.id);
    return { customer: await me(user.customer.id) };
  });

  route(r, svc, { method: "post", path: "/api/v1/account/logout", summary: "Sign out", tags: ["Account"] }, async ({ req, res }) => {
    await endSession(svc, req, res, "CUSTOMER");
    return ok;
  });

  route(r, svc, { method: "post", path: "/api/v1/account/password/forgot", summary: "Email a password reset link", tags: ["Account"], limit: "auth", body: z.object({ email: z.string().max(200) }) }, async ({ req, body }) => {
    const user = await svc.db.user.findUnique({ where: { email: body.email.trim().toLowerCase() } });
    if (user && user.kind === "CUSTOMER" && user.isActive) {
      const token = randomToken(32);
      await svc.db.passwordReset.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(svc.now().getTime() + 30 * 60_000) } });
      await queueMessage(svc.db, { channel: "EMAIL", to: user.email, template: "password_reset", locale: req.ctx.locale, payload: { url: `${svc.env.PUBLIC_WEB_URL}/${req.ctx.locale}/account/reset?token=${token}` } });
    }
    // Same answer whether or not the email exists.
    return ok;
  });

  route(r, svc, { method: "post", path: "/api/v1/account/password/reset", summary: "Choose a new password with the emailed link", tags: ["Account"], limit: "auth", body: z.object({ token: z.string().max(100), password: passwordSchema }) }, async ({ body }) => {
    const reset = await svc.db.passwordReset.findUnique({ where: { tokenHash: sha256(body.token) } });
    if (!reset || reset.usedAt || reset.expiresAt < svc.now()) throw new HttpError(400, "bad_token", "This link has expired. Ask for a new one.");
    const passwordHash = await hashPassword(body.password);
    await svc.db.$transaction([
      svc.db.passwordReset.update({ where: { id: reset.id }, data: { usedAt: svc.now() } }),
      svc.db.user.update({ where: { id: reset.userId }, data: { passwordHash, failedLogins: 0, lockedUntil: null } }),
      svc.db.session.updateMany({ where: { userId: reset.userId, revokedAt: null }, data: { revokedAt: svc.now() } }),
    ]);
    return ok;
  });

  route(
    r,
    svc,
    { method: "patch", path: "/api/v1/account", summary: "Update profile and message preferences", tags: ["Account"], access: "customer", body: z.object({ name: z.string().trim().min(2).max(100).optional(), phone: phoneSchema.optional(), locale: localeSchema.optional(), companyName: z.string().trim().max(120).optional(), companyNumber: z.string().regex(/^\d{8,9}$/).optional().or(z.literal("")), optIn: z.object({ email: z.boolean(), sms: z.boolean(), whatsapp: z.boolean() }).partial().optional() }) },
    async ({ req, body }) => {
      const id = req.ctx.customer!.customerId;
      const grant = body.optIn ? { ...(body.optIn.email !== undefined ? { emailOptIn: body.optIn.email } : {}), ...(body.optIn.sms !== undefined ? { smsOptIn: body.optIn.sms } : {}), ...(body.optIn.whatsapp !== undefined ? { whatsappOptIn: body.optIn.whatsapp } : {}), consentAt: svc.now() } : {};
      await svc.db.customer.update({ where: { id }, data: { name: body.name, phone: body.phone, locale: body.locale, companyName: body.companyName, companyNumber: body.companyNumber || null, ...grant } });
      if (body.name || body.locale) await svc.db.user.update({ where: { id: req.ctx.customer!.id }, data: { name: body.name, locale: body.locale } });
      return { customer: await me(id) };
    },
  );

  route(r, svc, { method: "post", path: "/api/v1/account/addresses", summary: "Save an address", tags: ["Account"], access: "customer", body: z.object({ label: z.string().max(40).optional(), address: addressSchema, isDefault: z.boolean().default(false) }), status: 201 }, async ({ req, body }) => {
    const customerId = req.ctx.customer!.customerId;
    if ((await svc.db.customerAddress.count({ where: { customerId } })) >= 10) throw new HttpError(409, "too_many", "Up to 10 addresses");
    if (body.isDefault) await svc.db.customerAddress.updateMany({ where: { customerId }, data: { isDefault: false } });
    await svc.db.customerAddress.create({ data: { customerId, label: body.label, address: body.address as never, isDefault: body.isDefault } });
    return { customer: await me(customerId) };
  });

  route(r, svc, { method: "delete", path: "/api/v1/account/addresses/:id", summary: "Delete an address", tags: ["Account"], access: "customer", params: idParams }, async ({ req, params }) => {
    await svc.db.customerAddress.deleteMany({ where: { id: params.id, customerId: req.ctx.customer!.customerId } });
    return { customer: await me(req.ctx.customer!.customerId) };
  });

  route(r, svc, { method: "get", path: "/api/v1/account/orders", summary: "My orders", tags: ["Account"], access: "customer" }, async ({ req }) => {
    const orders = await svc.db.order.findMany({ where: { customerId: req.ctx.customer!.customerId }, orderBy: { placedAt: "desc" }, take: 100, include: { _count: { select: { items: true } } } });
    return orders.map((o) => ({ number: o.number, status: o.status, statusLabel: pickText(ORDER_STATUS_LABELS[o.status as OrderStatus], req.ctx.locale), placedAt: o.placedAt.toISOString(), totalMinor: o.totalMinor, items: o._count.items, fulfillment: o.fulfillment }));
  });

  route(r, svc, { method: "get", path: "/api/v1/account/points", summary: "My loyalty points and their history", tags: ["Account"], access: "customer" }, async ({ req }) => {
    const id = req.ctx.customer!.customerId;
    const [c, rows] = await Promise.all([svc.db.customer.findUniqueOrThrow({ where: { id } }), svc.db.loyaltyTransaction.findMany({ where: { customerId: id }, orderBy: { createdAt: "desc" }, take: 100 })]);
    return { balance: c.loyaltyPoints, history: rows.map((t) => ({ points: t.points, kind: t.kind, at: t.createdAt.toISOString(), expiresAt: t.expiresAt?.toISOString() ?? null, note: t.note })) };
  });

  route(r, svc, { method: "get", path: "/api/v1/account/repairs", summary: "My repairs and warranties", tags: ["Account"], access: "customer" }, async ({ req }) => {
    const id = req.ctx.customer!.customerId;
    const [repairs, warranties] = await Promise.all([
      svc.db.repairTicket.findMany({ where: { customerId: id }, orderBy: { createdAt: "desc" }, take: 50 }),
      svc.db.warranty.findMany({ where: { customerId: id, voidedAt: null }, orderBy: { endsAt: "desc" }, take: 100 }),
    ]);
    const now = svc.now();
    return {
      repairs: repairs.map((t) => ({ number: t.number, code: t.publicCode, device: `${t.brand} ${t.model}`.trim(), status: t.status, statusLabel: pickText(REPAIR_STATUS_LABELS[t.status as RepairStatus], req.ctx.locale), createdAt: t.createdAt.toISOString() })),
      warranties: warranties.map((w) => ({ product: pickText(w.productName as LocalizedText, req.ctx.locale), kind: w.kind, serial: w.serial, imei: w.imei ? `•••${w.imei.slice(-4)}` : null, startsAt: w.startsAt.toISOString(), endsAt: w.endsAt.toISOString(), active: w.endsAt > now })),
    };
  });

  route(r, svc, { method: "get", path: "/api/v1/account/builds", summary: "My saved PC builds", tags: ["Account"] }, async ({ req }) => {
    const where = req.ctx.customer ? { customerId: req.ctx.customer.customerId } : req.ctx.guestToken ? { guestToken: req.ctx.guestToken } : null;
    if (!where) return [];
    const builds = await svc.db.pcBuild.findMany({ where, orderBy: { updatedAt: "desc" }, take: 50, include: { items: { select: { variant: { select: { productId: true } } } } } });
    const ids = [...new Set(builds.flatMap((b) => b.items.map((i) => i.variant.productId)))].slice(0, 60);
    const cards = await loadCards(svc, ids, req.ctx.locale);
    return builds.map((b) => ({ shareCode: b.shareCode, name: b.name, totalMinor: b.totalMinor, compatible: b.compatible, loadW: b.loadW, updatedAt: b.updatedAt.toISOString(), images: b.items.map((i) => cards.find((c) => c.id === i.variant.productId)?.image).filter(Boolean).slice(0, 4) }));
  });

  return r;
}
