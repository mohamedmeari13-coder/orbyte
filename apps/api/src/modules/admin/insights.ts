import { Router } from "express";
import { z } from "zod";
import { pickText, type LocalizedText } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { route } from "../../lib/http";
import { nextStoreDay, startOfStoreDay, storeDate } from "../../lib/time";
import { lowStock } from "../inventory/service";

const T = ["Admin: dashboard & reports"];
const PAID = ["PAID", "PROCESSING", "READY_FOR_PICKUP", "SHIPPED", "DELIVERED", "COMPLETED"];

/**
 * Figures for the dashboard and reports, computed from orders, till sales, stock and repairs as
 * they are in the database: nothing here is a fixed or sample number. Demonstration records are
 * left out unless asked for, so seeded examples never mix with real trading.
 */
export function insightRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;
  const range = z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), branchId: z.string().max(40).optional(), demo: z.enum(["1"]).optional() });
  const window = (q: z.infer<typeof range>) => {
    const today = storeDate(svc.now());
    const to = q.to ?? today;
    const from = q.from ?? storeDate(new Date(startOfStoreDay(to).getTime() - 29 * 86_400_000));
    return { from: startOfStoreDay(from), to: nextStoreDay(to), fromDay: from, toDay: to, demo: Boolean(q.demo) };
  };

  route(r, svc, { method: "get", path: "/api/v1/admin/dashboard", summary: "Today and the chosen period: sales online and in store, orders to handle, stock alerts, repairs", tags: T, access: "staff", permission: "dashboard.view", query: range }, async ({ req, query }) => {
    const w = window(query);
    const staff = req.ctx.staff!;
    const demo = w.demo;
    const branch = query.branchId ?? null;
    const today = { from: startOfStoreDay(storeDate(svc.now())), to: nextStoreDay(storeDate(svc.now())) };

    const daily = await db.$queryRaw<{ day: string; channel: string; revenue: bigint; count: bigint }[]>`
      SELECT to_char(("placedAt" AT TIME ZONE 'Asia/Jerusalem')::date, 'YYYY-MM-DD') AS day, 'online' AS channel, SUM("totalMinor")::bigint AS revenue, COUNT(*)::bigint AS count
      FROM "Order" WHERE status = ANY(${PAID}) AND "placedAt" >= ${w.from} AND "placedAt" < ${w.to} AND (${demo} OR "isDemo" = false)
        AND (${branch}::text IS NULL OR "pickupBranchId" = ${branch})
      GROUP BY 1
      UNION ALL
      SELECT to_char(("createdAt" AT TIME ZONE 'Asia/Jerusalem')::date, 'YYYY-MM-DD'), 'store', SUM("totalMinor")::bigint, COUNT(*)::bigint
      FROM "PosSale" WHERE status = 'COMPLETED' AND "createdAt" >= ${w.from} AND "createdAt" < ${w.to} AND (${demo} OR "isDemo" = false)
        AND (${branch}::text IS NULL OR "branchId" = ${branch})
      GROUP BY 1
      ORDER BY 1`;
    const series = new Map<string, { day: string; onlineMinor: number; storeMinor: number; orders: number; sales: number }>();
    for (let d = w.fromDay; d <= w.toDay; d = storeDate(new Date(startOfStoreDay(d).getTime() + 26 * 3_600_000))) series.set(d, { day: d, onlineMinor: 0, storeMinor: 0, orders: 0, sales: 0 });
    for (const row of daily) {
      const e = series.get(row.day);
      if (!e) continue;
      if (row.channel === "online") {
        e.onlineMinor = Number(row.revenue);
        e.orders = Number(row.count);
      } else {
        e.storeMinor = Number(row.revenue);
        e.sales = Number(row.count);
      }
    }
    const points = [...series.values()];
    const sum = (f: (p: (typeof points)[number]) => number) => points.reduce((n, p) => n + f(p), 0);

    const [toHandle, todayOnline, todayStore, repairsOpen, repairsReady, low, refundsWaiting, unpaid] = await Promise.all([
      db.order.groupBy({ by: ["status"], where: { status: { in: ["PAID", "PROCESSING", "READY_FOR_PICKUP"] }, ...(demo ? {} : { isDemo: false }) }, _count: { _all: true } }),
      db.order.aggregate({ where: { status: { in: PAID }, placedAt: { gte: today.from, lt: today.to }, ...(demo ? {} : { isDemo: false }) }, _sum: { totalMinor: true }, _count: { _all: true } }),
      db.posSale.aggregate({ where: { status: "COMPLETED", createdAt: { gte: today.from, lt: today.to }, ...(branch ? { branchId: branch } : {}), ...(demo ? {} : { isDemo: false }) }, _sum: { totalMinor: true }, _count: { _all: true } }),
      db.repairTicket.count({ where: { status: { notIn: ["COLLECTED", "CANCELLED", "READY"] }, ...(branch ? { branchId: branch } : {}) } }),
      db.repairTicket.count({ where: { status: "READY", ...(branch ? { branchId: branch } : {}) } }),
      lowStock(db, 10),
      db.refund.count({ where: { status: { in: ["MANUAL", "UNKNOWN"] } } }),
      db.order.count({ where: { status: "PENDING_PAYMENT" } }),
    ]);
    const lowNames = await db.productVariant.findMany({ where: { id: { in: low.map((l) => l.variantId) } }, select: { id: true, sku: true, product: { select: { name: true } } } });

    const out: Record<string, unknown> = {
      period: { from: w.fromDay, to: w.toDay },
      today: { onlineMinor: todayOnline._sum.totalMinor ?? 0, orders: todayOnline._count._all, storeMinor: todayStore._sum.totalMinor ?? 0, sales: todayStore._count._all },
      totals: { onlineMinor: sum((p) => p.onlineMinor), storeMinor: sum((p) => p.storeMinor), orders: sum((p) => p.orders), sales: sum((p) => p.sales), averageOrderMinor: sum((p) => p.orders) ? Math.round(sum((p) => p.onlineMinor) / sum((p) => p.orders)) : 0 },
      series: points,
      toHandle: Object.fromEntries(toHandle.map((x) => [x.status, x._count._all])),
      unpaidOrders: unpaid,
      repairs: { open: repairsOpen, ready: repairsReady },
      lowStock: low.map((l) => ({ ...l, sku: lowNames.find((n) => n.id === l.variantId)?.sku, name: pickText(lowNames.find((n) => n.id === l.variantId)?.product.name as LocalizedText, req.ctx.locale) })),
      refundsToConfirm: refundsWaiting,
      hasDemoData: (await db.product.count({ where: { isDemo: true } })) > 0,
    };
    if (staff.permissions.has("analytics.view")) {
      const top = await db.$queryRaw<{ productId: string; units: bigint; revenue: bigint }[]>`
        SELECT "productId", SUM(quantity)::bigint AS units, SUM(total)::bigint AS revenue FROM (
          SELECT oi."productId", oi.quantity, oi."totalMinor" AS total FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId"
          WHERE o.status = ANY(${PAID}) AND o."placedAt" >= ${w.from} AND o."placedAt" < ${w.to} AND (${demo} OR o."isDemo" = false)
          UNION ALL
          SELECT l."productId", l.quantity, l."totalMinor" FROM "PosSaleLine" l JOIN "PosSale" s ON s.id = l."saleId"
          WHERE s.status = 'COMPLETED' AND s."createdAt" >= ${w.from} AND s."createdAt" < ${w.to} AND (${demo} OR s."isDemo" = false)
        ) x GROUP BY "productId" ORDER BY revenue DESC LIMIT 8`;
      const names = await db.product.findMany({ where: { id: { in: top.map((t) => t.productId) } }, select: { id: true, name: true, slug: true } });
      out.topProducts = top.map((t) => ({ productId: t.productId, slug: names.find((n) => n.id === t.productId)?.slug, name: pickText(names.find((n) => n.id === t.productId)?.name as LocalizedText, req.ctx.locale), units: Number(t.units), revenueMinor: Number(t.revenue) }));
    }
    return out;
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/reports/margins", summary: "Sales, cost and gross margin by category and by brand (VAT excluded)", tags: T, access: "staff", permission: "analytics.margins", query: range }, async ({ req, query }) => {
    const w = window(query);
    const rows = await db.$queryRaw<{ category: string; brand: string; units: bigint; revenue: bigint; cost: bigint; vat: number }[]>`
      SELECT c.slug AS category, b.name AS brand, SUM(x.quantity)::bigint AS units, SUM(x.total)::bigint AS revenue, SUM(x.cost * x.quantity)::bigint AS cost, MAX(x.vat) AS vat FROM (
        SELECT oi."productId", oi.quantity, oi."totalMinor" AS total, oi."costMinor" AS cost, o."vatPercent" AS vat FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId"
        WHERE o.status = ANY(${PAID}) AND o."placedAt" >= ${w.from} AND o."placedAt" < ${w.to} AND (${w.demo} OR o."isDemo" = false)
        UNION ALL
        SELECT l."productId", l.quantity, l."totalMinor", l."costMinor", s."vatPercent" FROM "PosSaleLine" l JOIN "PosSale" s ON s.id = l."saleId"
        WHERE s.status = 'COMPLETED' AND s."createdAt" >= ${w.from} AND s."createdAt" < ${w.to} AND (${w.demo} OR s."isDemo" = false)
      ) x JOIN "Product" p ON p.id = x."productId" JOIN "Category" c ON c.id = p."categoryId" JOIN "Brand" b ON b.id = p."brandId"
      GROUP BY c.slug, b.name ORDER BY revenue DESC`;
    const items = rows.map((x) => {
      const revenue = Number(x.revenue);
      const net = Math.round((revenue * 100) / (100 + Number(x.vat ?? 18)));
      const cost = Number(x.cost);
      return { category: x.category, brand: x.brand, units: Number(x.units), revenueMinor: revenue, netMinor: net, costMinor: cost, marginMinor: net - cost, marginPercent: net ? Math.round(((net - cost) * 1000) / net) / 10 : 0 };
    });
    const by = (key: "category" | "brand") => {
      const m = new Map<string, { key: string; units: number; netMinor: number; costMinor: number }>();
      for (const it of items) {
        const e = m.get(it[key]) ?? { key: it[key], units: 0, netMinor: 0, costMinor: 0 };
        e.units += it.units;
        e.netMinor += it.netMinor;
        e.costMinor += it.costMinor;
        m.set(it[key], e);
      }
      return [...m.values()].map((e) => ({ ...e, marginMinor: e.netMinor - e.costMinor, marginPercent: e.netMinor ? Math.round(((e.netMinor - e.costMinor) * 1000) / e.netMinor) / 10 : 0 })).sort((a, b) => b.netMinor - a.netMinor);
    };
    void req;
    return { period: { from: w.fromDay, to: w.toDay }, byCategory: by("category"), byBrand: by("brand"), note: "Net sales exclude VAT. Cost is the moving average cost when each unit was sold." };
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/reports/products", summary: "Product performance: views, add-to-cart, units sold, conversion", tags: T, access: "staff", permission: "analytics.view", query: range }, async ({ req, query }) => {
    const w = window(query);
    const stats = await db.productStatDay.groupBy({ by: ["productId"], where: { day: { gte: new Date(`${w.fromDay}T00:00:00Z`), lte: new Date(`${w.toDay}T00:00:00Z`) } }, _sum: { views: true, addToCart: true }, orderBy: { _sum: { views: "desc" } }, take: 100 });
    const sold = await db.$queryRaw<{ productId: string; units: bigint }[]>`
      SELECT "productId", SUM(quantity)::bigint AS units FROM (
        SELECT oi."productId", oi.quantity FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId" WHERE o.status = ANY(${PAID}) AND o."placedAt" >= ${w.from} AND o."placedAt" < ${w.to}
        UNION ALL
        SELECT l."productId", l.quantity FROM "PosSaleLine" l JOIN "PosSale" s ON s.id = l."saleId" WHERE s.status = 'COMPLETED' AND s."createdAt" >= ${w.from} AND s."createdAt" < ${w.to}
      ) x GROUP BY "productId"`;
    const names = await db.product.findMany({ where: { id: { in: stats.map((s) => s.productId) } }, select: { id: true, name: true, slug: true } });
    return stats.map((s) => {
      const units = Number(sold.find((x) => x.productId === s.productId)?.units ?? 0);
      const views = s._sum.views ?? 0;
      return { productId: s.productId, slug: names.find((n) => n.id === s.productId)?.slug, name: pickText(names.find((n) => n.id === s.productId)?.name as LocalizedText, req.ctx.locale), views, addToCart: s._sum.addToCart ?? 0, units, conversionPercent: views ? Math.round((units * 1000) / views) / 10 : null };
    });
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/reports/search", summary: "What shoppers search for, and searches that found nothing", tags: T, access: "staff", permission: "analytics.view", query: range }, async ({ query }) => {
    const w = window(query);
    const [top, empty] = await Promise.all([
      db.searchLog.groupBy({ by: ["query"], where: { createdAt: { gte: w.from, lt: w.to } }, _count: { _all: true }, orderBy: { _count: { query: "desc" } }, take: 30 }),
      db.searchLog.groupBy({ by: ["query"], where: { createdAt: { gte: w.from, lt: w.to }, results: 0 }, _count: { _all: true }, orderBy: { _count: { query: "desc" } }, take: 30 }),
    ]);
    return { top: top.map((t) => ({ query: t.query, count: t._count._all })), noResults: empty.map((t) => ({ query: t.query, count: t._count._all })) };
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/reports/staff", summary: "Till sales by cashier and repairs by technician", tags: T, access: "staff", permission: "analytics.view", query: range }, async ({ query }) => {
    const w = window(query);
    const [cashiers, techs] = await Promise.all([
      db.posSale.groupBy({ by: ["cashierId"], where: { status: "COMPLETED", createdAt: { gte: w.from, lt: w.to } }, _sum: { totalMinor: true }, _count: { _all: true } }),
      db.repairTicket.groupBy({ by: ["technicianId"], where: { completedAt: { gte: w.from, lt: w.to } }, _count: { _all: true } }),
    ]);
    const people = await db.employee.findMany({ include: { user: { select: { name: true } } } });
    const name = (id: string | null) => people.find((p) => p.id === id)?.user.name ?? "—";
    return { cashiers: cashiers.map((c) => ({ name: name(c.cashierId), sales: c._count._all, totalMinor: c._sum.totalMinor ?? 0 })), technicians: techs.map((t) => ({ name: name(t.technicianId), completed: t._count._all })) };
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/reports/vat", summary: "VAT collected on invoices and credit notes, for the accountant", tags: T, access: "staff", permission: ["payments.view", "analytics.view"], query: range }, async ({ query }) => {
    const w = window(query);
    const rows = await db.invoice.groupBy({ by: ["type"], where: { issuedAt: { gte: w.from, lt: w.to } }, _sum: { netMinor: true, vatMinor: true, totalMinor: true }, _count: { _all: true } });
    return { period: { from: w.fromDay, to: w.toDay }, rows: rows.map((x) => ({ type: x.type, count: x._count._all, netMinor: x._sum.netMinor ?? 0, vatMinor: x._sum.vatMinor ?? 0, totalMinor: x._sum.totalMinor ?? 0 })) };
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/invoices", summary: "Invoices and credit notes", tags: T, access: "staff", permission: ["payments.view", "orders.view"], query: z.object({ q: z.string().max(30).optional(), page: z.coerce.number().int().min(1).max(5000).default(1) }) }, async ({ query }) => {
    const where = query.q ? { number: query.q } : {};
    const [total, rows] = await Promise.all([db.invoice.count({ where }), db.invoice.findMany({ where, orderBy: { issuedAt: "desc" }, skip: (query.page - 1) * 50, take: 50, select: { id: true, number: true, type: true, customerName: true, totalMinor: true, vatMinor: true, issuedAt: true, provider: true, providerUrl: true, allocationStatus: true, allocationNumber: true, order: { select: { number: true } }, posSale: { select: { number: true } } } })]);
    return { total, rows };
  });

  return r;
}
