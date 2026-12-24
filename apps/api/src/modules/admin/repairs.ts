import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { type LocalizedText, phoneSchema, pickText, REPAIR_FLOW, REPAIR_STATUS_LABELS, REPAIR_STATUSES, type RepairStatus } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { audit } from "../../lib/audit";
import { badRequest, HttpError, notFound } from "../../lib/errors";
import { idParams, ok, route } from "../../lib/http";
import { getSetting } from "../../lib/settings";
import { saveMedia } from "../media/service";
import { collect, decideQuote, intake, moveRepair, sendQuote, trackUrl, usePart, warrantyFor } from "../repairs/service";

const T = ["Admin: repairs"];

export function repairAdminRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 1 } });

  route(
    r,
    svc,
    { method: "get", path: "/api/v1/admin/repairs", summary: "Repair tickets (board or list)", tags: T, access: "staff", permission: "repairs.view", query: z.object({ status: z.enum(REPAIR_STATUSES).optional(), open: z.enum(["1"]).optional(), branchId: z.string().max(40).optional(), technicianId: z.string().max(40).optional(), q: z.string().trim().max(60).optional(), page: z.coerce.number().int().min(1).max(2000).default(1) }) },
    async ({ req, query }) => {
      const q = query.q;
      const where = {
        status: query.status ?? (query.open ? { notIn: ["COLLECTED", "CANCELLED"] } : undefined),
        branchId: query.branchId,
        technicianId: query.technicianId,
        ...(q ? { OR: [{ number: q.toUpperCase() }, { publicCode: q.toUpperCase() }, { imei: q.replace(/\D/g, "") || "~" }, { serial: q }, { customer: { phone: { contains: q.replace(/\D/g, "").slice(-9) || "~" } } }, { customer: { name: { contains: q, mode: "insensitive" as const } } }] } : {}),
      };
      const [total, rows] = await Promise.all([
        db.repairTicket.count({ where }),
        db.repairTicket.findMany({ where, orderBy: [{ priority: "desc" }, { updatedAt: "desc" }], skip: (query.page - 1) * 60, take: 60, include: { customer: { select: { name: true, phone: true } }, technician: { include: { user: { select: { name: true } } } }, branch: { select: { code: true } } } }),
      ]);
      return {
        total,
        rows: rows.map((t) => ({ id: t.id, number: t.number, publicCode: t.publicCode, status: t.status, statusLabel: pickText(REPAIR_STATUS_LABELS[t.status as RepairStatus], req.ctx.locale), priority: t.priority, device: `${t.brand} ${t.model}`, deviceType: t.deviceType, issue: t.issue, customer: t.customer, technician: t.technician?.user.name ?? null, branch: t.branch.code, warrantyStatus: t.warrantyStatus, quoteMinor: t.quoteMinor, promisedAt: t.promisedAt, createdAt: t.createdAt, updatedAt: t.updatedAt, isDemo: t.isDemo })),
      };
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/admin/repairs/:id", summary: "A repair ticket with history, quote, parts and photos", tags: T, access: "staff", permission: "repairs.view", params: idParams }, async ({ req, params }) => {
    const t = await db.repairTicket.findUnique({
      where: { id: params.id },
      include: { customer: true, branch: { select: { code: true, name: true } }, technician: { include: { user: { select: { name: true } } } }, events: { orderBy: { createdAt: "asc" } }, quoteLines: { orderBy: { position: "asc" } }, parts: { include: { variant: { select: { sku: true } } } }, photos: { include: { media: true } }, warranty: true, posSale: { select: { id: true, number: true } } },
    });
    if (!t) throw notFound();
    const history = t.imei || t.serial ? await db.repairTicket.findMany({ where: { id: { not: t.id }, OR: [...(t.imei ? [{ imei: t.imei }] : []), ...(t.serial ? [{ serial: t.serial }] : [])] }, select: { id: true, number: true, issue: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" } }) : [];
    const showCost = req.ctx.staff!.permissions.has("costs.view");
    return {
      ...t,
      approvalTokenHash: undefined,
      collectionCodeHash: undefined,
      statusLabel: pickText(REPAIR_STATUS_LABELS[t.status as RepairStatus], req.ctx.locale),
      next: REPAIR_FLOW[t.status as RepairStatus],
      trackUrl: trackUrl(svc, t.publicCode, t.customer.locale),
      quoteLines: t.quoteLines.map((l) => ({ ...l, costMinor: showCost ? l.costMinor : null })),
      parts: t.parts.map((p) => ({ ...p, costMinor: showCost ? p.costMinor : null })),
      photos: t.photos.map((p) => ({ id: p.id, stage: p.stage, caption: p.caption, url: `/api/v1/admin/repairs/${t.id}/photos/${p.id}` })),
      deviceHistory: history,
    };
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/warranty-check", summary: "Is a device under a warranty the store gave? (by IMEI or serial number)", tags: T, access: "staff", permission: ["repairs.view", "pos.refund"], query: z.object({ imei: z.string().max(20).optional(), serial: z.string().max(40).optional() }) }, async ({ query }) => {
    const res = await warrantyFor(db, query.imei?.replace(/\D/g, "") || null, query.serial?.trim() || null, svc.now());
    return { status: res.status, warranty: res.warranty };
  });

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/admin/repairs",
      summary: "Take in a device for repair (returns the collection code once, for the receipt)",
      tags: T,
      access: "staff",
      permission: "repairs.manage",
      status: 201,
      body: z.object({
        customer: z.object({ id: z.string().max(40).optional(), name: z.string().trim().max(100).optional(), phone: phoneSchema.optional(), email: z.string().email().max(200).optional() }),
        branchId: z.string().max(40),
        deviceType: z.enum(["PHONE", "TABLET", "LAPTOP", "DESKTOP", "CONSOLE", "WATCH", "AUDIO", "OTHER"]),
        brand: z.string().trim().min(1).max(60),
        model: z.string().trim().min(1).max(100),
        imei: z.string().max(20).optional(),
        serial: z.string().max(40).optional(),
        color: z.string().max(40).optional(),
        accessories: z.array(z.string().max(40)).max(20).default([]),
        condition: z.record(z.string().max(40), z.union([z.string().max(100), z.boolean()])).default({}),
        conditionNotes: z.string().max(2000).optional(),
        issue: z.string().trim().min(3).max(2000),
        estimateMinor: z.number().int().min(0).optional(),
        depositMinor: z.number().int().min(0).optional(),
        priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
        promisedAt: z.coerce.date().optional(),
        technicianId: z.string().max(40).optional(),
      }),
    },
    async ({ req, body }) => {
      if (!body.customer.id && !(body.customer.name && body.customer.phone)) throw badRequest("customer_needed", "Choose a customer or enter a name and phone number");
      const out = await intake(svc, body, { employeeId: req.ctx.staff!.employeeId, userId: req.ctx.staff!.id });
      await audit(svc, req, { action: "repair.intake", entity: "RepairTicket", entityId: out.ticket.id, summary: out.ticket.number });
      return { id: out.ticket.id, number: out.ticket.number, publicCode: out.ticket.publicCode, collectionCode: out.collectionCode, warrantyStatus: out.ticket.warrantyStatus };
    },
  );

  route(r, svc, { method: "patch", path: "/api/v1/admin/repairs/:id", summary: "Assign a technician, change priority, promised date or internal notes", tags: T, access: "staff", permission: "repairs.manage", params: idParams, body: z.object({ technicianId: z.string().max(40).nullable().optional(), priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional(), promisedAt: z.coerce.date().nullable().optional(), conditionNotes: z.string().max(2000).optional() }) }, async ({ req, params, body }) => {
    await db.repairTicket.update({ where: { id: params.id }, data: body });
    if (body.technicianId !== undefined) await db.repairEvent.create({ data: { ticketId: params.id, note: body.technicianId ? "Technician assigned" : "Technician removed", visibleToCustomer: false, actorId: req.ctx.staff!.id } });
    await audit(svc, req, { action: "repair.update", entity: "RepairTicket", entityId: params.id, after: body });
    return ok;
  });

  route(r, svc, { method: "post", path: "/api/v1/admin/repairs/:id/status", summary: "Move a repair on (diagnosing, in repair, waiting for parts, testing, ready, cancelled)", tags: T, access: "staff", permission: "repairs.manage", params: idParams, body: z.object({ status: z.enum(REPAIR_STATUSES), note: z.string().max(1000).optional(), visible: z.boolean().default(true), diagnosis: z.string().max(2000).optional() }) }, async ({ req, params, body }) => {
    await moveRepair(svc, params.id, body.status, { actorId: req.ctx.staff!.id, note: body.note, visible: body.visible, diagnosis: body.diagnosis });
    await audit(svc, req, { action: "repair.status", entity: "RepairTicket", entityId: params.id, summary: body.status });
    return ok;
  });

  route(r, svc, { method: "post", path: "/api/v1/admin/repairs/:id/notes", summary: "Add a note (internal, or shown to the customer)", tags: T, access: "staff", permission: "repairs.manage", params: idParams, body: z.object({ note: z.string().trim().min(1).max(1000), visible: z.boolean().default(false) }) }, async ({ req, params, body }) => {
    await db.repairEvent.create({ data: { ticketId: params.id, note: body.note, visibleToCustomer: body.visible, actorId: req.ctx.staff!.id } });
    return ok;
  });

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/repairs/:id/quote", summary: "Send the customer a quote with an approval link", tags: T, access: "staff", permission: "repairs.quote", params: idParams, body: z.object({ diagnosis: z.string().trim().min(3).max(2000), lines: z.array(z.object({ kind: z.enum(["LABOUR", "PART", "OTHER"]), description: z.string().trim().min(2).max(200), variantId: z.string().max(40).optional(), quantity: z.number().int().min(1).max(50), unitPriceMinor: z.number().int().min(0).max(10_000_000) })).min(1).max(30) }) },
    async ({ req, params, body }) => {
      const out = await sendQuote(svc, params.id, body.lines, body.diagnosis, req.ctx.staff!.id);
      await audit(svc, req, { action: "repair.quote", entity: "RepairTicket", entityId: params.id, summary: `${out.quoteMinor / 100}` });
      return out;
    },
  );

  route(r, svc, { method: "post", path: "/api/v1/admin/repairs/:id/decision", summary: "Record the customer's answer given by phone or in the store", tags: T, access: "staff", permission: "repairs.manage", params: idParams, body: z.object({ approve: z.boolean(), channel: z.enum(["PHONE", "IN_STORE"]) }) }, async ({ req, params, body }) => {
    await decideQuote(svc, params.id, body.approve, { actorId: req.ctx.staff!.id, channel: body.channel });
    await audit(svc, req, { action: body.approve ? "repair.approve" : "repair.decline", entity: "RepairTicket", entityId: params.id, summary: body.channel });
    return ok;
  });

  route(r, svc, { method: "post", path: "/api/v1/admin/repairs/:id/parts", summary: "Fit a spare part from stock", tags: T, access: "staff", permission: "repairs.manage", params: idParams, body: z.object({ variantId: z.string().max(40), warehouseId: z.string().max(40), quantity: z.number().int().min(1).max(50) }) }, async ({ req, params, body }) => {
    await usePart(svc, params.id, body, req.ctx.staff!.id);
    await audit(svc, req, { action: "repair.part", entity: "RepairTicket", entityId: params.id, summary: `${body.quantity} × ${body.variantId}` });
    return ok;
  });

  route(r, svc, { method: "post", path: "/api/v1/admin/repairs/:id/collect", summary: "Hand the device back (collection code, or a reason after checking ID)", tags: T, access: "staff", permission: "repairs.manage", params: idParams, body: z.object({ code: z.string().regex(/^\d{6}$/).optional(), overrideReason: z.string().trim().min(5).max(300).optional(), collectedByName: z.string().trim().min(2).max(100) }) }, async ({ req, params, body }) => {
    await collect(svc, params.id, { ...body, actorId: req.ctx.staff!.id });
    await audit(svc, req, { action: "repair.collect", entity: "RepairTicket", entityId: params.id, summary: body.overrideReason ? `without code: ${body.overrideReason}` : "with code" });
    return ok;
  });

  // Intake and diagnosis photos are private: kept out of the public media area, shown only to staff.
  r.post("/api/v1/admin/repairs/:id/photos", async (req, res, next) => {
    try {
      const staff = req.ctx.staff;
      if (!staff) throw new HttpError(401, "staff_unauthorized", "Sign in to continue");
      if (!staff.permissions.has("repairs.manage")) throw new HttpError(403, "forbidden");
      const ticket = await db.repairTicket.findUnique({ where: { id: String(req.params.id) } });
      if (!ticket) throw notFound();
      await new Promise<void>((resolve, reject) => upload.single("file")(req, res, (err: unknown) => (err ? reject(badRequest("upload_failed", "The photo is too large (15 MB at most)")) : resolve())));
      if (!req.file) throw badRequest("no_file", "Choose a photo");
      const media = await saveMedia(svc, req.file.buffer, { isPrivate: true, actorId: staff.id, folder: `repairs/${ticket.number}`, allow: ["image"] });
      const stage = ["INTAKE", "DIAGNOSIS", "COMPLETE"].includes(String(req.body?.stage)) ? String(req.body.stage) : "INTAKE";
      const photo = await db.repairPhoto.create({ data: { ticketId: ticket.id, mediaId: media.id, stage, caption: typeof req.body?.caption === "string" ? req.body.caption.slice(0, 200) : null } });
      res.status(201).json({ id: photo.id });
    } catch (err) {
      next(err);
    }
  });

  r.get("/api/v1/admin/repairs/:id/photos/:photoId", async (req, res, next) => {
    try {
      const staff = req.ctx.staff;
      if (!staff?.permissions.has("repairs.view")) throw new HttpError(403, "forbidden");
      const photo = await db.repairPhoto.findFirst({ where: { id: String(req.params.photoId), ticketId: String(req.params.id) }, include: { media: true } });
      if (!photo) throw notFound();
      const data = await svc.storage.get(photo.media.storageKey, true);
      if (!data) throw notFound();
      res.setHeader("Content-Type", photo.media.mime);
      res.setHeader("Cache-Control", "private, max-age=300");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.end(data);
    } catch (err) {
      next(err);
    }
  });

  // The intake receipt: ticket number, tracking code, condition and the collection code.
  // GET prints it without the collection code; the admin posts the code (never in the address) to print it once.
  const receipt = async (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
    try {
      const staff = req.ctx.staff;
      if (!staff?.permissions.has("repairs.view")) throw new HttpError(403, "forbidden");
      const t = await db.repairTicket.findUnique({ where: { id: String(req.params.id) }, include: { customer: true, branch: true } });
      if (!t) throw notFound();
      const store = await getSetting(db, "store");
      const lang = (["he", "ar", "en"].includes(String(req.query.lang)) ? String(req.query.lang) : t.customer.locale) as "he" | "ar" | "en";
      const posted = req.method === "POST" ? String((req.body as { code?: unknown })?.code ?? "") : "";
      const code = /^\d{6}$/.test(posted) ? posted : null;
      const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
      const L = (en: string, ar: string, he: string) => ({ en, ar, he })[lang];
      const cond = Object.entries(t.condition as Record<string, string | boolean>).map(([k, v]) => `<li>${esc(k)}: ${esc(String(v))}</li>`).join("");
      res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'");
      res.type("html").send(`<!doctype html><html dir="${lang === "en" ? "ltr" : "rtl"}" lang="${lang}"><meta charset="utf-8"><title>${esc(t.number)}</title><style>body{font-family:Arial;width:72mm;margin:0 auto;font-size:11px}h1{font-size:15px;text-align:center}p{margin:3px 0}.big{font-size:20px;font-weight:bold;letter-spacing:2px;text-align:center}@media print{button{display:none}}</style><button onclick="print()">Print</button>
<h1>${esc(pickText(store.name as LocalizedText, lang))} · ${L("Repair lab", "مختبر التصليح", "מעבדה")}</h1>
<p>${esc(pickText(t.branch.name as LocalizedText, lang))} ${t.branch.phone ? `· ${esc(t.branch.phone)}` : ""}</p><hr>
<p>${L("Ticket", "التذكرة", "כרטיס")}: <b>${esc(t.number)}</b> · ${t.createdAt.toLocaleDateString(`${lang}-IL`, { timeZone: "Asia/Jerusalem" })}</p>
<p>${esc(t.customer.name)} · ${esc(t.customer.phone ?? "")}</p>
<p>${esc(t.brand)} ${esc(t.model)} ${t.imei ? `· IMEI ${esc(t.imei)}` : ""} ${t.serial ? `· S/N ${esc(t.serial)}` : ""}</p>
<p>${L("Issue", "المشكلة", "תקלה")}: ${esc(t.issue)}</p><ul>${cond}</ul>${t.conditionNotes ? `<p>${esc(t.conditionNotes)}</p>` : ""}
<p>${L("Accessories left", "الملحقات المستلمة", "אביזרים שנמסרו")}: ${esc(t.accessories.join(", ") || "—")}</p><hr>
<p>${L("Follow online with code", "تابع عبر الإنترنت بالرمز", "מעקב באתר עם הקוד")}:</p><p class="big">${esc(t.publicCode)}</p>
${code ? `<p>${L("Collection code (bring it to pick up)", "رمز الاستلام (أحضره عند الاستلام)", "קוד איסוף (יש להציג באיסוף)")}:</p><p class="big">${esc(code)}</p>` : ""}
<p>${esc(trackUrl(svc, t.publicCode, lang))}</p></html>`);
    } catch (err) {
      next(err);
    }
  };
  r.get("/api/v1/admin/repairs/:id/receipt", receipt);
  r.post("/api/v1/admin/repairs/:id/receipt", receipt);

  return r;
}
