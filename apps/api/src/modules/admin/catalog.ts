import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { CATEGORY_KINDS, CONDITIONS, formatMoney, internalBarcode, localizedText, MATERIALS, normalizeBarcode, pickText, requiredLocalizedText, SPECS, TEMPLATES, validSpecValue, type LocalizedText } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { audit } from "../../lib/audit";
import { ean13Svg } from "../../lib/barcode";
import { badRequest, conflict, HttpError, notFound } from "../../lib/errors";
import { describeRoute, idParams, ok, route } from "../../lib/http";
import { nextValue } from "../../lib/numbering";
import { refreshSearchDoc } from "../../lib/search-index";
import { clearHomeCache } from "../catalog/home";
import { specColumns } from "../catalog/listing";
import { picture } from "../catalog/serialize";
import { clearCatalogCache } from "../catalog/service";
import { saveMedia } from "../media/service";
import { clearSearchCache } from "../search/service";

const T = ["Admin: catalogue"];
const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lower-case letters, numbers and dashes").max(120);
const money = z.number().int().min(0).max(100_000_000);
const specMap = z.record(z.string().max(60), z.unknown());

const variantBody = z.object({
  id: z.string().max(40).optional(),
  sku: z.string().trim().min(2).max(60),
  barcode: z.string().trim().max(20).nullable().optional(),
  name: localizedText(80).optional(),
  options: z.record(z.string().max(30), z.string().max(60)).default({}),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  priceMinor: money,
  compareAtMinor: money.nullable().optional(),
  costMinor: money.optional(),
  weightGrams: z.number().int().min(0).max(200_000).nullable().optional(),
  isDefault: z.boolean().default(false),
  isActive: z.boolean().default(true),
  specs: specMap.default({}),
});

const productBody = z.object({
  slug,
  brandId: z.string().max(40),
  categoryId: z.string().max(40),
  name: requiredLocalizedText(140),
  tagline: localizedText(200).optional(),
  description: localizedText(8000).optional(),
  condition: z.enum(CONDITIONS).default("NEW"),
  status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]).default("DRAFT"),
  visibility: z.enum(["PUBLIC", "INTERNAL"]).default("PUBLIC"),
  serialKind: z.enum(["NONE", "SERIAL", "IMEI"]).default("NONE"),
  warrantyMonths: z.number().int().min(0).max(120).default(12),
  warrantyNote: localizedText(500).optional(),
  releaseDate: z.coerce.date().nullable().optional(),
  isFeatured: z.boolean().default(false),
  model3d: z.object({ family: z.string().max(20), color: z.string().max(20).optional(), finish: z.enum(MATERIALS).optional(), scale: z.number().min(0.1).max(10).optional() }).nullable().optional(),
  videoUrl: z.string().url().max(500).nullable().optional(),
  specSource: z.string().max(200).nullable().optional(),
  specsVerified: z.boolean().default(false),
  specs: specMap.default({}),
  variants: z.array(variantBody).min(1).max(60),
  media: z.array(z.object({ mediaId: z.string().max(40), role: z.enum(["HERO", "GALLERY", "DETAIL", "LIFESTYLE"]).default("GALLERY"), variantId: z.string().max(40).nullable().optional() })).max(60).default([]),
  relations: z.array(z.object({ relatedId: z.string().max(40), kind: z.enum(["ACCESSORY", "RELATED", "UPGRADE"]) })).max(60).default([]),
  faqs: z.array(z.object({ question: requiredLocalizedText(300), answer: requiredLocalizedText(2000) })).max(30).default([]),
  documents: z.array(z.object({ mediaId: z.string().max(40), title: requiredLocalizedText(120), kind: z.enum(["MANUAL", "DATASHEET", "WARRANTY", "DRIVER", "OTHER"]).default("MANUAL"), language: z.string().max(5).nullable().optional() })).max(20).default([]),
});
type ProductBody = z.infer<typeof productBody>;

function checkSpecs(specs: Record<string, unknown>, where: string) {
  const known = new Set(SPECS.map((s) => s.key));
  for (const [key, value] of Object.entries(specs)) {
    if (!known.has(key)) throw badRequest("unknown_spec", `${where}: "${key}" is not a known specification`);
    if (!validSpecValue(key, value)) throw badRequest("bad_spec_value", `${where}: the value of "${key}" has the wrong type`);
  }
}

