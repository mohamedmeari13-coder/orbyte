import { randomInt } from "node:crypto";
import { canMove, normalizeImei, normalizeSerial, parsePhone, REPAIR_FLOW, REPAIR_STATUS_LABELS, type RepairStatus } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { friendlyCode, randomToken, safeEqual, sha256 } from "../../lib/crypto";
import type { Tx } from "../../lib/db";
import { HttpError } from "../../lib/errors";
import { nextNumber } from "../../lib/numbering";
import { getSetting } from "../../lib/settings";
import { publishStock, StockEffects, takeStock } from "../inventory/service";
import { notifyCustomer } from "../notifications/outbox";

/**
 * Repairs and warranty. A ticket follows a device from the counter to collection: intake (owner,
 * IMEI or serial, condition, photos, accessories), warranty check, diagnosis, a quote the customer
 * approves online or by phone, parts taken from stock, testing, and collection with a code printed
 * on the intake receipt. Customers follow it online with the ticket code and their phone digits.
 */

export const trackUrl = (svc: Services, code: string, locale = "ar") => `${svc.env.PUBLIC_WEB_URL}/${locale}/repairs?code=${code}`;

async function contactOf(tx: Tx, customerId: string) {
  const c = await tx.customer.findUniqueOrThrow({ where: { id: customerId } });
  return { email: c.email, phone: c.phone, locale: c.locale, customerId: c.id, smsOptIn: c.smsOptIn, whatsappOptIn: c.whatsappOptIn, name: c.name };
}

/** Is this device still under a warranty the store gave (sale or earlier repair)? */
export async function warrantyFor(tx: Tx | Services["db"], imei: string | null, serial: string | null, now: Date) {
  if (!imei && !serial) return { status: "UNKNOWN" as const, warranty: null };
  const w = await tx.warranty.findFirst({ where: { voidedAt: null, OR: [...(imei ? [{ imei }] : []), ...(serial ? [{ serial }] : [])] }, orderBy: { endsAt: "desc" } });
  if (!w) return { status: "NOT_FOUND" as const, warranty: null };
  return { status: w.endsAt > now ? ("IN_WARRANTY" as const) : ("EXPIRED" as const), warranty: w };
}

export interface IntakeInput {
  customer: { id?: string; name?: string; phone?: string; email?: string };
  branchId: string;
  deviceType: string;
  brand: string;
  model: string;
  imei?: string;
  serial?: string;
  color?: string;
  accessories: string[];
  condition: Record<string, string | boolean>;
  conditionNotes?: string;
  issue: string;
  estimateMinor?: number;
  depositMinor?: number;
  priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  promisedAt?: Date;
  technicianId?: string;
}

export async function intake(svc: Services, input: IntakeInput, actor: { employeeId: string; userId: string }) {
  const now = svc.now();
  const imei = input.imei ? normalizeImei(input.imei) : null;
  if (input.imei && !imei) throw new HttpError(400, "bad_imei", "This IMEI is not valid (15 digits with a correct check digit)");
  const serial = input.serial ? normalizeSerial(input.serial) : null;
  const collectionCode = String(randomInt(100000, 1000000));
  const result = await svc.db.$transaction(async (tx) => {
    let customerId = input.customer.id;
    if (!customerId) {
      const phone = input.customer.phone ? parsePhone(input.customer.phone)?.e164 : undefined;
      if (!phone || !input.customer.name) throw new HttpError(400, "customer_required", "Name and an Israeli phone number are required");
      input.customer.phone = phone;
      const found = (await tx.customer.findUnique({ where: { phone } })) ?? (input.customer.email ? await tx.customer.findUnique({ where: { email: input.customer.email.toLowerCase() } }) : null);
      customerId = found?.id ?? (await tx.customer.create({ data: { name: input.customer.name, phone: input.customer.phone, email: input.customer.email?.toLowerCase() || null, source: "REPAIR" } })).id;
    }
    const unit = imei || serial ? await tx.serialUnit.findFirst({ where: { OR: [...(imei ? [{ imei }, { imei2: imei }] : []), ...(serial ? [{ serial }] : [])] } }) : null;
    const w = await warrantyFor(tx, imei, serial, now);
    const ticket = await tx.repairTicket.create({
      data: {
        number: await nextNumber(tx, "repair"),
        publicCode: friendlyCode(8),
        customerId,
        branchId: input.branchId,
        deviceType: input.deviceType,
        brand: input.brand,
        model: input.model,
        imei,
        serial,
        serialUnitId: unit?.id ?? null,
        color: input.color,
        accessories: input.accessories,
        condition: input.condition as never,
        conditionNotes: input.conditionNotes,
        issue: input.issue,
        priority: input.priority,
        estimateMinor: input.estimateMinor,
        depositMinor: input.depositMinor ?? 0,
        promisedAt: input.promisedAt,
        technicianId: input.technicianId,
        warrantyId: w.warranty?.id ?? null,
        warrantyStatus: w.status,
        collectionCodeHash: sha256(collectionCode),
        createdById: actor.employeeId,
        events: { create: { status: "RECEIVED", note: "Device received", actorId: actor.userId } },
      },
    });
    if (unit) await tx.serialUnit.update({ where: { id: unit.id }, data: { status: unit.status === "SOLD" ? "IN_REPAIR" : unit.status } });
    const c = await contactOf(tx, customerId);
    await notifyCustomer(tx, c, "repair_received", { name: c.name, number: ticket.number, device: `${input.brand} ${input.model}`.trim(), code: ticket.publicCode, url: trackUrl(svc, ticket.publicCode, c.locale) });
    return ticket;
  });
  svc.events.publish({ type: "repair.updated", ticketId: result.id, number: result.number, status: result.status });
  // The collection code is shown once, for the intake receipt; only its hash is kept.
  return { ticket: result, collectionCode };
}

