import { formatAddress, includedTax, pickText, type LocalizedText } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import type { Tx } from "../../lib/db";
import { HttpError } from "../../lib/errors";
import { nextNumber } from "../../lib/numbering";
import { getSetting } from "../../lib/settings";
import { InvoiceError, morningClient } from "./morning";

/**
 * Invoices. Every paid order and till sale gets a tax invoice / receipt (חשבונית מס קבלה) numbered
 * from a gapless sequence in the same transaction as the payment; every refund gets a credit note.
 * When Morning is connected, a background job also issues the legal document there and stores its
 * number and link. Business invoices above the Tax Authority threshold are flagged as needing an
 * allocation number (מספר הקצאה), which the accounting provider obtains.
 */
export interface InvoiceLine {
  name: string;
  sku: string;
  quantity: number;
  unitMinor: number;
  discountMinor: number;
  totalMinor: number;
}

async function allocation(tx: Tx, companyNumber: string | null | undefined, netMinor: number) {
  if (!companyNumber) return "NOT_REQUIRED";
  const cfg = await getSetting(tx, "invoices");
  return netMinor > cfg.allocationThresholdMinor ? "REQUIRED" : "NOT_REQUIRED";
}

export async function invoiceForOrder(tx: Tx, orderId: string, actorId?: string | null) {
  const existing = await tx.invoice.findFirst({ where: { orderId, type: "TAX_INVOICE_RECEIPT" } });
  if (existing) return existing;
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  const lines: InvoiceLine[] = o.items.map((i) => ({
    name: pickText(i.name as LocalizedText, "he") || pickText(i.name as LocalizedText, "en"),
    sku: i.sku,
    quantity: i.quantity,
    unitMinor: i.unitPriceMinor,
    discountMinor: i.discountMinor,
    totalMinor: i.totalMinor,
  }));
  if (o.shippingMinor > 0) lines.push({ name: "Delivery / משלוח", sku: "DELIVERY", quantity: 1, unitMinor: o.shippingMinor, discountMinor: 0, totalMinor: o.shippingMinor });
  // Item lines already carry their share of every discount (bundle, promotion, points), so the
  // lines add up to the invoice total.
  const net = o.totalMinor - o.vatMinor;
  return tx.invoice.create({
    data: {
      number: await nextNumber(tx, "invoice"),
      type: "TAX_INVOICE_RECEIPT",
      orderId,
      customerName: o.companyName || o.name,
      customerCompanyNumber: o.companyNumber,
      customerAddress: o.shippingAddress ? formatAddress(o.shippingAddress as never) : null,
      lines: lines as never,
      netMinor: net,
      vatMinor: o.vatMinor,
      totalMinor: o.totalMinor,
      vatPercent: o.vatPercent,
      allocationStatus: await allocation(tx, o.companyNumber, net),
      createdById: actorId ?? null,
    },
  });
}

export async function invoiceForPosSale(tx: Tx, saleId: string, actorId?: string | null) {
  const existing = await tx.invoice.findFirst({ where: { posSaleId: saleId, type: "TAX_INVOICE_RECEIPT" } });
  if (existing) return existing;
  const s = await tx.posSale.findUniqueOrThrow({ where: { id: saleId }, include: { lines: true, customer: true } });
  const lines: InvoiceLine[] = s.lines.map((l) => ({
    name: pickText(l.name as LocalizedText, "he") || pickText(l.name as LocalizedText, "en"),
    sku: l.sku,
    quantity: l.quantity,
    unitMinor: l.unitPriceMinor,
    discountMinor: l.discountMinor,
    totalMinor: l.totalMinor,
  }));
  const net = s.totalMinor - s.vatMinor;
  return tx.invoice.create({
    data: {
      number: await nextNumber(tx, "invoice"),
      type: "TAX_INVOICE_RECEIPT",
      posSaleId: saleId,
      customerName: s.customer?.companyName || s.customer?.name || "Walk-in customer / לקוח מזדמן",
      customerCompanyNumber: s.customer?.companyNumber ?? null,
      lines: lines as never,
      netMinor: net,
      vatMinor: s.vatMinor,
      totalMinor: s.totalMinor,
      vatPercent: s.vatPercent,
      allocationStatus: await allocation(tx, s.customer?.companyNumber, net),
      createdById: actorId ?? null,
    },
  });
}

