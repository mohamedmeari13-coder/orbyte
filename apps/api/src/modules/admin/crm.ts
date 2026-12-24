import { Router } from "express";
import { z } from "zod";
import { localizedText, pickText, requiredLocalizedText, type Locale, type LocalizedText } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import type { Db } from "../../lib/db";
import { audit } from "../../lib/audit";
import { badRequest, conflict, notFound } from "../../lib/errors";
import { idParams, ok, route } from "../../lib/http";
import { loadCards } from "../catalog/service";
import { queueMessage } from "../notifications/outbox";

const T = ["Admin: customers"];

/** Segment rules, evaluated on demand. Every rule is optional; all given rules must hold. */
export const segmentRules = z.object({
  minSpentMinor: z.number().int().min(0).optional(),
  maxSpentMinor: z.number().int().min(0).optional(),
  minOrders: z.number().int().min(0).optional(),
  boughtWithinDays: z.number().int().min(1).max(3650).optional(),
  notBoughtForDays: z.number().int().min(1).max(3650).optional(),
  tagsAny: z.array(z.string().max(40)).max(20).optional(),
  sources: z.array(z.enum(["ONLINE", "POS", "REPAIR", "IMPORT"])).max(4).optional(),
  hasRepairs: z.boolean().optional(),
  boughtCategoryIds: z.array(z.string().max(40)).max(20).optional(),
  locales: z.array(z.enum(["ar", "he", "en"])).max(3).optional(),
  minPoints: z.number().int().min(0).optional(),
  includeDemo: z.boolean().optional(),
});
export type SegmentRules = z.infer<typeof segmentRules>;

export function segmentWhere(rules: SegmentRules, now: Date) {
  const day = 86_400_000;
  return {
    ...(rules.includeDemo ? {} : { isDemo: false }),
    totalSpentMinor: { gte: rules.minSpentMinor, lte: rules.maxSpentMinor },
    orderCount: { gte: rules.minOrders },
    ...(rules.boughtWithinDays ? { lastPurchaseAt: { gte: new Date(now.getTime() - rules.boughtWithinDays * day) } } : {}),
    ...(rules.notBoughtForDays ? { lastPurchaseAt: { lt: new Date(now.getTime() - rules.notBoughtForDays * day) } } : {}),
    ...(rules.tagsAny?.length ? { tags: { hasSome: rules.tagsAny } } : {}),
    ...(rules.sources?.length ? { source: { in: rules.sources } } : {}),
    ...(rules.hasRepairs === undefined ? {} : rules.hasRepairs ? { repairs: { some: {} } } : { repairs: { none: {} } }),
    ...(rules.locales?.length ? { locale: { in: rules.locales } } : {}),
    ...(rules.minPoints ? { loyaltyPoints: { gte: rules.minPoints } } : {}),
    ...(rules.boughtCategoryIds?.length
      ? { OR: [{ orders: { some: { status: { in: ["PAID", "PROCESSING", "READY_FOR_PICKUP", "SHIPPED", "DELIVERED", "COMPLETED"] }, items: { some: { product: { categoryId: { in: rules.boughtCategoryIds } } } } } } }, { posSales: { some: { status: "COMPLETED", lines: { some: { product: { categoryId: { in: rules.boughtCategoryIds } } } } } } }] }
      : {}),
  };
}

/** Products to suggest to a customer: accessories for what they bought, then more of the categories they buy. */
export async function recommendationsFor(svc: Services, customerId: string, locale: Locale, limit = 8) {
  const db: Db = svc.db;
  const bought = await db.$queryRaw<{ productId: string; categoryId: string }[]>`
    SELECT DISTINCT p.id AS "productId", p."categoryId" FROM (
      SELECT oi."productId" FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId" WHERE o."customerId" = ${customerId} AND o.status NOT IN ('PENDING_PAYMENT','CANCELLED')
      UNION
      SELECT l."productId" FROM "PosSaleLine" l JOIN "PosSale" s ON s.id = l."saleId" WHERE s."customerId" = ${customerId} AND s.status = 'COMPLETED'
    ) x JOIN "Product" p ON p.id = x."productId"`;
  if (!bought.length) return [];
  const owned = new Set(bought.map((b) => b.productId));
  const accessories = await db.productRelation.findMany({ where: { productId: { in: [...owned] }, kind: "ACCESSORY", related: { status: "ACTIVE", visibility: "PUBLIC" } }, select: { relatedId: true }, take: 40 });
  const ids = [...new Set(accessories.map((a) => a.relatedId))].filter((id) => !owned.has(id));
  if (ids.length < limit) {
    const more = await db.product.findMany({ where: { categoryId: { in: [...new Set(bought.map((b) => b.categoryId))] }, id: { notIn: [...owned, ...ids] }, status: "ACTIVE", visibility: "PUBLIC" }, orderBy: [{ ratingAvg: "desc" }, { publishedAt: "desc" }], select: { id: true }, take: limit - ids.length });
    ids.push(...more.map((m) => m.id));
  }
  return loadCards(svc, ids.slice(0, limit), locale);
}

