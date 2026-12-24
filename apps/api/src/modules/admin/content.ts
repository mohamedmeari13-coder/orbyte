import { Router } from "express";
import { z } from "zod";
import { localizedText, requiredLocalizedText } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { audit } from "../../lib/audit";
import { badRequest, notFound } from "../../lib/errors";
import { idParams, ok, route } from "../../lib/http";
import { clearHomeCache, HOME_SECTION_TYPES } from "../catalog/home";
import { picture } from "../catalog/serialize";

const T = ["Admin: website content"];
const href = z.string().trim().max(300).refine((v) => v.startsWith("/") || /^https:\/\//.test(v), "Use a page address starting with / or an https:// link");

/** Settings of a home section; which fields matter depends on the section's type. */
const sectionSettings = z
  .object({
    title: localizedText(120),
    subtitle: localizedText(300),
    eyebrow: localizedText(60),
    body: localizedText(1200),
    ctaLabel: localizedText(40),
    ctaHref: href,
    secondaryLabel: localizedText(40),
    secondaryHref: href,
    source: z.enum(["newest", "bestselling", "featured", "category", "slugs", "deals", "refurbished"]),
    category: z.string().max(100),
    slugs: z.array(z.string().max(120)).max(16),
    limit: z.number().int().min(1).max(16),
    layout: z.enum(["rail", "grid", "showcase", "bento"]),
    slug: z.string().max(120),
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    prompts: z.array(localizedText(120)).max(6),
  })
  .partial()
  .strict();

/** The visual content manager: home sections, banners, menus and simple pages. Colours and fonts are settings ("theme"). */
export function contentRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;

  route(r, svc, { method: "get", path: "/api/v1/admin/home-sections", summary: "Home page sections in order", tags: T, access: "staff", permission: "content.manage" }, async () => ({ sections: await db.homeSection.findMany({ orderBy: { position: "asc" } }), types: HOME_SECTION_TYPES }));

  route(r, svc, { method: "post", path: "/api/v1/admin/home-sections", summary: "Add a home section", tags: T, access: "staff", permission: "content.manage", body: z.object({ type: z.enum(HOME_SECTION_TYPES), settings: sectionSettings.default({}), isVisible: z.boolean().default(true) }), status: 201 }, async ({ req, body }) => {
    const last = await db.homeSection.aggregate({ _max: { position: true } });
    const s = await db.homeSection.create({ data: { key: `${body.type}-${Date.now().toString(36)}`, type: body.type, position: (last._max.position ?? 0) + 10, isVisible: body.isVisible, settings: body.settings as never, updatedById: req.ctx.staff!.id } });
    clearHomeCache();
    await audit(svc, req, { action: "home.add", entity: "HomeSection", entityId: s.id, summary: body.type });
    return { id: s.id };
  });

  route(r, svc, { method: "put", path: "/api/v1/admin/home-sections/:id", summary: "Edit a home section's texts and picks, or hide it", tags: T, access: "staff", permission: "content.manage", params: idParams, body: z.object({ settings: sectionSettings, isVisible: z.boolean() }) }, async ({ req, params, body }) => {
    const before = await db.homeSection.findUnique({ where: { id: params.id } });
    if (!before) throw notFound();
    await db.homeSection.update({ where: { id: params.id }, data: { settings: body.settings as never, isVisible: body.isVisible, updatedById: req.ctx.staff!.id } });
    clearHomeCache();
    await audit(svc, req, { action: "home.update", entity: "HomeSection", entityId: params.id, summary: before.type, before: before.settings, after: body.settings });
    return ok;
  });

  route(r, svc, { method: "post", path: "/api/v1/admin/home-sections/order", summary: "Reorder the home sections", tags: T, access: "staff", permission: "content.manage", body: z.object({ ids: z.array(z.string().max(40)).min(1).max(60) }) }, async ({ req, body }) => {
    await db.$transaction(body.ids.map((id, i) => db.homeSection.update({ where: { id }, data: { position: (i + 1) * 10 } })));
    clearHomeCache();
    await audit(svc, req, { action: "home.reorder", entity: "HomeSection", entityId: body.ids[0]!, summary: `${body.ids.length} sections` });
    return ok;
  });

  route(r, svc, { method: "delete", path: "/api/v1/admin/home-sections/:id", summary: "Remove a home section", tags: T, access: "staff", permission: "content.manage", params: idParams }, async ({ req, params }) => {
    const s = await db.homeSection.delete({ where: { id: params.id } });
    clearHomeCache();
    await audit(svc, req, { action: "home.remove", entity: "HomeSection", entityId: params.id, summary: s.type, before: s.settings });
    return ok;
  });

  // ── Banners ──
  const bannerBody = z.object({ placement: z.enum(["HERO", "ANNOUNCEMENT", "HOME_STRIP", "CATEGORY"]), title: requiredLocalizedText(160), subtitle: localizedText(300).optional(), ctaLabel: localizedText(40).optional(), href: href.nullable().optional(), mediaId: z.string().max(40).nullable().optional(), extra: z.object({ accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), categoryId: z.string().max(40).optional() }).optional(), startsAt: z.coerce.date().nullable().optional(), endsAt: z.coerce.date().nullable().optional(), isActive: z.boolean().default(true), position: z.number().int().default(0) });
  route(r, svc, { method: "get", path: "/api/v1/admin/banners", summary: "Banners", tags: T, access: "staff", permission: "content.manage" }, async ({ req }) => {
    const rows = await db.banner.findMany({ orderBy: [{ placement: "asc" }, { position: "asc" }], include: { media: true } });
    return rows.map((b) => ({ ...b, media: b.media ? picture(svc.storage, b.media, req.ctx.locale) : null }));
  });
  route(r, svc, { method: "post", path: "/api/v1/admin/banners", summary: "Add a banner", tags: T, access: "staff", permission: "content.manage", body: bannerBody, status: 201 }, async ({ req, body }) => {
    const b = await db.banner.create({ data: { ...body, title: body.title as never, subtitle: (body.subtitle ?? undefined) as never, ctaLabel: (body.ctaLabel ?? undefined) as never, extra: (body.extra ?? undefined) as never } });
    clearHomeCache();
    await audit(svc, req, { action: "banner.create", entity: "Banner", entityId: b.id });
    return { id: b.id };
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/banners/:id", summary: "Edit a banner", tags: T, access: "staff", permission: "content.manage", params: idParams, body: bannerBody }, async ({ req, params, body }) => {
    await db.banner.update({ where: { id: params.id }, data: { ...body, title: body.title as never, subtitle: (body.subtitle ?? undefined) as never, ctaLabel: (body.ctaLabel ?? undefined) as never, extra: (body.extra ?? undefined) as never } });
    clearHomeCache();
    await audit(svc, req, { action: "banner.update", entity: "Banner", entityId: params.id });
    return ok;
  });
  route(r, svc, { method: "delete", path: "/api/v1/admin/banners/:id", summary: "Remove a banner", tags: T, access: "staff", permission: "content.manage", params: idParams }, async ({ req, params }) => {
    await db.banner.delete({ where: { id: params.id } });
    clearHomeCache();
    await audit(svc, req, { action: "banner.delete", entity: "Banner", entityId: params.id });
    return ok;
  });

  // ── Menus ──
  // Two levels: a menu entry and its drop-down links (deeper menus are hard to use on phones).
  const navLink = z.object({ label: requiredLocalizedText(60), href });
  const navItem = navLink.extend({ children: z.array(navLink).max(20).optional() });
  type NavInput = { label: unknown; href: string; children?: NavInput[] };
  route(r, svc, { method: "get", path: "/api/v1/admin/nav", summary: "The header, footer and legal menus", tags: T, access: "staff", permission: "content.manage" }, async () => {
    const all = await db.navItem.findMany({ orderBy: { position: "asc" } });
    const tree = (menu: string, parentId: string | null = null): unknown[] => all.filter((n) => n.menu === menu && n.parentId === parentId).map((n) => ({ id: n.id, label: n.label, href: n.href, isVisible: n.isVisible, children: tree(menu, n.id) }));
    return { main: tree("main"), footer: tree("footer"), legal: tree("legal") };
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/nav/:menu", summary: "Replace a menu", tags: T, access: "staff", permission: "content.manage", params: z.object({ menu: z.enum(["main", "footer", "legal"]) }), body: z.object({ items: z.array(navItem).max(30) }) }, async ({ req, params, body }) => {
    await db.$transaction(async (tx) => {
      await tx.navItem.deleteMany({ where: { menu: params.menu } });
      const add = async (items: NavInput[], parentId: string | null) => {
        for (const [i, it] of items.entries()) {
          const row = await tx.navItem.create({ data: { menu: params.menu, label: it.label as never, href: it.href, parentId, position: i } });
          if (it.children?.length) await add(it.children, row.id);
        }
      };
      await add(body.items, null);
    });
    await audit(svc, req, { action: "nav.update", entity: "NavItem", entityId: params.menu });
    return ok;
  });

  // ── Pages (policies, about, warranty terms) ──
  const pageBody = z.object({ title: requiredLocalizedText(120), body: z.object({ ar: z.string().max(60_000).optional(), he: z.string().max(60_000).optional(), en: z.string().max(60_000).optional() }), isPublished: z.boolean().default(true) });
  route(r, svc, { method: "get", path: "/api/v1/admin/pages", summary: "Pages", tags: T, access: "staff", permission: "content.manage" }, async () => db.page.findMany({ orderBy: { slug: "asc" } }));
  route(r, svc, { method: "put", path: "/api/v1/admin/pages/:slug", summary: "Create or edit a page (simple formatting: paragraphs, ## headings, - lists)", tags: T, access: "staff", permission: "content.manage", params: z.object({ slug: z.string().regex(/^[a-z0-9-]{2,60}$/) }), body: pageBody }, async ({ req, params, body }) => {
    if (/<\s*script/i.test(JSON.stringify(body.body))) throw badRequest("no_html", "Pages are plain text with simple formatting");
    await db.page.upsert({ where: { slug: params.slug }, create: { slug: params.slug, title: body.title as never, body: body.body as never, isPublished: body.isPublished }, update: { title: body.title as never, body: body.body as never, isPublished: body.isPublished } });
    await audit(svc, req, { action: "page.save", entity: "Page", entityId: params.slug });
    return ok;
  });

  return r;
}
