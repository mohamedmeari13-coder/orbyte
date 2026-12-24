import { Router } from "express";
import { z } from "zod";
import { formatMoney, parsePhone, phoneSchema, pickText, type LocalizedText } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { audit } from "../../lib/audit";
import { hashPassword, verifyPassword } from "../../lib/crypto";
import { badRequest, conflict, HttpError, notFound } from "../../lib/errors";
import { idParams, ok, route } from "../../lib/http";
import { getSetting } from "../../lib/settings";
import { nextStoreDay, startOfStoreDay } from "../../lib/time";
import { createReturn, createSale, lookup, shiftReport, voidSale } from "./service";

const T = ["Point of sale"];
const money = z.number().int().min(0).max(100_000_000);

export function posRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;

  route(r, svc, { method: "get", path: "/api/v1/pos/registers", summary: "Tills of my branch with their open shift", tags: T, access: "staff", permission: "pos.sell" }, async ({ req }) => {
    const staff = req.ctx.staff!;
    const regs = await db.register.findMany({ where: { isActive: true, ...(staff.branchId && staff.roleKey !== "owner" ? { branchId: staff.branchId } : {}) }, include: { branch: { select: { code: true, name: true } }, shifts: { where: { status: "OPEN" }, include: { openedBy: { include: { user: { select: { name: true } } } } } } }, orderBy: { code: "asc" } });
    return regs.map((x) => ({ id: x.id, code: x.code, name: x.name, warehouseId: x.warehouseId, branch: x.branch, openShift: x.shifts[0] ? { id: x.shifts[0].id, openedAt: x.shifts[0].openedAt, openedBy: x.shifts[0].openedBy.user.name, openingFloatMinor: x.shifts[0].openingFloatMinor } : null }));
  });

  route(r, svc, { method: "post", path: "/api/v1/pos/shifts", summary: "Open the till with the starting cash", tags: T, access: "staff", permission: "pos.shift", body: z.object({ registerId: z.string().max(40), openingFloatMinor: money }), status: 201 }, async ({ req, body }) => {
    const shift = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Register" WHERE id = ${body.registerId} FOR UPDATE`;
      const open = await tx.registerShift.findFirst({ where: { registerId: body.registerId, status: "OPEN" } });
      if (open) throw conflict("already_open", "This till is already open");
      return tx.registerShift.create({ data: { registerId: body.registerId, openedById: req.ctx.staff!.employeeId, openingFloatMinor: body.openingFloatMinor } });
    });
    await audit(svc, req, { action: "pos.shift.open", entity: "RegisterShift", entityId: shift.id, summary: `float ${body.openingFloatMinor / 100}` });
    return { id: shift.id };
  });

  route(r, svc, { method: "get", path: "/api/v1/pos/shifts/:id/report", summary: "Shift totals so far (X report) or as closed (Z report)", tags: T, access: "staff", permission: ["pos.shift", "pos.reports"], params: idParams }, async ({ params }) => {
    const s = await db.registerShift.findUnique({ where: { id: params.id } });
    if (!s) throw notFound();
    return s.status === "CLOSED" && s.report ? { ...(s.report as object), closed: true, countedCashMinor: s.countedCashMinor, differenceMinor: s.differenceMinor } : { ...(await shiftReport(db, params.id)), closed: false };
  });

  route(r, svc, { method: "post", path: "/api/v1/pos/shifts/:id/close", summary: "Close the till: count the cash, freeze the Z report", tags: T, access: "staff", permission: "pos.shift", params: idParams, body: z.object({ countedCashMinor: money, notes: z.string().max(1000).optional() }) }, async ({ req, params, body }) => {
    const report = await db.$transaction(async (tx) => {
      const [s] = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM "RegisterShift" WHERE id = ${params.id} FOR UPDATE`;
      if (!s) throw notFound();
      if (s.status !== "OPEN") throw conflict("closed", "This shift is already closed");
      const rep = await shiftReport(tx, params.id);
      const closedAt = svc.now();
      const frozen = { ...rep, closedAt, closedBy: req.ctx.staff!.name };
      await tx.registerShift.update({ where: { id: params.id }, data: { status: "CLOSED", closedAt, closedById: req.ctx.staff!.employeeId, countedCashMinor: body.countedCashMinor, expectedCashMinor: rep.cash.expected, differenceMinor: body.countedCashMinor - rep.cash.expected, notes: body.notes, report: frozen as never } });
      return { ...frozen, countedCashMinor: body.countedCashMinor, differenceMinor: body.countedCashMinor - rep.cash.expected };
    });
    await audit(svc, req, { action: "pos.shift.close", entity: "RegisterShift", entityId: params.id, summary: `difference ${report.differenceMinor / 100}` });
    return report;
  });

  route(r, svc, { method: "post", path: "/api/v1/pos/shifts/:id/cash", summary: "Cash into or out of the drawer (with a reason)", tags: T, access: "staff", permission: "pos.cash", params: idParams, body: z.object({ kind: z.enum(["PAY_IN", "PAY_OUT", "DROP"]), amountMinor: z.number().int().min(1).max(10_000_000), note: z.string().trim().min(3).max(200) }) }, async ({ req, params, body }) => {
    const s = await db.registerShift.findUnique({ where: { id: params.id } });
    if (!s || s.status !== "OPEN") throw conflict("closed", "The till is not open");
    await db.cashMovement.create({ data: { shiftId: s.id, kind: body.kind, amountMinor: body.kind === "PAY_IN" ? body.amountMinor : -body.amountMinor, note: body.note, actorId: req.ctx.staff!.id } });
    await audit(svc, req, { action: `pos.cash.${body.kind.toLowerCase()}`, entity: "RegisterShift", entityId: s.id, summary: `${body.amountMinor / 100}: ${body.note}` });
    return ok;
  });

  route(r, svc, { method: "post", path: "/api/v1/pos/pin", summary: "Switch cashier on a shared till with a PIN (confirms who is selling)", tags: T, access: "staff", permission: "pos.sell", limit: "login", body: z.object({ employeeCode: z.string().max(20), pin: z.string().regex(/^\d{4,6}$/) }) }, async ({ body }) => {
    const e = await db.employee.findUnique({ where: { employeeCode: body.employeeCode }, include: { user: true } });
    if (!e?.posPinHash || !e.user.isActive || !(await verifyPassword(body.pin, e.posPinHash))) throw new HttpError(401, "bad_pin", "Wrong code or PIN");
    return { employeeId: e.id, name: e.user.name };
  });

  route(r, svc, { method: "post", path: "/api/v1/pos/my-pin", summary: "Set my own till PIN", tags: T, access: "staff", permission: "pos.sell", body: z.object({ pin: z.string().regex(/^\d{4,6}$/) }) }, async ({ req, body }) => {
    await db.employee.update({ where: { id: req.ctx.staff!.employeeId }, data: { posPinHash: await hashPassword(body.pin) } });
    return ok;
  });

  route(r, svc, { method: "get", path: "/api/v1/pos/lookup", summary: "What was scanned: barcode, SKU, IMEI or serial number", tags: T, access: "staff", permission: "pos.sell", limit: "pos", query: z.object({ code: z.string().trim().min(2).max(60), warehouseId: z.string().max(40) }) }, async ({ req, query }) => {
    const found = await lookup(svc, query.code, query.warehouseId, req.ctx.locale);
    if (!found) throw notFound("Nothing matches this code");
    return found;
  });

  route(r, svc, { method: "get", path: "/api/v1/pos/search", summary: "Search products by name at the till", tags: T, access: "staff", permission: "pos.sell", limit: "pos", query: z.object({ q: z.string().trim().min(2).max(80), warehouseId: z.string().max(40) }) }, async ({ req, query }) => {
    const words = query.q.toLowerCase();
    const variants = await db.productVariant.findMany({
      where: { isActive: true, product: { status: "ACTIVE" }, OR: [{ sku: { contains: query.q, mode: "insensitive" } }, { product: { searchDoc: { contains: words } } }] },
      include: { product: { include: { brand: { select: { name: true } } } }, levels: { where: { warehouseId: query.warehouseId } } },
      take: 20,
    });
    return variants.map((v) => ({ variantId: v.id, sku: v.sku, barcode: v.barcode, name: `${v.product.brand.name} ${pickText(v.product.name as LocalizedText, req.ctx.locale)}`, options: v.options, priceMinor: v.priceMinor, serialKind: v.product.serialKind, isService: v.product.isService, available: v.levels.reduce((n, l) => n + l.onHand - l.reserved, 0) }));
  });

  route(r, svc, { method: "get", path: "/api/v1/pos/customers", summary: "Find a customer by phone, email or name", tags: T, access: "staff", permission: "pos.sell", limit: "pos", query: z.object({ q: z.string().trim().min(3).max(80) }) }, async ({ query }) => {
    const phone = parsePhone(query.q);
    const rows = await db.customer.findMany({ where: { OR: [...(phone ? [{ phone: phone.e164 }] : []), { email: query.q.toLowerCase() }, { name: { contains: query.q, mode: "insensitive" } }] }, take: 10, select: { id: true, name: true, phone: true, email: true, loyaltyPoints: true, tags: true } });
    return rows;
  });

  route(r, svc, { method: "post", path: "/api/v1/pos/customers", summary: "Add a walk-in customer at the till", tags: T, access: "staff", permission: "pos.sell", body: z.object({ name: z.string().trim().min(2).max(100), phone: phoneSchema, email: z.string().email().max(200).optional(), smsOptIn: z.boolean().default(false) }), status: 201 }, async ({ req, body }) => {
    const phone = parsePhone(body.phone)!.e164;
    const found = await db.customer.findFirst({ where: { OR: [{ phone }, ...(body.email ? [{ email: body.email.toLowerCase() }] : [])] } });
    if (found) return { id: found.id, existing: true };
    const c = await db.customer.create({ data: { name: body.name, phone, email: body.email?.toLowerCase(), source: "POS", smsOptIn: body.smsOptIn, consentAt: body.smsOptIn ? svc.now() : null, locale: req.ctx.locale } });
    return { id: c.id, existing: false };
  });

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/pos/sales",
      summary: "Record a till sale (safe to send again: the till's own id makes it count once)",
      tags: T,
      access: "staff",
      permission: "pos.sell",
      limit: "pos",
      status: 201,
      body: z.object({
        offlineId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
        shiftId: z.string().max(40),
        customerId: z.string().max(40).nullable().optional(),
        lines: z.array(z.object({ variantId: z.string().max(40), quantity: z.number().int().min(1).max(999), serialUnitId: z.string().max(40).nullable().optional(), unitPriceMinor: money.nullable().optional(), discountMinor: money.optional() })).max(200),
        repairTicketId: z.string().max(40).nullable().optional(),
        promoCode: z.string().trim().max(40).nullable().optional(),
        pointsToUse: z.number().int().min(0).max(1_000_000).optional(),
        payments: z.array(z.object({ method: z.enum(["CASH", "CARD_TERMINAL", "GIFT_CARD"]), amountMinor: money, tenderedMinor: money.optional(), cardLast4: z.string().max(4).optional(), cardBrand: z.string().max(20).optional(), authCode: z.string().max(20).optional(), installments: z.number().int().min(1).max(36).optional(), giftCardCode: z.string().max(40).optional() })).max(6),
        note: z.string().max(500).nullable().optional(),
        createdOfflineAt: z.coerce.date().nullable().optional(),
        exchangeOfId: z.string().max(40).nullable().optional(),
        exchangeCreditMinor: money.optional(),
      }),
    },
    async ({ req, body }) => {
      if (body.exchangeOfId) {
        const ret = await db.returnRequest.findUnique({ where: { id: body.exchangeOfId } });
        if (!ret || ret.resolution !== "EXCHANGE") throw badRequest("bad_exchange", "The exchange return was not found");
        const usedBefore = await db.posSale.count({ where: { exchangeOfId: ret.id, status: "COMPLETED" } });
        if (usedBefore) throw conflict("exchange_used", "This exchange credit was already used");
        body.exchangeCreditMinor = ret.refundMinor;
      } else body.exchangeCreditMinor = 0;
      const sale = await createSale(svc, req.ctx.staff!, body, req.ctx.locale);
      if (!sale.duplicate) await audit(svc, req, { action: "pos.sale", entity: "PosSale", entityId: sale.id, summary: sale.number });
      return sale;
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/pos/sales", summary: "Recent till sales", tags: T, access: "staff", permission: ["pos.sell", "pos.reports"], query: z.object({ q: z.string().max(40).optional(), shiftId: z.string().max(40).optional(), branchId: z.string().max(40).optional() }) }, async ({ query }) => {
    return db.posSale.findMany({
      where: { shiftId: query.shiftId, branchId: query.branchId, ...(query.q ? { OR: [{ number: query.q.toUpperCase() }, { customer: { phone: { contains: query.q.replace(/\D/g, "").slice(-9) || "~" } } }] } : {}) },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { customer: { select: { name: true, phone: true } }, cashier: { include: { user: { select: { name: true } } } }, payments: { select: { provider: true, amountMinor: true } } },
    });
  });

  route(r, svc, { method: "get", path: "/api/v1/pos/sales/:id", summary: "A till sale with lines, payments and returns", tags: T, access: "staff", permission: ["pos.sell", "pos.reports"], params: idParams }, async ({ params }) => {
    const sale = await db.posSale.findUnique({ where: { id: params.id }, include: { lines: { include: { variant: { select: { options: true } } } }, payments: { include: { refunds: true } }, returns: { include: { items: true } }, customer: { select: { id: true, name: true, phone: true, loyaltyPoints: true } }, invoices: { select: { id: true, number: true, type: true, totalMinor: true } } } });
    if (!sale) throw notFound();
    return sale;
  });

  route(r, svc, { method: "post", path: "/api/v1/pos/sales/:id/void", summary: "Cancel a sale of the open shift", tags: T, access: "staff", permission: "pos.void", params: idParams, body: z.object({ reason: z.string().trim().min(3).max(300) }) }, async ({ req, params, body }) => {
    const out = await voidSale(svc, req.ctx.staff!, params.id, body.reason);
    await audit(svc, req, { action: "pos.void", entity: "PosSale", entityId: params.id, summary: `${out.number}: ${body.reason}` });
    return ok;
  });

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/pos/returns",
      summary: "Return or exchange items from a till sale or an online order",
      tags: T,
      access: "staff",
      permission: "pos.refund",
      status: 201,
      body: z.object({ shiftId: z.string().max(40), saleId: z.string().max(40).nullable().optional(), orderNumber: z.string().max(20).nullable().optional(), lines: z.array(z.object({ lineId: z.string().max(40), quantity: z.number().int().min(1).max(999), condition: z.enum(["RESELLABLE", "DAMAGED", "REFURBISH"]) })).min(1).max(100), refundTo: z.enum(["ORIGINAL", "CASH", "STORE_CREDIT"]), reason: z.string().trim().min(3).max(300), exchange: z.boolean().default(false) }),
    },
    async ({ req, body }) => {
      const out = await createReturn(svc, req.ctx.staff!, body);
      await audit(svc, req, { action: body.exchange ? "pos.exchange" : "pos.return", entity: "ReturnRequest", entityId: out.id, summary: `${out.number}: ${out.refundMinor / 100}` });
      return out;
    },
  );

  // A printable 80 mm receipt.
  r.get("/api/v1/pos/sales/:id/receipt", async (req, res, next) => {
    try {
      const staff = req.ctx.staff;
      if (!staff) throw new HttpError(401, "staff_unauthorized", "Sign in to continue");
      if (!staff.permissions.has("pos.sell") && !staff.permissions.has("pos.reports")) throw new HttpError(403, "forbidden");
      const sale = await db.posSale.findUnique({ where: { id: String(req.params.id) }, include: { lines: { include: { variant: { select: { options: true } } } }, payments: true, branch: true, cashier: { include: { user: { select: { name: true } } } }, invoices: true, customer: { select: { name: true, loyaltyPoints: true } } } });
      if (!sale) throw notFound();
      const store = await getSetting(db, "store");
      const pos = await getSetting(db, "pos");
      const lang = (["he", "ar", "en"].includes(String(req.query.lang)) ? String(req.query.lang) : "he") as "he" | "ar" | "en";
      const m = (n: number) => formatMoney(n, "ILS", lang);
      const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
      const L = (en: string, ar: string, he: string) => ({ en, ar, he })[lang];
      const invoice = sale.invoices.find((i) => i.type === "TAX_INVOICE_RECEIPT");
      const rows = sale.lines.map((l) => `<tr><td>${esc(pickText(l.name as LocalizedText, lang))}<br><small>${esc(l.sku)}${l.serialUnitId ? " · S/N" : ""}</small></td><td>${l.quantity}</td><td>${m(l.totalMinor)}${l.discountMinor ? `<br><small>-${m(l.discountMinor)}</small>` : ""}</td></tr>`).join("");
      const pays = sale.payments.map((p) => `<tr><td>${esc(p.provider === "CASH" ? L("Cash", "نقداً", "מזומן") : p.provider === "CARD_TERMINAL" ? `${L("Card", "بطاقة", "אשראי")} ${p.cardLast4 ? `****${esc(p.cardLast4)}` : ""}` : `${L("Gift card", "بطاقة هدية", "כרטיס מתנה")} ${esc(p.cardLast4 ?? "")}`)}</td><td></td><td>${m(p.amountMinor)}${p.changeMinor ? `<br><small>${L("Change", "الباقي", "עודף")} ${m(p.changeMinor)}</small>` : ""}</td></tr>`).join("");
      res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'");
      res.type("html").send(`<!doctype html><html dir="${lang === "en" ? "ltr" : "rtl"}" lang="${lang}"><meta charset="utf-8"><title>${esc(sale.number)}</title>
<style>body{font-family:Arial,sans-serif;width:72mm;margin:0 auto;font-size:11px}h1{font-size:15px;text-align:center;margin:6px 0 2px}p{margin:2px 0;text-align:center}table{width:100%;border-collapse:collapse}td{padding:3px 0;vertical-align:top}td:nth-child(2){text-align:center;width:24px}td:last-child{text-align:end;white-space:nowrap}hr{border:0;border-top:1px dashed #000}.t td{font-weight:bold;font-size:13px}small{color:#333}@media print{button{display:none}}</style>
<button onclick="print()">Print</button>
<h1>${esc(pickText(store.name as LocalizedText, lang))}</h1>
<p>${esc(store.legalName)} ${store.companyNumber ? `· ${L("Co. no.", "رقم الشركة", "ח.פ.")} ${esc(store.companyNumber)}` : ""}</p>
<p>${esc(pickText(sale.branch.name as LocalizedText, lang))} · ${esc(sale.branch.city)}${sale.branch.phone ? ` · ${esc(sale.branch.phone)}` : ""}</p>
<hr><p>${invoice ? `${L("Tax invoice-receipt", "فاتورة ضريبية/إيصال", "חשבונית מס/קבלה")} ${esc(invoice.number)}` : esc(sale.number)}</p><p>${sale.createdAt.toLocaleString(lang === "en" ? "en-IL" : `${lang}-IL`, { timeZone: "Asia/Jerusalem" })} · ${esc(sale.cashier.user.name)}</p>
${sale.status === "VOIDED" ? `<p><b>${L("CANCELLED", "ملغاة", "מבוטלת")}</b></p>` : ""}<hr>
<table>${rows}</table><hr>
<table><tr><td>${L("Subtotal", "المجموع", "סכום ביניים")}</td><td></td><td>${m(sale.subtotalMinor)}</td></tr>${sale.discountMinor ? `<tr><td>${L("Discounts", "الخصومات", "הנחות")}</td><td></td><td>-${m(sale.discountMinor)}</td></tr>` : ""}<tr class="t"><td>${L("Total", "الإجمالي", "סה\"כ")}</td><td></td><td>${m(sale.totalMinor)}</td></tr><tr><td>${L(`VAT ${sale.vatPercent}% included`, `شامل ضريبة ${sale.vatPercent}%`, `כולל מע"מ ${sale.vatPercent}%`)}</td><td></td><td>${m(sale.vatMinor)}</td></tr></table><hr>
<table>${pays}</table>
${sale.customer ? `<hr><p>${esc(sale.customer.name)} · ${L("Points", "النقاط", "נקודות")}: +${sale.pointsEarned}${sale.pointsUsed ? ` / -${sale.pointsUsed}` : ""} = ${sale.customer.loyaltyPoints}</p>` : ""}
<hr><p>${esc(pickText(pos.receiptFooter as LocalizedText, lang))}</p><p>${esc(sale.number)}</p></html>`);
    } catch (err) {
      next(err);
    }
  });

  route(
    r,
    svc,
    { method: "get", path: "/api/v1/pos/reports/daily", summary: "A branch's day: sales by method, cash, returns", tags: T, access: "staff", permission: "pos.reports", query: z.object({ branchId: z.string().max(40), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }) },
    async ({ query }) => {
      const from = startOfStoreDay(query.date);
      const to = nextStoreDay(query.date);
      const shifts = await db.registerShift.findMany({ where: { register: { branchId: query.branchId }, openedAt: { lt: to }, OR: [{ closedAt: null }, { closedAt: { gte: from } }] }, select: { id: true } });
      const reports = await Promise.all(shifts.map((s) => shiftReport(db, s.id)));
      const sum = (f: (x: (typeof reports)[number]) => number) => reports.reduce((n, x) => n + f(x), 0);
      const byMethod: Record<string, number> = {};
      for (const x of reports) for (const [k, v] of Object.entries(x.byMethod)) byMethod[k] = (byMethod[k] ?? 0) + v;
      return { date: query.date, shifts: reports, salesCount: sum((x) => x.salesCount), netMinor: sum((x) => x.netMinor), vatMinor: sum((x) => x.vatMinor), discountMinor: sum((x) => x.discountMinor), byMethod };
    },
  );

  return r;
}
