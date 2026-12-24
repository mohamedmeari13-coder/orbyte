import { Router } from "express";
import { z } from "zod";
import { localizedText, requiredLocalizedText } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { audit } from "../../lib/audit";
import { badRequest, conflict, notFound } from "../../lib/errors";
import { idParams, ok, route } from "../../lib/http";
import { clearHomeCache } from "../catalog/home";
import { clearCatalogCache } from "../catalog/service";
import { giftCardHash } from "../checkout/quote";
import { queueMessage } from "../notifications/outbox";
import { issueStoreCredit } from "../pos/service";

const T = ["Admin: marketing"];

export function marketingRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;
  const changed = () => {
    clearHomeCache();
    clearCatalogCache();
  };

  // ── Promotions and discount codes ──
  const promoBody = z
    .object({
      name: requiredLocalizedText(100),
      code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/).nullable(),
      kind: z.enum(["PERCENT", "FIXED", "FREE_SHIPPING"]),
      value: z.number().int().min(0).max(100_000_000),
      minSubtotalMinor: z.number().int().min(0).default(0),
      maxDiscountMinor: z.number().int().min(0).nullable().optional(),
      startsAt: z.coerce.date().nullable().optional(),
      endsAt: z.coerce.date().nullable().optional(),
      usageLimit: z.number().int().min(1).nullable().optional(),
      perCustomerLimit: z.number().int().min(1).nullable().optional(),
      channel: z.enum(["ONLINE", "POS", "BOTH"]).default("BOTH"),
      appliesTo: z.object({ categoryIds: z.array(z.string().max(40)).max(50).default([]), brandIds: z.array(z.string().max(40)).max(50).default([]), productIds: z.array(z.string().max(40)).max(200).default([]) }).default({ categoryIds: [], brandIds: [], productIds: [] }),
      isActive: z.boolean().default(true),
      isAutomatic: z.boolean().default(false),
    })
    .refine((p) => p.kind !== "PERCENT" || (p.value >= 1 && p.value <= 90), { message: "A percentage discount is between 1 and 90", path: ["value"] })
    .refine((p) => p.isAutomatic || p.code, { message: "Give a code, or make the promotion automatic", path: ["code"] })
    .refine((p) => !p.startsAt || !p.endsAt || p.startsAt < p.endsAt, { message: "The end must be after the start", path: ["endsAt"] });

  route(r, svc, { method: "get", path: "/api/v1/admin/promotions", summary: "Promotions and discount codes with their use", tags: T, access: "staff", permission: "marketing.manage" }, async () => {
    const rows = await db.promotion.findMany({ orderBy: { createdAt: "desc" } });
    const sums = await db.promotionRedemption.groupBy({ by: ["promotionId"], _sum: { amountMinor: true }, _count: { _all: true } });
    return rows.map((p) => ({ ...p, redemptions: sums.find((s) => s.promotionId === p.id)?._count._all ?? 0, discountGivenMinor: sums.find((s) => s.promotionId === p.id)?._sum.amountMinor ?? 0 }));
  });
  route(r, svc, { method: "post", path: "/api/v1/admin/promotions", summary: "Create a promotion", tags: T, access: "staff", permission: "marketing.manage", body: promoBody, status: 201 }, async ({ req, body }) => {
    if (body.code && (await db.promotion.findUnique({ where: { code: body.code } }))) throw conflict("code_taken", "This code is already used");
    const p = await db.promotion.create({ data: { ...body, name: body.name as never, appliesTo: body.appliesTo as never } });
    await audit(svc, req, { action: "promotion.create", entity: "Promotion", entityId: p.id, summary: body.code ?? "automatic" });
    return { id: p.id };
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/promotions/:id", summary: "Edit a promotion", tags: T, access: "staff", permission: "marketing.manage", params: idParams, body: promoBody }, async ({ req, params, body }) => {
    await db.promotion.update({ where: { id: params.id }, data: { ...body, name: body.name as never, appliesTo: body.appliesTo as never } });
    await audit(svc, req, { action: "promotion.update", entity: "Promotion", entityId: params.id, summary: body.code ?? "automatic" });
    return ok;
  });

  // ── Flash sales ──
  const flashBody = z
    .object({ name: requiredLocalizedText(100), startsAt: z.coerce.date(), endsAt: z.coerce.date(), isActive: z.boolean().default(true), items: z.array(z.object({ variantId: z.string().max(40), salePriceMinor: z.number().int().min(1), quantityLimit: z.number().int().min(1).nullable().optional() })).min(1).max(100) })
    .refine((f) => f.startsAt < f.endsAt, { message: "The end must be after the start", path: ["endsAt"] });
  route(r, svc, { method: "get", path: "/api/v1/admin/flash-sales", summary: "Flash sales", tags: T, access: "staff", permission: "marketing.manage" }, async () => db.flashSale.findMany({ orderBy: { startsAt: "desc" }, include: { items: { include: { variant: { select: { sku: true, priceMinor: true } } } } } }));
  async function checkFlashPrices(items: { variantId: string; salePriceMinor: number }[]) {
    const variants = await db.productVariant.findMany({ where: { id: { in: items.map((i) => i.variantId) } }, select: { id: true, sku: true, priceMinor: true } });
    for (const i of items) {
      const v = variants.find((x) => x.id === i.variantId);
      if (!v) throw badRequest("bad_variant", "A product in the sale was not found");
      if (i.salePriceMinor >= v.priceMinor) throw badRequest("not_lower", `${v.sku}: the sale price must be lower than the regular price`);
    }
  }
  route(r, svc, { method: "post", path: "/api/v1/admin/flash-sales", summary: "Create a flash sale", tags: T, access: "staff", permission: "marketing.manage", body: flashBody, status: 201 }, async ({ req, body }) => {
    await checkFlashPrices(body.items);
    const f = await db.flashSale.create({ data: { name: body.name as never, startsAt: body.startsAt, endsAt: body.endsAt, isActive: body.isActive, items: { create: body.items.map((i) => ({ variantId: i.variantId, salePriceMinor: i.salePriceMinor, quantityLimit: i.quantityLimit ?? null })) } } });
    changed();
    await audit(svc, req, { action: "flash.create", entity: "FlashSale", entityId: f.id });
    return { id: f.id };
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/flash-sales/:id", summary: "Edit a flash sale (units already sold are kept)", tags: T, access: "staff", permission: "marketing.manage", params: idParams, body: flashBody }, async ({ req, params, body }) => {
    await checkFlashPrices(body.items);
    await db.$transaction(async (tx) => {
      await tx.flashSale.update({ where: { id: params.id }, data: { name: body.name as never, startsAt: body.startsAt, endsAt: body.endsAt, isActive: body.isActive } });
      const existing = await tx.flashSaleItem.findMany({ where: { flashSaleId: params.id } });
      for (const old of existing) if (!body.items.some((i) => i.variantId === old.variantId)) {
        if (old.soldCount > 0) throw conflict("has_sales", "An item that already sold in this sale cannot be removed; end the sale instead");
        await tx.flashSaleItem.delete({ where: { id: old.id } });
      }
      for (const i of body.items) {
        const old = existing.find((x) => x.variantId === i.variantId);
        if (old && i.quantityLimit != null && i.quantityLimit < old.soldCount) throw conflict("below_sold", `The limit cannot be below the ${old.soldCount} units already sold`);
        await tx.flashSaleItem.upsert({ where: { flashSaleId_variantId: { flashSaleId: params.id, variantId: i.variantId } }, create: { flashSaleId: params.id, variantId: i.variantId, salePriceMinor: i.salePriceMinor, quantityLimit: i.quantityLimit ?? null }, update: { salePriceMinor: i.salePriceMinor, quantityLimit: i.quantityLimit ?? null } });
      }
    });
    changed();
    await audit(svc, req, { action: "flash.update", entity: "FlashSale", entityId: params.id });
    return ok;
  });

  // ── Bundles ──
  const bundleBody = z
    .object({ slug: z.string().regex(/^[a-z0-9-]{2,80}$/), name: requiredLocalizedText(100), description: localizedText(1000).optional(), discountPercent: z.number().int().min(1).max(90).nullable().optional(), discountMinor: z.number().int().min(1).nullable().optional(), isActive: z.boolean().default(true), startsAt: z.coerce.date().nullable().optional(), endsAt: z.coerce.date().nullable().optional(), items: z.array(z.object({ variantId: z.string().max(40), quantity: z.number().int().min(1).max(10) })).min(2).max(10) })
    .refine((b) => Boolean(b.discountPercent) !== Boolean(b.discountMinor), { message: "Give either a percentage or a fixed discount", path: ["discountPercent"] });
  route(r, svc, { method: "get", path: "/api/v1/admin/bundles", summary: "Bundles", tags: T, access: "staff", permission: "marketing.manage" }, async () => db.bundle.findMany({ orderBy: { createdAt: "desc" }, include: { items: { include: { variant: { select: { sku: true, priceMinor: true } } } } } }));
  route(r, svc, { method: "post", path: "/api/v1/admin/bundles", summary: "Create a bundle", tags: T, access: "staff", permission: "marketing.manage", body: bundleBody, status: 201 }, async ({ req, body }) => {
    const b = await db.bundle.create({ data: { ...body, name: body.name as never, description: (body.description ?? undefined) as never, items: { create: body.items } } });
    changed();
    await audit(svc, req, { action: "bundle.create", entity: "Bundle", entityId: b.id, summary: body.slug });
    return { id: b.id };
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/bundles/:id", summary: "Edit a bundle", tags: T, access: "staff", permission: "marketing.manage", params: idParams, body: bundleBody }, async ({ req, params, body }) => {
    await db.$transaction([db.bundleItem.deleteMany({ where: { bundleId: params.id } }), db.bundle.update({ where: { id: params.id }, data: { ...body, name: body.name as never, description: (body.description ?? undefined) as never, items: { create: body.items } } })]);
    changed();
    await audit(svc, req, { action: "bundle.update", entity: "Bundle", entityId: params.id, summary: body.slug });
    return ok;
  });

  // ── Gift cards ──
  route(r, svc, { method: "get", path: "/api/v1/admin/gift-cards", summary: "Gift cards and store credit (codes are never shown again after issue)", tags: T, access: "staff", permission: "giftcards.manage", query: z.object({ last4: z.string().regex(/^[A-Z0-9]{4}$/i).optional() }) }, async ({ query }) =>
    db.giftCard.findMany({ where: { last4: query.last4?.toUpperCase() }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, last4: true, initialMinor: true, balanceMinor: true, status: true, expiresAt: true, issuedToEmail: true, note: true, createdAt: true, customer: { select: { name: true } } } }),
  );
  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/gift-cards", summary: "Issue a gift card (the code is shown once; optionally emailed)", tags: T, access: "staff", permission: "giftcards.manage", sensitive: true, status: 201, body: z.object({ amountMinor: z.number().int().min(100).max(10_000_00), customerId: z.string().max(40).nullable().optional(), emailTo: z.string().email().max(200).optional(), locale: z.enum(["ar", "he", "en"]).default("ar"), note: z.string().trim().min(2).max(200), expiresAt: z.coerce.date().nullable().optional() }) },
    async ({ req, body }) => {
      const card = await db.$transaction(async (tx) => {
        const c = await issueStoreCredit(tx, body.amountMinor, { customerId: body.customerId ?? null, actorId: req.ctx.staff!.id, note: body.note });
        await tx.giftCard.update({ where: { id: c.id }, data: { expiresAt: body.expiresAt ?? null, issuedToEmail: body.emailTo ?? null } });
        if (body.emailTo) await queueMessage(tx, { channel: "EMAIL", to: body.emailTo, template: "gift_card", locale: body.locale, payload: { code: c.code, amountMinor: body.amountMinor, url: `${svc.env.PUBLIC_WEB_URL}/${body.locale}` } });
        return c;
      });
      await audit(svc, req, { action: "giftcard.issue", entity: "GiftCard", entityId: card.id, summary: `${body.amountMinor / 100}: ${body.note}` });
      return card;
    },
  );
  route(r, svc, { method: "patch", path: "/api/v1/admin/gift-cards/:id", summary: "Disable or re-enable a gift card, or change its balance with a reason", tags: T, access: "staff", permission: "giftcards.manage", sensitive: true, params: idParams, body: z.object({ status: z.enum(["ACTIVE", "DISABLED"]).optional(), adjustMinor: z.number().int().min(-10_000_00).max(10_000_00).optional(), note: z.string().trim().min(3).max(200) }) }, async ({ req, params, body }) => {
    await db.$transaction(async (tx) => {
      const card = await tx.giftCard.findUnique({ where: { id: params.id } });
      if (!card) throw notFound();
      if (body.adjustMinor) {
        if (card.balanceMinor + body.adjustMinor < 0) throw badRequest("below_zero", "The balance cannot go below zero");
        await tx.giftCard.update({ where: { id: card.id }, data: { balanceMinor: { increment: body.adjustMinor } } });
        await tx.giftCardTransaction.create({ data: { giftCardId: card.id, amountMinor: body.adjustMinor, kind: "ADJUST", actorId: req.ctx.staff!.id } });
      }
      if (body.status) await tx.giftCard.update({ where: { id: card.id }, data: { status: body.status } });
    });
    await audit(svc, req, { action: "giftcard.update", entity: "GiftCard", entityId: params.id, summary: body.note, after: body });
    return ok;
  });
  route(r, svc, { method: "post", path: "/api/v1/admin/gift-cards/check", summary: "Check a gift card's balance by its code", tags: T, access: "staff", permission: ["giftcards.manage", "pos.sell"], limit: "pos", body: z.object({ code: z.string().trim().min(8).max(40) }) }, async ({ body }) => {
    const card = await db.giftCard.findUnique({ where: { codeHash: giftCardHash(body.code) }, select: { id: true, last4: true, balanceMinor: true, status: true, expiresAt: true } });
    if (!card) throw notFound("No gift card has this code");
    return card;
  });

  return r;
}
