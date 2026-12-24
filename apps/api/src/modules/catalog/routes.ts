import { Router } from "express";
import { z } from "zod";
import { BUILD_SLOTS, CATEGORY_KINDS, LOCALES, pickText, templateFor, isCategoryKind, specDef, type CategoryKind, type LocalizedText, type SortKey } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { HttpError } from "../../lib/errors";
import { route, slugParams } from "../../lib/http";
import { getSetting } from "../../lib/settings";
import { PROVIDER_LABELS } from "../payments/registry";
import { search, suggest } from "../search/service";
import { facets, filtersFromQuery, findProductIds } from "./listing";
import { categoryTheme, picture } from "./serialize";
import { categoryTree, categoryWithDescendants, compareProducts, loadCards, productDetail } from "./service";
import { resolveHome } from "./home";

const sortSchema = z
  .string()
  .max(60)
  .regex(/^(relevance|price_asc|price_desc|rating|newest|bestselling|featured|spec_(asc|desc):[a-z0-9._]+)$/)
  .optional();
const listQuery = z
  .object({ page: z.coerce.number().int().min(1).max(500).default(1), sort: sortSchema, pageSize: z.coerce.number().int().min(1).max(60).default(24) })
  .passthrough();

export function catalogRoutes(svc: Services) {
  const r = Router();

  route(r, svc, { method: "get", path: "/api/v1/bootstrap", summary: "Store settings, menus, categories and payment methods for the storefront", tags: ["Storefront"] }, async ({ req }) => {
    const locale = req.ctx.locale;
    const now = svc.now();
    const [store, theme, checkout, loyalty, tax, tree, nav, branches, banners] = await Promise.all([
      getSetting(svc.db, "store"),
      getSetting(svc.db, "theme"),
      getSetting(svc.db, "checkout"),
      getSetting(svc.db, "loyalty"),
      getSetting(svc.db, "tax"),
      categoryTree(svc, locale),
      svc.db.navItem.findMany({ where: { isVisible: true }, orderBy: { position: "asc" } }),
      svc.db.branch.findMany({ where: { isActive: true }, orderBy: { position: "asc" } }),
      svc.db.banner.findMany({ where: { isActive: true, placement: "ANNOUNCEMENT", AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] }, orderBy: { position: "asc" }, take: 3 }),
    ]);
    const menu = (name: string, parentId: string | null = null): unknown[] =>
      nav.filter((n) => n.menu === name && n.parentId === parentId).map((n) => ({ label: pickText(n.label as LocalizedText, locale), href: n.href, children: menu(name, n.id) }));
    return {
      locale,
      locales: LOCALES,
      store: { ...store, name: pickText(store.name as LocalizedText, locale), tagline: pickText(store.tagline as LocalizedText, locale) },
      theme,
      checkout: { guestCheckout: checkout.guestCheckout, pickup: checkout.pickup, delivery: checkout.delivery, returnDays: checkout.returnDays, maxInstallments: checkout.maxInstallments },
      loyalty: { enabled: loyalty.enabled, pointsPerShekel: loyalty.pointsPerShekel, pointValueMinor: loyalty.pointValueMinor },
      vatPercent: tax.vatPercent,
      categories: tree,
      nav: { main: menu("main"), footer: menu("footer"), legal: menu("legal") },
      branches: branches.map((b) => ({ id: b.id, code: b.code, name: pickText(b.name as LocalizedText, locale), city: b.city, address: b.address, phone: b.phone, hours: b.hours, lat: b.lat, lng: b.lng, isPickupPoint: b.isPickupPoint, hasRepairDesk: b.hasRepairDesk })),
      payments: svc.payments.available().map((a) => ({ code: a.code, label: pickText(PROVIDER_LABELS[a.code], locale), test: a.code === "sandbox" || svc.payments.environment === "test" })),
      buildSlots: BUILD_SLOTS,
      announcements: banners.map((b) => ({ id: b.id, title: pickText(b.title as LocalizedText, locale), href: b.href, ctaLabel: pickText(b.ctaLabel as LocalizedText | null, locale) || null })),
    };
  });

  route(r, svc, { method: "get", path: "/api/v1/home", summary: "Home page sections with their products", tags: ["Storefront"] }, async ({ req }) => resolveHome(svc, req.ctx.locale));

  route(r, svc, { method: "get", path: "/api/v1/categories/:slug", summary: "A category page: products, filters and sub-categories", tags: ["Catalog"], params: slugParams, query: listQuery }, async ({ req, params, query }) => {
    const locale = req.ctx.locale;
    const found = await categoryWithDescendants(svc.db, params.slug);
    if (!found) throw new HttpError(404, "not_found", "Category not found");
    const kind = (isCategoryKind(found.category.kind) ? found.category.kind : "GROUP") as CategoryKind;
    const filters = filtersFromQuery(query as Record<string, unknown>);
    const kindsBelow = new Set((await svc.db.category.findMany({ where: { id: { in: found.ids } }, select: { kind: true } })).map((c) => c.kind));
    const template = templateFor(kind === "GROUP" && kindsBelow.size === 2 ? ([...kindsBelow].find((k) => k !== "GROUP") as CategoryKind) : kind);
    // The refurbished department gathers every product sold in a refurbished condition, whatever its category.
    const scope = kind === "REFURBISHED" ? { refurbished: true } : { categoryIds: found.ids };
    const q = { ...scope, ...filters, sort: query.sort as SortKey | undefined, page: query.page, pageSize: query.pageSize, now: svc.now() };
    const [list, panel] = await Promise.all([findProductIds(svc.db, q), facets(svc.db, q, template.filters)]);
    const children = await categoryTree(svc, locale).then((tree) => {
      const find = (nodes: typeof tree): (typeof tree)[number] | undefined => nodes.map((n) => (n.slug === params.slug ? n : find(n.children))).find(Boolean);
      return find(tree)?.children ?? [];
    });
    return {
      category: {
        slug: found.category.slug,
        kind,
        name: pickText(found.category.name as LocalizedText, locale),
        tagline: pickText(found.category.tagline as LocalizedText | null, locale),
        description: pickText(found.category.description as LocalizedText | null, locale),
        theme: categoryTheme(found.category.kind, found.category.theme),
      },
      breadcrumb: found.trail.map((c) => ({ slug: c.slug, name: pickText(c.name as LocalizedText, locale) })),
      children,
      filters: {
        brands: panel.brands,
        price: panel.price,
        specs: template.filters
          .filter((k) => panel.specs[k])
          .map((k) => ({ key: k, label: pickText(specDef(k)?.label, locale), help: pickText(specDef(k)?.help, locale), unit: specDef(k)?.unit ?? null, ...panel.specs[k]! })),
      },
      total: list.total,
      page: query.page,
      pageSize: query.pageSize,
      products: await loadCards(svc, list.ids, locale),
    };
  });

  route(r, svc, { method: "get", path: "/api/v1/products", summary: "Products by kind, brand, ids or filters", tags: ["Catalog"], query: listQuery }, async ({ req, query }) => {
    const raw = query as Record<string, unknown>;
    const kinds = typeof raw.kind === "string" ? raw.kind.split(",").filter((k): k is CategoryKind => (CATEGORY_KINDS as readonly string[]).includes(k)) : undefined;
    const ids = typeof raw.ids === "string" ? raw.ids.split(",").slice(0, 40) : undefined;
    const list = await findProductIds(svc.db, { kinds, productIds: ids, ...filtersFromQuery(raw), sort: query.sort as SortKey | undefined, page: query.page, pageSize: query.pageSize, now: svc.now() });
    return { total: list.total, page: query.page, products: await loadCards(svc, list.ids, req.ctx.locale) };
  });

  route(r, svc, { method: "get", path: "/api/v1/products/:slug", summary: "Everything a product page shows", tags: ["Catalog"], params: slugParams }, async ({ req, params }) => productDetail(svc, params.slug, req.ctx.locale));

  route(
    r,
    svc,
    { method: "get", path: "/api/v1/products/:slug/reviews", summary: "Approved reviews of a product", tags: ["Catalog"], params: slugParams, query: z.object({ page: z.coerce.number().int().min(1).max(200).default(1) }) },
    async ({ params, query }) => {
      const p = await svc.db.product.findUnique({ where: { slug: params.slug }, select: { id: true } });
      if (!p) throw new HttpError(404, "not_found", "Product not found");
      const where = { productId: p.id, status: "APPROVED" as const };
      const [total, rows] = await Promise.all([svc.db.review.count({ where }), svc.db.review.findMany({ where, orderBy: { createdAt: "desc" }, skip: (query.page - 1) * 10, take: 10 })]);
      return { total, reviews: rows.map((x) => ({ id: x.id, author: x.authorName, rating: x.rating, title: x.title, body: x.body, verified: x.verifiedPurchase, reply: x.reply, at: x.createdAt.toISOString(), isDemo: x.isDemo })) };
    },
  );

  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/products/:slug/reviews",
      summary: "Write a review (signed-in customers; shown after approval)",
      tags: ["Catalog"],
      access: "customer",
      limit: "review",
      params: slugParams,
      body: z.object({ rating: z.number().int().min(1).max(5), title: z.string().trim().max(120).optional(), body: z.string().trim().min(10).max(3000) }),
      status: 201,
    },
    async ({ req, params, body }) => {
      const p = await svc.db.product.findUnique({ where: { slug: params.slug }, select: { id: true } });
      if (!p) throw new HttpError(404, "not_found", "Product not found");
      const customerId = req.ctx.customer!.customerId;
      const bought = await svc.db.orderItem.findFirst({ where: { productId: p.id, order: { customerId, paidAt: { not: null } } }, select: { id: true } });
      const already = await svc.db.review.findFirst({ where: { productId: p.id, customerId } });
      if (already) throw new HttpError(409, "already_reviewed", "You already reviewed this product");
      const review = await svc.db.review.create({
        data: { productId: p.id, customerId, orderItemId: bought?.id, authorName: req.ctx.customer!.name.split(" ")[0] || "Customer", rating: body.rating, title: body.title, body: body.body, locale: req.ctx.locale, verifiedPurchase: Boolean(bought) },
      });
      return { id: review.id, status: review.status };
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/brands", summary: "All brands", tags: ["Catalog"] }, async ({ req }) => {
    const brands = await svc.db.brand.findMany({ orderBy: [{ position: "asc" }, { name: "asc" }], include: { logo: true, _count: { select: { products: { where: { status: "ACTIVE" } } } } } });
    return brands.map((b) => ({ slug: b.slug, name: b.name, isFeatured: b.isFeatured, isDemo: b.isDemo, logo: b.logo ? picture(svc.storage, b.logo, req.ctx.locale, b.name) : null, productCount: b._count.products }));
  });

  route(r, svc, { method: "get", path: "/api/v1/brands/:slug", summary: "A brand and its products", tags: ["Catalog"], params: slugParams, query: listQuery }, async ({ req, params, query }) => {
    const b = await svc.db.brand.findUnique({ where: { slug: params.slug }, include: { logo: true } });
    if (!b) throw new HttpError(404, "not_found", "Brand not found");
    const list = await findProductIds(svc.db, { brandSlugs: [b.slug], ...filtersFromQuery(query as Record<string, unknown>), sort: query.sort as SortKey | undefined, page: query.page, pageSize: query.pageSize, now: svc.now() });
    return {
      brand: { slug: b.slug, name: b.name, description: pickText(b.description as LocalizedText | null, req.ctx.locale), website: b.website, isDemo: b.isDemo, logo: b.logo ? picture(svc.storage, b.logo, req.ctx.locale, b.name) : null },
      total: list.total,
      products: await loadCards(svc, list.ids, req.ctx.locale),
    };
  });

  route(r, svc, { method: "get", path: "/api/v1/compare", summary: "Compare up to four products side by side", tags: ["Catalog"], query: z.object({ ids: z.string().max(400) }) }, async ({ req, query }) =>
    compareProducts(svc, query.ids.split(",").filter(Boolean), req.ctx.locale),
  );

  route(
    r,
    svc,
    { method: "get", path: "/api/v1/search", summary: "Search in Arabic, Hebrew or English, with natural-language understanding", tags: ["Search"], limit: "search", query: listQuery.extend({ q: z.string().max(200).default("") }) },
    async ({ req, query }) => {
      const extra = filtersFromQuery(query as Record<string, unknown>);
      return search(svc, { q: query.q, locale: req.ctx.locale, page: query.page, pageSize: query.pageSize, sort: query.sort as SortKey | undefined, extra });
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/search/suggest", summary: "Instant suggestions while typing", tags: ["Search"], limit: "search", query: z.object({ q: z.string().max(100).default("") }) }, async ({ req, query }) =>
    suggest(svc, query.q, req.ctx.locale),
  );

  route(r, svc, { method: "get", path: "/api/v1/pages/:slug", summary: "A content page (policies, about, warranty)", tags: ["Storefront"], params: slugParams }, async ({ req, params }) => {
    const page = await svc.db.page.findUnique({ where: { slug: params.slug } });
    if (!page || !page.isPublished) throw new HttpError(404, "not_found", "Page not found");
    return { slug: page.slug, title: pickText(page.title as LocalizedText, req.ctx.locale), body: pickText(page.body as LocalizedText, req.ctx.locale), updatedAt: page.updatedAt.toISOString() };
  });

  route(r, svc, { method: "get", path: "/api/v1/sitemap", summary: "Every public address, for the sitemap", tags: ["Storefront"] }, async () => {
    const [products, categories, brands, pages] = await Promise.all([
      svc.db.product.findMany({ where: { status: "ACTIVE", visibility: "PUBLIC" }, select: { slug: true, updatedAt: true }, orderBy: { updatedAt: "desc" }, take: 45_000 }),
      svc.db.category.findMany({ where: { isActive: true }, select: { slug: true, updatedAt: true } }),
      svc.db.brand.findMany({ where: { products: { some: { status: "ACTIVE", visibility: "PUBLIC" } } }, select: { slug: true } }),
      svc.db.page.findMany({ where: { isPublished: true }, select: { slug: true, updatedAt: true } }),
    ]);
    return {
      products: products.map((p) => ({ slug: p.slug, updatedAt: p.updatedAt.toISOString() })),
      categories: categories.map((c) => ({ slug: c.slug, updatedAt: c.updatedAt.toISOString() })),
      brands: brands.map((b) => b.slug),
      pages: pages.map((p) => ({ slug: p.slug, updatedAt: p.updatedAt.toISOString() })),
    };
  });

  return r;
}