export async function moveRepair(svc: Services, ticketId: string, to: RepairStatus, opts: { actorId: string; note?: string; visible?: boolean; diagnosis?: string }) {
  const out = await svc.db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "RepairTicket" WHERE "id" = ${ticketId} FOR UPDATE`;
    const t = await tx.repairTicket.findUniqueOrThrow({ where: { id: ticketId }, include: { branch: true } });
    const from = t.status as RepairStatus;
    if (!canMove(REPAIR_FLOW, from, to)) throw new HttpError(409, "bad_transition", `A repair that is ${from} cannot become ${to}`);
    if (to === "AWAITING_APPROVAL" || to === "COLLECTED" || to === "APPROVED" || to === "DECLINED") throw new HttpError(400, "use_dedicated_action", "Use the quote, decision or collection action for this");
    const now = svc.now();
    await tx.repairTicket.update({ where: { id: ticketId }, data: { status: to, diagnosis: opts.diagnosis ?? undefined, ...(to === "READY" ? { completedAt: now } : {}) } });
    await tx.repairEvent.create({ data: { ticketId, status: to, note: opts.note?.slice(0, 1000), visibleToCustomer: opts.visible ?? true, actorId: opts.actorId } });
    const c = await contactOf(tx, t.customerId);
    if (to === "READY") {
      const due = Math.max(0, (t.finalMinor ?? t.quoteMinor ?? 0) - t.depositMinor);
      await notifyCustomer(tx, c, "repair_ready", { name: c.name, number: t.number, device: `${t.brand} ${t.model}`.trim(), branch: (t.branch.name as Record<string, string>)[c.locale] ?? t.branch.city, dueMinor: t.warrantyStatus === "IN_WARRANTY" ? 0 : due, url: trackUrl(svc, t.publicCode, c.locale) });
    } else if (["IN_REPAIR", "WAITING_PARTS", "CANCELLED"].includes(to) && (opts.visible ?? true)) {
      const label = REPAIR_STATUS_LABELS[to];
      await notifyCustomer(tx, c, "repair_status", { name: c.name, number: t.number, statusEn: label.en, statusAr: label.ar, statusHe: label.he, url: trackUrl(svc, t.publicCode, c.locale) });
    }
    if (to === "CANCELLED" && t.serialUnitId) await tx.serialUnit.updateMany({ where: { id: t.serialUnitId, status: "IN_REPAIR" }, data: { status: "SOLD" } });
    return { number: t.number };
  });
  svc.events.publish({ type: "repair.updated", ticketId, number: out.number, status: to });
}

export interface QuoteLineInput {
  kind: "LABOUR" | "PART" | "OTHER";
  description: string;
  variantId?: string;
  quantity: number;
  unitPriceMinor: number;
}

/** Sends the customer a quote with a private approval link. */
export async function sendQuote(svc: Services, ticketId: string, lines: QuoteLineInput[], diagnosis: string, actorId: string) {
  const token = randomToken(24);
  const out = await svc.db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "RepairTicket" WHERE "id" = ${ticketId} FOR UPDATE`;
    const t = await tx.repairTicket.findUniqueOrThrow({ where: { id: ticketId } });
    if (!canMove(REPAIR_FLOW, t.status as RepairStatus, "AWAITING_APPROVAL")) throw new HttpError(409, "bad_transition", "A quote can be sent after diagnosis");
    const costs = await tx.productVariant.findMany({ where: { id: { in: lines.map((l) => l.variantId).filter((v): v is string => Boolean(v)) } }, select: { id: true, costMinor: true } });
    await tx.repairQuoteLine.deleteMany({ where: { ticketId } });
    await tx.repairQuoteLine.createMany({
      data: lines.map((l, i) => ({ ticketId, kind: l.kind, description: l.description.slice(0, 200), variantId: l.variantId ?? null, quantity: l.quantity, unitPriceMinor: l.unitPriceMinor, costMinor: costs.find((c) => c.id === l.variantId)?.costMinor ?? 0, position: i })),
    });
    const total = lines.reduce((n, l) => n + l.quantity * l.unitPriceMinor, 0);
    const cfg = await getSetting(tx, "repairs");
    await tx.repairTicket.update({ where: { id: ticketId }, data: { status: "AWAITING_APPROVAL", diagnosis, quoteMinor: total, quoteSentAt: svc.now(), approvalTokenHash: sha256(token) } });
    await tx.repairEvent.create({ data: { ticketId, status: "AWAITING_APPROVAL", note: `Quote sent, valid ${cfg.quoteValidDays} days`, actorId } });
    const c = await contactOf(tx, t.customerId);
    await notifyCustomer(tx, c, "repair_quote", { name: c.name, number: t.number, diagnosis, totalMinor: total, url: `${trackUrl(svc, t.publicCode, c.locale)}&approve=${token}` });
    return { number: t.number, total };
  });
  svc.events.publish({ type: "repair.updated", ticketId, number: out.number, status: "AWAITING_APPROVAL" });
  return { quoteMinor: out.total };
}