export function catalogAdminRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 40 * 1024 * 1024, files: 1 } });
  const refreshAll = () => {
    clearCatalogCache();
    clearHomeCache();
    clearSearchCache();
  };

  // ── Products ──
  route(
    r,
    svc,
    { method: "get", path: "/api/v1/admin/products", summary: "Products with price range and stock", tags: T, access: "staff", permission: ["catalog.view", "inventory.view", "pos.sell"], query: z.object({ q: z.string().max(100).optional(), category: z.string().max(40).optional(), brand: z.string().max(40).optional(), status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]).optional(), page: z.coerce.number().int().min(1).max(500).default(1) }) },
    async ({ req, query }) => {
      const words = query.q?.trim();
      const where = {
        categoryId: query.category,
        brandId: query.brand,
        status: query.status,
        ...(words ? { OR: [{ searchDoc: { contains: words.toLowerCase() } }, { variants: { some: { OR: [{ sku: { contains: words, mode: "insensitive" as const } }, { barcode: words }] } } }] } : {}),
      };
      const [total, rows] = await Promise.all([
        db.product.count({ where }),
        db.product.findMany({ where, orderBy: { updatedAt: "desc" }, skip: (query.page - 1) * 30, take: 30, include: { brand: { select: { name: true } }, category: { select: { name: true, kind: true } }, variants: { include: { levels: true } }, media: { include: { media: true }, take: 1, orderBy: { position: "asc" } } } }),
      ]);
      const showCost = req.ctx.staff!.permissions.has("costs.view");
      return {
        total,
        rows: rows.map((p) => ({
          id: p.id,
          slug: p.slug,
          name: pickText(p.name as LocalizedText, req.ctx.locale),
          brand: p.brand.name,
          category: pickText(p.category.name as LocalizedText, req.ctx.locale),
          kind: p.category.kind,
          status: p.status,
          condition: p.condition,
          isDemo: p.isDemo,
          specsVerified: p.specsVerified,
          image: p.media[0] ? picture(svc.storage, p.media[0].media, req.ctx.locale) : null,
          variants: p.variants.length,
          priceMinMinor: Math.min(...p.variants.map((v) => v.priceMinor)),
          priceMaxMinor: Math.max(...p.variants.map((v) => v.priceMinor)),
          costMinor: showCost ? Math.min(...p.variants.map((v) => v.costMinor)) : null,
          onHand: p.variants.reduce((n, v) => n + v.levels.reduce((m, l) => m + l.onHand, 0), 0),
          reserved: p.variants.reduce((n, v) => n + v.levels.reduce((m, l) => m + l.reserved, 0), 0),
          updatedAt: p.updatedAt,
        })),
      };
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/admin/products/:id", summary: "A product with everything editable", tags: T, access: "staff", permission: "catalog.view", params: idParams }, async ({ req, params }) => {
    const p = await db.product.findUnique({
      where: { id: params.id },
      include: { variants: { orderBy: { position: "asc" }, include: { levels: { include: { warehouse: { select: { code: true, name: true } } } } } }, specs: true, media: { include: { media: true }, orderBy: { position: "asc" } }, relations: true, faqs: { orderBy: { position: "asc" } }, documents: { include: { media: true }, orderBy: { position: "asc" } } },
    });
    if (!p) throw notFound();
    const showCost = req.ctx.staff!.permissions.has("costs.view");
    return {
      ...p,
      searchDoc: undefined,
      specs: Object.fromEntries(p.specs.filter((s) => !s.variantId).map((s) => [s.key, s.value])),
      variants: p.variants.map((v) => ({ ...v, costMinor: showCost ? v.costMinor : null, specs: Object.fromEntries(p.specs.filter((s) => s.variantId === v.id).map((s) => [s.key, s.value])) })),
      media: p.media.map((m) => ({ mediaId: m.mediaId, role: m.role, variantId: m.variantId, kind: m.media.kind, url: svc.storage.publicUrl(m.media.storageKey), picture: m.media.kind === "IMAGE" ? picture(svc.storage, m.media, req.ctx.locale) : null })),
      documents: p.documents.map((d) => ({ mediaId: d.mediaId, title: d.title, kind: d.kind, language: d.language, url: svc.storage.publicUrl(d.media.storageKey) })),
    };
  });

  async function saveProduct(req: Parameters<Parameters<typeof route>[3]>[0]["req"], body: ProductBody, id?: string) {
    checkSpecs(body.specs, "Product");
    body.variants.forEach((v, i) => checkSpecs(v.specs, `Variant ${i + 1}`));
    if (body.variants.filter((v) => v.isDefault).length > 1) throw badRequest("one_default", "Only one variant can be the default");
    if (!body.variants.some((v) => v.isDefault)) body.variants[0]!.isDefault = true;
    const perms = req.ctx.staff!.permissions;
    if (body.status === "ACTIVE" && !perms.has("catalog.publish")) throw new HttpError(403, "forbidden", "Publishing products needs the catalog.publish permission");
    const existing = id ? await db.product.findUnique({ where: { id }, include: { variants: true } }) : null;
    if (id && !existing) throw notFound();
    for (const v of body.variants) {
      const before = existing?.variants.find((x) => x.id === v.id);
      if ((!before && !perms.has("prices.edit") && existing) || (before && (before.priceMinor !== v.priceMinor || before.compareAtMinor !== (v.compareAtMinor ?? null)) && !perms.has("prices.edit"))) throw new HttpError(403, "forbidden", "Changing prices needs the prices.edit permission");
      if (v.costMinor !== undefined && !perms.has("costs.view")) throw new HttpError(403, "forbidden", "Costs need the costs.view permission");
      if (v.barcode) {
        const norm = normalizeBarcode(v.barcode);
        if (!norm) throw badRequest("bad_barcode", `${v.sku}: the barcode's check digit is wrong`);
        v.barcode = norm;
      }
    }
    const productId = await db.$transaction(
      async (tx) => {
        const data = {
          slug: body.slug,
          brandId: body.brandId,
          categoryId: body.categoryId,
          name: body.name as never,
          tagline: (body.tagline ?? undefined) as never,
          description: (body.description ?? undefined) as never,
          condition: body.condition,
          status: body.status,
          visibility: body.visibility,
          serialKind: body.serialKind,
          warrantyMonths: body.warrantyMonths,
          warrantyNote: (body.warrantyNote ?? undefined) as never,
          releaseDate: body.releaseDate ?? null,
          isFeatured: body.isFeatured,
          model3d: (body.model3d ?? undefined) as never,
          videoUrl: body.videoUrl ?? null,
          specSource: body.specSource ?? null,
          specsVerified: body.specsVerified,
          publishedAt: body.status === "ACTIVE" ? (existing?.publishedAt ?? svc.now()) : existing?.publishedAt,
        };
        const p = existing ? await tx.product.update({ where: { id: existing.id }, data }) : await tx.product.create({ data });
        const keep = body.variants.map((v) => v.id).filter((x): x is string => Boolean(x));
        for (const old of existing?.variants ?? []) if (!keep.includes(old.id)) await tx.productVariant.update({ where: { id: old.id }, data: { isActive: false, isDefault: false } });
        await tx.productVariant.updateMany({ where: { productId: p.id }, data: { isDefault: false } });
        await tx.productSpec.deleteMany({ where: { productId: p.id } });
        for (const [key, value] of Object.entries(body.specs)) await tx.productSpec.create({ data: { productId: p.id, key, value: value as never, ...specColumns(value) } });
        for (const [i, v] of body.variants.entries()) {
          const before = existing?.variants.find((x) => x.id === v.id);
          const vdata = { sku: v.sku, barcode: v.barcode || null, name: (v.name ?? undefined) as never, options: v.options as never, colorHex: v.colorHex ?? null, priceMinor: v.priceMinor, compareAtMinor: v.compareAtMinor ?? null, weightGrams: v.weightGrams ?? null, isDefault: v.isDefault, isActive: v.isActive, position: i, ...(v.costMinor !== undefined ? { costMinor: v.costMinor } : {}) };
          const saved = before ? await tx.productVariant.update({ where: { id: before.id }, data: vdata }) : await tx.productVariant.create({ data: { ...vdata, productId: p.id } });
          if (!before || before.priceMinor !== v.priceMinor || before.compareAtMinor !== (v.compareAtMinor ?? null)) {
            await tx.priceHistory.create({ data: { variantId: saved.id, priceMinor: v.priceMinor, compareAtMinor: v.compareAtMinor ?? null, reason: before ? "price_change" : "created", actorId: req.ctx.staff!.id } });
          }
          for (const [key, value] of Object.entries(v.specs)) await tx.productSpec.create({ data: { productId: p.id, variantId: saved.id, key, value: value as never, ...specColumns(value) } });
        }
        await tx.productMedia.deleteMany({ where: { productId: p.id } });
        for (const [i, m] of body.media.entries()) await tx.productMedia.create({ data: { productId: p.id, mediaId: m.mediaId, role: m.role, variantId: m.variantId ?? null, position: i } });
        await tx.productRelation.deleteMany({ where: { productId: p.id } });
        for (const [i, rel] of body.relations.entries()) if (rel.relatedId !== p.id) await tx.productRelation.create({ data: { productId: p.id, relatedId: rel.relatedId, kind: rel.kind, position: i } });
        await tx.productFaq.deleteMany({ where: { productId: p.id } });
        for (const [i, f] of body.faqs.entries()) await tx.productFaq.create({ data: { productId: p.id, question: f.question as never, answer: f.answer as never, position: i } });
        await tx.productDocument.deleteMany({ where: { productId: p.id } });
        for (const [i, d] of body.documents.entries()) await tx.productDocument.create({ data: { productId: p.id, mediaId: d.mediaId, title: d.title as never, kind: d.kind, language: d.language ?? null, position: i } });
        await refreshSearchDoc(tx, p.id);
        return p.id;
      },
      { timeout: 30_000 },
    );
    refreshAll();
    await audit(svc, req, { action: existing ? "product.update" : "product.create", entity: "Product", entityId: productId, summary: `${body.slug} (${body.status})` });
    return { id: productId };
  }

  route(r, svc, { method: "post", path: "/api/v1/admin/products", summary: "Create a product with its variants, specifications and media", tags: T, access: "staff", permission: "catalog.edit", body: productBody, status: 201 }, async ({ req, body }) => {
    if (await db.product.findUnique({ where: { slug: body.slug } })) throw conflict("slug_taken", "Another product already uses this address");
    return saveProduct(req, body);
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/products/:id", summary: "Save a product", tags: T, access: "staff", permission: "catalog.edit", params: idParams, body: productBody }, async ({ req, params, body }) => saveProduct(req, body, params.id));

  route(r, svc, { method: "post", path: "/api/v1/admin/variants/:id/barcode", summary: "Give a variant an internal EAN-13 barcode (prefix 29)", tags: T, access: "staff", permission: ["catalog.edit", "inventory.receive"], params: idParams }, async ({ req, params }) => {
    const v = await db.productVariant.findUnique({ where: { id: params.id } });
    if (!v) throw notFound();
    if (v.barcode) return { barcode: v.barcode };
    const barcode = await db.$transaction(async (tx) => {
      for (;;) {
        const code = internalBarcode(await nextValue(tx, "barcode"));
        if (!(await tx.productVariant.findUnique({ where: { barcode: code } }))) {
          await tx.productVariant.update({ where: { id: v.id }, data: { barcode: code } });
          return code;
        }
      }
    });
    await refreshSearchDoc(db, v.productId);
    await audit(svc, req, { action: "variant.barcode", entity: "ProductVariant", entityId: v.id, summary: barcode });
    return { barcode };
  });

  // Printable shelf / box labels with EAN-13 bars.
  r.get("/api/v1/admin/labels", async (req, res) => {
    const staff = req.ctx.staff;
    if (!staff) throw new HttpError(401, "staff_unauthorized", "Sign in to the admin to continue");
    if (!staff.permissions.has("inventory.view") && !staff.permissions.has("catalog.view")) throw new HttpError(403, "forbidden");
    const ids = String(req.query.ids ?? "").split(",").filter(Boolean).slice(0, 200);
    const copies = Math.min(Math.max(Number(req.query.copies) || 1, 1), 50);
    const variants = await db.productVariant.findMany({ where: { id: { in: ids } }, include: { product: { select: { name: true, brand: { select: { name: true } } } } } });
    const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    const labels = variants.flatMap((v) =>
      Array.from({ length: copies }, () => `<div class="l"><b>${esc(v.product.brand.name)} ${esc(pickText(v.product.name as LocalizedText, "he"))}</b><small>${esc(Object.values((v.options ?? {}) as Record<string, string>).join(" · "))}</small><strong>${esc(formatMoney(v.priceMinor, "ILS", "he"))}</strong>${v.barcode ? ean13Svg(v.barcode, { module: 1.4, height: 38 }) : `<em>${esc(v.sku)}</em>`}</div>`),
    );
    res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:");
    res.type("html").send(`<!doctype html><html dir="rtl" lang="he"><meta charset="utf-8"><title>Labels</title><style>body{font-family:Arial;margin:8mm}.g{display:grid;grid-template-columns:repeat(3,62mm);gap:3mm}.l{border:1px dashed #bbb;padding:2mm;height:36mm;display:flex;flex-direction:column;gap:1mm;overflow:hidden}.l b{font-size:10pt}.l small{font-size:8pt;color:#444}.l strong{font-size:13pt}svg{max-width:100%;height:auto}@media print{button{display:none}.l{border-color:#fff}}</style><button onclick="print()">Print</button><div class="g">${labels.join("")}</div></html>`);
  });

  // ── Categories & brands ──
  const categoryBody = z.object({
    slug,
    parentId: z.string().max(40).nullable().optional(),
    kind: z.enum(CATEGORY_KINDS),
    name: requiredLocalizedText(80),
    tagline: localizedText(160).optional(),
    description: localizedText(2000).optional(),
    theme: z.object({ accent: z.string().regex(/^#[0-9a-fA-F]{6}$/), glow: z.string().regex(/^#[0-9a-fA-F]{6}$/), material: z.enum(MATERIALS), hero: z.enum(["orbit", "blueprint", "stack", "wave", "grid", "spotlight"]) }).partial().nullable().optional(),
    imageId: z.string().max(40).nullable().optional(),
    position: z.number().int().default(0),
    isActive: z.boolean().default(true),
    isFeatured: z.boolean().default(false),
  });
  route(r, svc, { method: "get", path: "/api/v1/admin/categories", summary: "All categories", tags: T, access: "staff" }, async () => db.category.findMany({ orderBy: [{ position: "asc" }, { slug: "asc" }], include: { _count: { select: { products: true } } } }));
  route(r, svc, { method: "post", path: "/api/v1/admin/categories", summary: "Add a category", tags: T, access: "staff", permission: "catalog.edit", body: categoryBody, status: 201 }, async ({ req, body }) => {
    const c = await db.category.create({ data: { ...body, name: body.name as never, tagline: (body.tagline ?? undefined) as never, description: (body.description ?? undefined) as never, theme: (body.theme ?? undefined) as never } });
    refreshAll();
    await audit(svc, req, { action: "category.create", entity: "Category", entityId: c.id, summary: body.slug });
    return { id: c.id };
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/categories/:id", summary: "Edit a category (name, theme, parent, image)", tags: T, access: "staff", permission: "catalog.edit", params: idParams, body: categoryBody }, async ({ req, params, body }) => {
    if (body.parentId === params.id) throw badRequest("bad_parent", "A category cannot be inside itself");
    await db.category.update({ where: { id: params.id }, data: { ...body, name: body.name as never, tagline: (body.tagline ?? undefined) as never, description: (body.description ?? undefined) as never, theme: (body.theme ?? undefined) as never } });
    refreshAll();
    await audit(svc, req, { action: "category.update", entity: "Category", entityId: params.id, summary: body.slug });
    return ok;
  });

  const brandBody = z.object({ slug, name: z.string().trim().min(1).max(80), description: localizedText(1000).optional(), logoId: z.string().max(40).nullable().optional(), website: z.string().url().max(300).nullable().optional(), position: z.number().int().default(0), isFeatured: z.boolean().default(false) });
  route(r, svc, { method: "get", path: "/api/v1/admin/brands", summary: "All brands", tags: T, access: "staff" }, async () => db.brand.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { products: true } } } }));
  route(r, svc, { method: "post", path: "/api/v1/admin/brands", summary: "Add a brand", tags: T, access: "staff", permission: "catalog.edit", body: brandBody, status: 201 }, async ({ req, body }) => {
    const b = await db.brand.create({ data: { ...body, description: (body.description ?? undefined) as never } });
    await audit(svc, req, { action: "brand.create", entity: "Brand", entityId: b.id, summary: body.slug });
    return { id: b.id };
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/brands/:id", summary: "Edit a brand", tags: T, access: "staff", permission: "catalog.edit", params: idParams, body: brandBody }, async ({ req, params, body }) => {
    await db.brand.update({ where: { id: params.id }, data: { ...body, description: (body.description ?? undefined) as never } });
    refreshAll();
    await audit(svc, req, { action: "brand.update", entity: "Brand", entityId: params.id, summary: body.slug });
    return ok;
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/specs", summary: "Specification definitions and the template of each kind of product", tags: T, access: "staff" }, async ({ req }) => ({
    specs: SPECS.map((s) => ({ ...s, label: pickText(s.label, req.ctx.locale), help: pickText(s.help, req.ctx.locale) })),
    templates: TEMPLATES,
  }));

  // ── Reviews ──
  route(r, svc, { method: "get", path: "/api/v1/admin/reviews", summary: "Reviews to moderate", tags: T, access: "staff", permission: "reviews.moderate", query: z.object({ status: z.enum(["PENDING", "APPROVED", "REJECTED"]).default("PENDING") }) }, async ({ req, query }) => {
    const rows = await db.review.findMany({ where: { status: query.status }, orderBy: { createdAt: "desc" }, take: 100, include: { product: { select: { slug: true, name: true } } } });
    return rows.map((x) => ({ ...x, product: { slug: x.product.slug, name: pickText(x.product.name as LocalizedText, req.ctx.locale) } }));
  });
  route(r, svc, { method: "patch", path: "/api/v1/admin/reviews/:id", summary: "Approve, reject or reply to a review", tags: T, access: "staff", permission: "reviews.moderate", params: idParams, body: z.object({ status: z.enum(["APPROVED", "REJECTED"]).optional(), reply: z.string().trim().max(2000).nullable().optional() }) }, async ({ req, params, body }) => {
    const review = await db.review.update({ where: { id: params.id }, data: { status: body.status, reply: body.reply, repliedAt: body.reply ? svc.now() : undefined } });
    const agg = await db.review.aggregate({ where: { productId: review.productId, status: "APPROVED" }, _avg: { rating: true }, _count: { _all: true } });
    await db.product.update({ where: { id: review.productId }, data: { ratingAvg: agg._avg.rating ?? 0, ratingCount: agg._count._all } });
    refreshAll();
    await audit(svc, req, { action: "review.moderate", entity: "Review", entityId: review.id, summary: body.status ?? "reply" });
    return ok;
  });

  // ── Media library ──
  describeRoute({ method: "post", path: "/api/v1/admin/media", summary: "Upload a picture, video, 3D model (GLB) or PDF manual", tags: T, access: "staff", upload: ["file"], status: 201 } as never);
  r.post("/api/v1/admin/media", async (req, res, next) => {
    try {
      const staff = req.ctx.staff;
      if (!staff) throw new HttpError(401, "staff_unauthorized", "Sign in to the admin to continue");
      if (!staff.permissions.has("catalog.edit") && !staff.permissions.has("content.manage") && !staff.permissions.has("repairs.manage")) throw new HttpError(403, "forbidden");
      const hit = await svc.limiter.hit(`upload:${staff.id}`, 60, 600);
      if (!hit.ok) throw new HttpError(429, "rate_limited", "Too many uploads. Try again in a few minutes.");
      await new Promise<void>((resolve, reject) => upload.single("file")(req, res, (err: unknown) => (err ? reject(badRequest("upload_failed", "The file is too large (40 MB at most)")) : resolve())));
      if (!req.file) throw badRequest("no_file", "Choose a file");
      const alt = typeof req.body?.alt === "string" ? { en: req.body.alt.slice(0, 200) } : undefined;
      const media = await saveMedia(svc, req.file.buffer, { alt, actorId: staff.id, originalName: req.file.originalname });
      await audit(svc, req, { action: "media.upload", entity: "Media", entityId: media.id, summary: req.file.originalname?.slice(0, 120) });
      res.status(201).json({ id: media.id, kind: media.kind, url: svc.storage.publicUrl(media.storageKey), width: media.width, height: media.height });
    } catch (err) {
      next(err);
    }
  });
  route(r, svc, { method: "get", path: "/api/v1/admin/media", summary: "The media library", tags: T, access: "staff", query: z.object({ kind: z.enum(["IMAGE", "VIDEO", "MODEL", "DOCUMENT"]).optional(), page: z.coerce.number().int().min(1).max(500).default(1) }) }, async ({ req, query }) => {
    const rows = await db.media.findMany({ where: { kind: query.kind, isPrivate: false }, orderBy: { createdAt: "desc" }, skip: (query.page - 1) * 60, take: 60 });
    return rows.map((m) => ({ id: m.id, kind: m.kind, url: svc.storage.publicUrl(m.storageKey), picture: m.kind === "IMAGE" ? picture(svc.storage, m, req.ctx.locale) : null, originalName: m.originalName, sizeBytes: m.sizeBytes, createdAt: m.createdAt }));
  });

  return r;
}