/** A credit note for money given back (returns, cancellations after payment). */
export async function creditNote(
  tx: Tx,
  input: { orderId?: string | null; posSaleId?: string | null; returnId?: string | null; customerName: string; companyNumber?: string | null; lines: InvoiceLine[]; totalMinor: number; vatPercent: number; actorId?: string | null },
) {
  if (input.totalMinor <= 0) throw new HttpError(400, "bad_amount", "A credit note needs a positive amount");
  const vat = includedTax(input.totalMinor, input.vatPercent);
  return tx.invoice.create({
    data: {
      number: await nextNumber(tx, "credit"),
      type: "CREDIT_NOTE",
      orderId: input.orderId ?? null,
      posSaleId: input.posSaleId ?? null,
      returnId: input.returnId ?? null,
      customerName: input.customerName,
      customerCompanyNumber: input.companyNumber ?? null,
      lines: input.lines as never,
      netMinor: input.totalMinor - vat,
      vatMinor: vat,
      totalMinor: input.totalMinor,
      vatPercent: input.vatPercent,
      createdById: input.actorId ?? null,
    },
  });
}

/**
 * Issues waiting invoices through Morning when it is connected and switched on. A document whose
 * request may have reached Morning without an answer is marked for a person to check, never resent.
 */
export async function syncInvoices(svc: Services, limit = 10) {
  const cfg = await getSetting(svc.db, "invoices");
  if (cfg.provider !== "morning" || !svc.env.MORNING_API_KEY || !svc.env.MORNING_API_SECRET) return 0;
  const client = morningClient({ mode: svc.env.MORNING_ENV === "production" ? "live" : "test", clientId: svc.env.MORNING_API_KEY, clientSecret: svc.env.MORNING_API_SECRET });
  const waiting = await svc.db.invoice.findMany({ where: { provider: null }, orderBy: { issuedAt: "asc" }, take: limit, include: { order: { include: { payments: true } }, posSale: { include: { payments: true } } } });
  let done = 0;
  for (const inv of waiting) {
    const claimed = await svc.db.invoice.updateMany({ where: { id: inv.id, provider: null }, data: { provider: "morning:sending" } });
    if (claimed.count === 0) continue;
    const payments = (inv.order?.payments ?? inv.posSale?.payments ?? []).filter((p) => p.status === "CAPTURED" || p.status === "PARTIALLY_REFUNDED" || p.status === "REFUNDED");
    let linked: string | undefined;
    if (inv.type === "CREDIT_NOTE") {
      const original = await svc.db.invoice.findFirst({ where: { type: "TAX_INVOICE_RECEIPT", orderId: inv.orderId ?? undefined, posSaleId: inv.posSaleId ?? undefined } });
      linked = original?.providerId ?? undefined;
    }
    try {
      const doc = await client.issue({
        kind: inv.type === "CREDIT_NOTE" ? "credit_note" : "invoice",
        lang: "he",
        date: inv.issuedAt.toISOString().slice(0, 10),
        client: { name: inv.customerName, taxId: inv.customerCompanyNumber, email: inv.order?.email, address: inv.customerAddress },
        lines: (inv.lines as unknown as InvoiceLine[]).map((l) => ({ description: l.name, sku: l.sku, quantity: l.quantity, unitMinor: l.quantity ? Math.round(l.totalMinor / l.quantity) : l.totalMinor })),
        vatPercent: inv.vatPercent,
        payments:
          inv.type === "CREDIT_NOTE"
            ? []
            : payments.map((p) => ({ date: (p.capturedAt ?? p.createdAt).toISOString().slice(0, 10), amountMinor: p.amountMinor, method: p.provider === "CASH" ? "cash" : p.provider === "GIFT_CARD" || p.provider === "STORE_CREDIT" ? "other" : "card", last4: p.cardLast4, installments: p.installments })),
        linkedDocumentId: linked,
        remarks: `Orbyte ${inv.number}`,
      });
      await svc.db.invoice.update({ where: { id: inv.id }, data: { provider: "morning", providerId: doc.id, providerUrl: doc.url } });
      done++;
    } catch (err) {
      const uncertain = err instanceof InvoiceError && err.uncertain;
      await svc.db.invoice.update({ where: { id: inv.id }, data: { provider: uncertain ? "morning:check" : null } });
      svc.logger.warn({ err, invoice: inv.number }, uncertain ? "invoice may have been issued in Morning: check by hand" : "Morning invoice failed");
      if (!uncertain) break;
    }
  }
  return done;
}