/** The customer's answer to a quote: online with the link from the message, or by phone (staff). */
export async function decideQuote(svc: Services, ticketId: string, approve: boolean, via: { token?: string; actorId?: string; channel: "ONLINE" | "PHONE" | "IN_STORE" }) {
  const out = await svc.db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "RepairTicket" WHERE "id" = ${ticketId} FOR UPDATE`;
    const t = await tx.repairTicket.findUniqueOrThrow({ where: { id: ticketId } });
    if (t.status !== "AWAITING_APPROVAL") throw new HttpError(409, "no_open_quote", "There is no quote waiting for an answer");
    if (via.token !== undefined && (!t.approvalTokenHash || !safeEqual(sha256(via.token), t.approvalTokenHash))) throw new HttpError(403, "bad_link", "This approval link is not valid");
    const cfg = await getSetting(tx, "repairs");
    if (via.channel === "ONLINE" && t.quoteSentAt && svc.now().getTime() - t.quoteSentAt.getTime() > cfg.quoteValidDays * 86_400_000) throw new HttpError(409, "quote_expired", "This quote has expired; please contact the store");
    const now = svc.now();
    const to = approve ? "APPROVED" : "DECLINED";
    await tx.repairTicket.update({ where: { id: ticketId }, data: { status: to, approvalTokenHash: null, approvalChannel: via.channel, ...(approve ? { approvedAt: now, finalMinor: t.quoteMinor } : { declinedAt: now }) } });
    await tx.repairEvent.create({ data: { ticketId, status: to, note: `${approve ? "Approved" : "Declined"} (${via.channel.toLowerCase().replace("_", " ")})`, actorId: via.actorId } });
    return { number: t.number };
  });
  svc.events.publish({ type: "repair.updated", ticketId, number: out.number, status: approve ? "APPROVED" : "DECLINED" });
}

/** A part fitted to the device: it leaves the branch's stock now. */
export async function usePart(svc: Services, ticketId: string, input: { variantId: string; warehouseId: string; quantity: number }, actorId: string) {
  const effects = new StockEffects();
  await svc.db.$transaction(async (tx) => {
    const t = await tx.repairTicket.findUniqueOrThrow({ where: { id: ticketId } });
    if (["COLLECTED", "CANCELLED", "DECLINED"].includes(t.status)) throw new HttpError(409, "closed", "This repair is closed");
    const cost = await takeStock(tx, effects, { variantId: input.variantId, warehouseId: input.warehouseId, quantity: input.quantity, reason: "REPAIR_PART", refType: "repair", refId: ticketId, actorId });
    await tx.repairPart.create({ data: { ticketId, variantId: input.variantId, warehouseId: input.warehouseId, quantity: input.quantity, costMinor: cost, actorId } });
    await tx.repairEvent.create({ data: { ticketId, note: `Part fitted (${input.quantity})`, visibleToCustomer: false, actorId } });
  });
  await publishStock(svc, effects);
}

/** Hands the device back: checks the collection code, closes the ticket and starts the repair warranty. */
export async function collect(svc: Services, ticketId: string, input: { code?: string; overrideReason?: string; collectedByName: string; posSaleId?: string; actorId: string }) {
  const out = await svc.db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "RepairTicket" WHERE "id" = ${ticketId} FOR UPDATE`;
    const t = await tx.repairTicket.findUniqueOrThrow({ where: { id: ticketId }, include: { quoteLines: true } });
    if (t.status !== "READY") throw new HttpError(409, "not_ready", "The device is not ready for collection");
    const codeOk = input.code && t.collectionCodeHash && safeEqual(sha256(input.code.trim()), t.collectionCodeHash);
    if (!codeOk && !input.overrideReason) throw new HttpError(403, "bad_code", "The collection code does not match. Check ID and give a reason to hand it over anyway.");
    const due = t.warrantyStatus === "IN_WARRANTY" ? 0 : Math.max(0, (t.finalMinor ?? 0) - t.depositMinor);
    if (due > 0 && !input.posSaleId && !t.posSaleId) throw new HttpError(409, "payment_required", "Take the payment at the till first, then collect");
    const now = svc.now();
    const cfg = await getSetting(tx, "repairs");
    await tx.repairTicket.update({ where: { id: ticketId }, data: { status: "COLLECTED", collectedAt: now, collectedByName: input.collectedByName, posSaleId: input.posSaleId ?? t.posSaleId } });
    await tx.repairEvent.create({ data: { ticketId, status: "COLLECTED", note: codeOk ? "Collected with code" : `Collected without code: ${input.overrideReason}`, actorId: input.actorId } });
    if (t.approvedAt && t.quoteLines.length && cfg.repairWarrantyDays > 0) {
      await tx.warranty.create({
        data: { customerId: t.customerId, kind: "REPAIR", repairTicketId: t.id, serialUnitId: t.serialUnitId, imei: t.imei, serial: t.serial, productName: { en: `${t.brand} ${t.model} repair`, ar: `تصليح ${t.brand} ${t.model}`, he: `תיקון ${t.brand} ${t.model}` } as never, startsAt: now, endsAt: new Date(now.getTime() + cfg.repairWarrantyDays * 86_400_000), terms: t.quoteLines.map((l) => l.description).join(", ").slice(0, 500) },
      });
    }
    if (t.serialUnitId) await tx.serialUnit.updateMany({ where: { id: t.serialUnitId, status: "IN_REPAIR" }, data: { status: "SOLD" } });
    return { number: t.number };
  });
  svc.events.publish({ type: "repair.updated", ticketId, number: out.number, status: "COLLECTED" });
}