export function crmRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;

  route(
    r,
    svc,
    { method: "get", path: "/api/v1/admin/customers", summary: "Customers, with search and segment filters", tags: T, access: "staff", permission: "customers.view", query: z.object({ q: z.string().trim().max(100).optional(), segmentId: z.string().max(40).optional(), tag: z.string().max(40).optional(), sort: z.enum(["recent", "spend", "name"]).default("recent"), page: z.coerce.number().int().min(1).max(5000).default(1) }) },
    async ({ query }) => {
      const segment = query.segmentId ? await db.segment.findUnique({ where: { id: query.segmentId } }) : null;
      const q = query.q;
      const where = {
        ...(segment ? segmentWhere(segmentRules.parse(segment.rules), svc.now()) : {}),
        ...(query.tag ? { tags: { has: query.tag } } : {}),
        ...(q ? { AND: [{ OR: [{ name: { contains: q, mode: "insensitive" as const } }, { email: { contains: q.toLowerCase() } }, { phone: { contains: q.replace(/\D/g, "").slice(-9) || "~" } }] }] } : {}),
      };
      const orderBy = query.sort === "spend" ? { totalSpentMinor: "desc" as const } : query.sort === "name" ? { name: "asc" as const } : { createdAt: "desc" as const };
      const [total, rows] = await Promise.all([db.customer.count({ where }), db.customer.findMany({ where, orderBy, skip: (query.page - 1) * 40, take: 40, select: { id: true, name: true, email: true, phone: true, totalSpentMinor: true, orderCount: true, lastPurchaseAt: true, loyaltyPoints: true, tags: true, source: true, isDemo: true, userId: true, createdAt: true } })]);
      return { total, rows: rows.map((c) => ({ ...c, hasAccount: Boolean(c.userId), userId: undefined })) };
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/admin/customers/:id", summary: "A customer's profile: purchases online and in store, repairs, warranties, tickets, notes, points", tags: T, access: "staff", permission: "customers.view", params: idParams }, async ({ req, params }) => {
    const c = await db.customer.findUnique({
      where: { id: params.id },
      include: {
        addresses: true,
        notes: { orderBy: { createdAt: "desc" }, include: { author: { select: { name: true } } } },
        orders: { orderBy: { placedAt: "desc" }, take: 30, select: { id: true, number: true, status: true, totalMinor: true, placedAt: true, fulfillment: true } },
        posSales: { orderBy: { createdAt: "desc" }, take: 30, select: { id: true, number: true, status: true, totalMinor: true, createdAt: true, branch: { select: { code: true } } } },
        repairs: { orderBy: { createdAt: "desc" }, take: 30, select: { id: true, number: true, status: true, brand: true, model: true, createdAt: true } },
        warranties: { orderBy: { endsAt: "desc" }, take: 50 },
        tickets: { orderBy: { updatedAt: "desc" }, take: 20, select: { id: true, number: true, subject: true, status: true, updatedAt: true } },
        loyalty: { orderBy: { createdAt: "desc" }, take: 30 },
        returns: { orderBy: { createdAt: "desc" }, take: 20, select: { id: true, number: true, status: true, refundMinor: true, createdAt: true } },
        giftCards: { select: { id: true, last4: true, balanceMinor: true, status: true, expiresAt: true } },
      },
    });
    if (!c) throw notFound();
    const recommendations = await recommendationsFor(svc, c.id, req.ctx.locale, 6);
    const now = svc.now();
    return {
      ...c,
      unsubscribeToken: undefined,
      hasAccount: Boolean(c.userId),
      warranties: c.warranties.map((w) => ({ ...w, name: pickText(w.productName as LocalizedText, req.ctx.locale), active: !w.voidedAt && w.endsAt > now })),
      whatsappLink: c.phone ? `https://wa.me/${c.phone.replace(/\D/g, "")}` : null,
      recommendations,
    };
  });

  route(
    r,
    svc,
    { method: "patch", path: "/api/v1/admin/customers/:id", summary: "Edit contact details, tags and consent", tags: T, access: "staff", permission: "customers.manage", params: idParams, body: z.object({ name: z.string().trim().min(2).max(100).optional(), tags: z.array(z.string().trim().min(1).max(40)).max(30).optional(), companyName: z.string().max(120).nullable().optional(), companyNumber: z.string().max(20).nullable().optional(), emailOptIn: z.boolean().optional(), smsOptIn: z.boolean().optional(), whatsappOptIn: z.boolean().optional(), locale: z.enum(["ar", "he", "en"]).optional() }) },
    async ({ req, params, body }) => {
      const before = await db.customer.findUnique({ where: { id: params.id } });
      if (!before) throw notFound();
      // Consent can be withdrawn by staff on request; giving it must come from the customer.
      for (const k of ["emailOptIn", "smsOptIn", "whatsappOptIn"] as const) if (body[k] === true && !before[k]) throw badRequest("consent_by_customer", "Marketing consent must be given by the customer (at checkout, in their account, or on a signed form)");
      await db.customer.update({ where: { id: params.id }, data: body });
      await audit(svc, req, { action: "customer.update", entity: "Customer", entityId: params.id, after: body });
      return ok;
    },
  );

  route(r, svc, { method: "post", path: "/api/v1/admin/customers/:id/notes", summary: "Add a note to a customer", tags: T, access: "staff", permission: "customers.manage", params: idParams, body: z.object({ body: z.string().trim().min(1).max(4000), pinned: z.boolean().default(false) }), status: 201 }, async ({ req, params, body }) => {
    const n = await db.customerNote.create({ data: { customerId: params.id, authorId: req.ctx.staff!.id, body: body.body, pinned: body.pinned } });
    return { id: n.id };
  });

  route(r, svc, { method: "post", path: "/api/v1/admin/customers/:id/points", summary: "Add or remove loyalty points (with a reason)", tags: T, access: "staff", permission: "loyalty.manage", params: idParams, body: z.object({ points: z.number().int().min(-1_000_000).max(1_000_000).refine((n) => n !== 0), note: z.string().trim().min(3).max(200) }) }, async ({ req, params, body }) => {
    await db.$transaction(async (tx) => {
      if (body.points < 0) {
        const took = await tx.customer.updateMany({ where: { id: params.id, loyaltyPoints: { gte: -body.points } }, data: { loyaltyPoints: { increment: body.points } } });
        if (took.count !== 1) throw conflict("not_enough_points", "The customer does not have that many points");
      } else await tx.customer.update({ where: { id: params.id }, data: { loyaltyPoints: { increment: body.points } } });
      await tx.loyaltyTransaction.create({ data: { customerId: params.id, points: body.points, kind: "ADJUST", note: body.note, actorId: req.ctx.staff!.id } });
    });
    await audit(svc, req, { action: "loyalty.adjust", entity: "Customer", entityId: params.id, summary: `${body.points}: ${body.note}` });
    return ok;
  });

  // ── Segments ──
  route(r, svc, { method: "get", path: "/api/v1/admin/segments", summary: "Customer segments with their current size", tags: T, access: "staff", permission: "customers.view" }, async () => {
    const rows = await db.segment.findMany({ orderBy: { name: "asc" } });
    const now = svc.now();
    return Promise.all(rows.map(async (s) => ({ ...s, size: await db.customer.count({ where: segmentWhere(segmentRules.parse(s.rules), now) }) })));
  });
  route(r, svc, { method: "post", path: "/api/v1/admin/segments/preview", summary: "How many customers match these rules", tags: T, access: "staff", permission: "customers.view", body: segmentRules }, async ({ body }) => ({ size: await db.customer.count({ where: segmentWhere(body, svc.now()) }) }));
  const segmentBody = z.object({ name: z.string().trim().min(2).max(80), description: z.string().max(300).optional(), rules: segmentRules });
  route(r, svc, { method: "post", path: "/api/v1/admin/segments", summary: "Save a segment", tags: T, access: "staff", permission: "marketing.manage", body: segmentBody, status: 201 }, async ({ req, body }) => {
    const s = await db.segment.create({ data: { ...body, rules: body.rules as never } });
    await audit(svc, req, { action: "segment.create", entity: "Segment", entityId: s.id, summary: body.name });
    return { id: s.id };
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/segments/:id", summary: "Edit a segment", tags: T, access: "staff", permission: "marketing.manage", params: idParams, body: segmentBody }, async ({ req, params, body }) => {
    await db.segment.update({ where: { id: params.id }, data: { ...body, rules: body.rules as never } });
    await audit(svc, req, { action: "segment.update", entity: "Segment", entityId: params.id, summary: body.name });
    return ok;
  });

  // ── Support tickets ──
  route(r, svc, { method: "get", path: "/api/v1/admin/tickets", summary: "Support tickets", tags: T, access: "staff", permission: "support.manage", query: z.object({ status: z.enum(["OPEN", "PENDING", "RESOLVED", "CLOSED"]).optional(), mine: z.enum(["1"]).optional() }) }, async ({ req, query }) =>
    db.supportTicket.findMany({ where: { status: query.status, assigneeId: query.mine ? req.ctx.staff!.employeeId : undefined }, orderBy: { updatedAt: "desc" }, take: 100, include: { customer: { select: { id: true, name: true } }, assignee: { include: { user: { select: { name: true } } } }, _count: { select: { messages: true } } } }),
  );
  route(r, svc, { method: "get", path: "/api/v1/admin/tickets/:id", summary: "A support ticket with its messages", tags: T, access: "staff", permission: "support.manage", params: idParams }, async ({ params }) => {
    const t = await db.supportTicket.findUnique({ where: { id: params.id }, include: { messages: { orderBy: { createdAt: "asc" } }, customer: { select: { id: true, name: true, phone: true, email: true } } } });
    if (!t) throw notFound();
    return t;
  });
  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/tickets/:id/messages", summary: "Reply to a ticket (by email) or add an internal note", tags: T, access: "staff", permission: "support.manage", params: idParams, body: z.object({ body: z.string().trim().min(1).max(8000), internal: z.boolean().default(false), status: z.enum(["OPEN", "PENDING", "RESOLVED", "CLOSED"]).optional() }) },
    async ({ req, params, body }) => {
      const t = await db.supportTicket.findUnique({ where: { id: params.id }, include: { customer: { select: { locale: true } } } });
      if (!t) throw notFound();
      await db.$transaction(async (tx) => {
        await tx.ticketMessage.create({ data: { ticketId: t.id, authorType: "STAFF", authorId: req.ctx.staff!.id, authorName: req.ctx.staff!.name, body: body.body, internal: body.internal } });
        await tx.supportTicket.update({ where: { id: t.id }, data: { status: body.status ?? (body.internal ? t.status : "PENDING"), closedAt: body.status === "CLOSED" ? svc.now() : undefined } });
        if (!body.internal && t.email) await queueMessage(tx, { channel: "EMAIL", to: t.email, template: "campaign", locale: t.customer?.locale ?? "ar", payload: { subject: `Re: ${t.subject} [${t.number}]`, body: body.body, unsubscribeUrl: "" }, customerId: t.customerId });
      });
      return ok;
    },
  );
  route(r, svc, { method: "patch", path: "/api/v1/admin/tickets/:id", summary: "Assign a ticket, change status or priority", tags: T, access: "staff", permission: "support.manage", params: idParams, body: z.object({ assigneeId: z.string().max(40).nullable().optional(), status: z.enum(["OPEN", "PENDING", "RESOLVED", "CLOSED"]).optional(), priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional() }) }, async ({ params, body }) => {
    await db.supportTicket.update({ where: { id: params.id }, data: { ...body, closedAt: body.status === "CLOSED" ? svc.now() : undefined } });
    return ok;
  });

  // ── Campaigns (email, SMS, WhatsApp) to customers who agreed to receive them ──
  const campaignBody = z.object({ name: z.string().trim().min(2).max(100), channel: z.enum(["EMAIL", "SMS", "WHATSAPP"]), segmentId: z.string().max(40).nullable(), subject: localizedText(150).optional(), body: requiredLocalizedText(4000), url: z.string().url().max(400).optional(), cta: localizedText(40).optional(), scheduledAt: z.coerce.date().nullable().optional() });
  route(r, svc, { method: "get", path: "/api/v1/admin/campaigns", summary: "Campaigns", tags: T, access: "staff", permission: "marketing.manage" }, async () =>
    db.campaign.findMany({ orderBy: { createdAt: "desc" }, include: { segment: { select: { name: true } }, _count: { select: { recipients: true } } } }),
  );
  route(r, svc, { method: "post", path: "/api/v1/admin/campaigns", summary: "Draft a campaign", tags: T, access: "staff", permission: "marketing.manage", body: campaignBody, status: 201 }, async ({ req, body }) => {
    const c = await db.campaign.create({ data: { name: body.name, channel: body.channel, segmentId: body.segmentId, subject: (body.subject ?? undefined) as never, body: { text: body.body, url: body.url ?? null, cta: body.cta ?? null } as never, scheduledAt: body.scheduledAt ?? null, createdById: req.ctx.staff!.id } });
    await audit(svc, req, { action: "campaign.create", entity: "Campaign", entityId: c.id, summary: body.name });
    return { id: c.id };
  });
  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/campaigns/:id/send", summary: "Send a campaign now (only to customers who agreed to this channel)", tags: T, access: "staff", permission: "marketing.manage", sensitive: true, params: idParams },
    async ({ req, params }) => {
      const c = await db.campaign.findUnique({ where: { id: params.id }, include: { segment: true } });
      if (!c) throw notFound();
      if (c.status !== "DRAFT" && c.status !== "SCHEDULED") throw conflict("already_sent", "This campaign was already sent");
      const claimed = await db.campaign.updateMany({ where: { id: c.id, status: { in: ["DRAFT", "SCHEDULED"] } }, data: { status: "SENDING" } });
      if (claimed.count !== 1) throw conflict("already_sent", "This campaign is already being sent");
      const consent = c.channel === "EMAIL" ? { emailOptIn: true, email: { not: null } } : c.channel === "SMS" ? { smsOptIn: true, phone: { not: null } } : { whatsappOptIn: true, phone: { not: null } };
      const where = { ...(c.segment ? segmentWhere(segmentRules.parse(c.segment.rules), svc.now()) : { isDemo: false }), ...consent };
      const content = c.body as { text: LocalizedText; url: string | null; cta: LocalizedText | null };
      let queued = 0;
      for (let cursor: string | undefined; ; ) {
        const batch = await db.customer.findMany({ where, orderBy: { id: "asc" }, take: 500, ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}), select: { id: true, email: true, phone: true, locale: true, unsubscribeToken: true } });
        if (!batch.length) break;
        for (const cu of batch) {
          const locale = (["ar", "he", "en"].includes(cu.locale) ? cu.locale : "ar") as Locale;
          const out = await queueMessage(db, {
            channel: c.channel as "EMAIL" | "SMS" | "WHATSAPP",
            to: c.channel === "EMAIL" ? cu.email! : cu.phone!,
            template: "campaign",
            locale,
            customerId: cu.id,
            payload: { subject: pickText(c.subject as LocalizedText | null, locale), body: pickText(content.text, locale), url: content.url, cta: content.cta ? pickText(content.cta, locale) : null, unsubscribeUrl: `${svc.env.API_PUBLIC_URL}/api/v1/unsubscribe/${cu.unsubscribeToken}` },
          });
          await db.campaignRecipient.create({ data: { campaignId: c.id, customerId: cu.id, status: "SENT", outboxId: out.id, sentAt: svc.now() } });
          queued++;
        }
        cursor = batch[batch.length - 1]!.id;
      }
      await db.campaign.update({ where: { id: c.id }, data: { status: "SENT", sentAt: svc.now() } });
      await audit(svc, req, { action: "campaign.send", entity: "Campaign", entityId: c.id, summary: `${c.name}: ${queued} recipients` });
      return { queued };
    },
  );

  return r;
}