/** What a customer sees online (needs the ticket code and the last four digits of their phone). */
export async function publicView(svc: Services, code: string, phoneLast4: string, locale: "ar" | "he" | "en") {
  const t = await svc.db.repairTicket.findUnique({
    where: { publicCode: code.toUpperCase() },
    include: { customer: { select: { phone: true } }, events: { where: { visibleToCustomer: true }, orderBy: { createdAt: "asc" } }, quoteLines: { orderBy: { position: "asc" } }, branch: true },
  });
  if (!t || !t.customer.phone || !safeEqual(t.customer.phone.slice(-4), phoneLast4)) throw new HttpError(404, "not_found", "No repair matches this code and phone number");
  const label = (s: string) => (REPAIR_STATUS_LABELS[s as RepairStatus] ?? { en: s })[locale] ?? s;
  return {
    number: t.number,
    device: `${t.brand} ${t.model}`.trim(),
    deviceType: t.deviceType,
    status: t.status,
    statusLabel: label(t.status),
    issue: t.issue,
    diagnosis: t.status === "RECEIVED" ? null : t.diagnosis,
    warrantyStatus: t.warrantyStatus,
    promisedAt: t.promisedAt?.toISOString() ?? null,
    branch: { name: (t.branch.name as Record<string, string>)[locale] ?? t.branch.city, phone: t.branch.phone, address: t.branch.address, hours: t.branch.hours },
    quote: t.quoteMinor !== null ? { totalMinor: t.quoteMinor, lines: t.quoteLines.map((l) => ({ description: l.description, quantity: l.quantity, unitPriceMinor: l.unitPriceMinor })), awaiting: t.status === "AWAITING_APPROVAL", sentAt: t.quoteSentAt?.toISOString() ?? null } : null,
    depositMinor: t.depositMinor,
    timeline: t.events.map((e) => ({ status: e.status, label: e.status ? label(e.status) : null, note: e.status ? null : e.note, at: e.createdAt.toISOString() })),
    createdAt: t.createdAt.toISOString(),
  };
}
