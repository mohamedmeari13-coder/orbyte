import { pickText, type LocalizedText } from "@orbyte/shared";
import type { Services } from "./lib/context";
import { getSetting } from "./lib/settings";
import { storeDate, storeHour } from "./lib/time";
import { publishStock, releaseOrder, StockEffects, lowStock } from "./modules/inventory/service";
import { syncInvoices } from "./modules/invoices/service";
import { flushOutbox, queueMessage } from "./modules/notifications/outbox";
import { expireOrders } from "./modules/orders/service";
import { refreshPayment } from "./modules/payments/service";

/**
 * Background work, run by BullMQ when Redis is configured and by a small in-process runner
 * otherwise. Returns each repeating job with its interval.
 */
export function registerJobs(svc: Services): [string, number][] {
  svc.jobs.register("outbox:flush", async () => {
    await flushOutbox(svc);
  });
  svc.jobs.register("orders:expire", async () => {
    await expireOrders(svc, (id) => refreshPayment(svc, id));
  });
  svc.jobs.register("invoices:sync", async () => {
    await syncInvoices(svc);
  });

  // Holds without an order (left by a crash between steps) are given back after their time.
  svc.jobs.register("reservations:sweep", async () => {
    const stale = await svc.db.reservation.findMany({ where: { status: "ACTIVE", expiresAt: { lt: new Date(svc.now().getTime() - 10 * 60_000) }, order: { status: { not: "PENDING_PAYMENT" } } }, select: { orderId: true }, distinct: ["orderId"], take: 50 });
    for (const r of stale) {
      if (!r.orderId) continue;
      const effects = new StockEffects();
      await svc.db.$transaction((tx) => releaseOrder(tx, effects, r.orderId!));
      await publishStock(svc, effects);
    }
  });

  // A reminder for carts left alone, only to signed-in customers who agreed to marketing email.
  svc.jobs.register("carts:remind", async () => {
    const cfg = await getSetting(svc.db, "checkout");
    if (cfg.cartReminderHours <= 0) return;
    const now = svc.now();
    const carts = await svc.db.cart.findMany({
      where: {
        reminderSentAt: null,
        updatedAt: { lt: new Date(now.getTime() - cfg.cartReminderHours * 3600_000), gt: new Date(now.getTime() - 7 * 86_400_000) },
        customer: { emailOptIn: true, email: { not: null } },
        items: { some: {} },
      },
      include: { customer: true, items: { include: { variant: { include: { product: { select: { name: true } } } } } } },
      take: 25,
    });
    for (const c of carts) {
      const claimed = await svc.db.cart.updateMany({ where: { id: c.id, reminderSentAt: null }, data: { reminderSentAt: now } });
      if (claimed.count === 0 || !c.customer?.email) continue;
      const locale = (c.customer.locale as "ar") ?? "ar";
      const items = c.items.slice(0, 3).map((i) => pickText(i.variant.product.name as LocalizedText, locale)).join(", ");
      await queueMessage(svc.db, {
        channel: "EMAIL",
        to: c.customer.email,
        template: "cart_reminder",
        locale,
        customerId: c.customer.id,
        payload: { items, url: `${svc.env.PUBLIC_WEB_URL}/${locale}/cart`, unsubscribeUrl: `${svc.env.API_PUBLIC_URL}/api/v1/unsubscribe/${c.customer.unsubscribeToken}` },
      });
    }
  });

  // Points older than the expiry period lapse (earned points only, oldest first).
  svc.jobs.register("loyalty:expire", async () => {
    const now = svc.now();
    const due = await svc.db.loyaltyTransaction.findMany({ where: { kind: "EARN", expiresAt: { lt: now } }, take: 200 });
    for (const t of due) {
      await svc.db.$transaction(async (tx) => {
        const claimed = await tx.loyaltyTransaction.updateMany({ where: { id: t.id, kind: "EARN" }, data: { kind: "EARN_EXPIRED" } });
        if (claimed.count === 0) return;
        const c = await tx.customer.findUniqueOrThrow({ where: { id: t.customerId } });
        const take = Math.min(c.loyaltyPoints, t.points);
        if (take <= 0) return;
        await tx.customer.update({ where: { id: c.id }, data: { loyaltyPoints: { decrement: take } } });
        await tx.loyaltyTransaction.create({ data: { customerId: c.id, points: -take, kind: "EXPIRE", note: "Points expired" } });
      });
    }
  });

  // Morning digest of low stock for the owner.
  svc.jobs.register("stock:digest", async () => {
    const notes = await getSetting(svc.db, "notifications");
    if (!notes.lowStockAlerts || !notes.ownerEmail) return;
    const hour = storeHour(svc.now());
    if (hour !== 8) return;
    const low = await lowStock(svc.db, 30);
    if (low.length === 0) return;
    const variants = await svc.db.productVariant.findMany({ where: { id: { in: low.map((l) => l.variantId) } }, select: { id: true, sku: true } });
    const list = low.map((l) => `${variants.find((v) => v.id === l.variantId)?.sku ?? l.variantId}: ${l.onHand - l.reserved} left`).join("\n");
    const key = `digest:${storeDate(svc.now())}`;
    const sent = await svc.db.counter.findUnique({ where: { key } });
    if (sent) return;
    await svc.db.counter.create({ data: { key, value: 1 } });
    await queueMessage(svc.db, { channel: "EMAIL", to: notes.ownerEmail, template: "staff_low_stock", locale: "en", payload: { count: low.length, list, url: `${svc.env.PUBLIC_WEB_URL}/admin/purchasing` } });
  });

  svc.jobs.register("cleanup", async () => {
    const now = svc.now();
    const days = (n: number) => new Date(now.getTime() - n * 86_400_000);
    await svc.db.session.deleteMany({ where: { OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: days(7) } }] } });
    await svc.db.idempotencyRecord.deleteMany({ where: { expiresAt: { lt: now } } });
    await svc.db.passwordReset.deleteMany({ where: { expiresAt: { lt: days(1) } } });
    await svc.db.cart.deleteMany({ where: { customerId: null, updatedAt: { lt: days(60) } } });
    await svc.db.outboxMessage.deleteMany({ where: { status: { in: ["SENT", "SKIPPED"] }, createdAt: { lt: days(180) } } });
    await svc.db.searchLog.deleteMany({ where: { createdAt: { lt: days(180) } } });
  });

  return [
    ["outbox:flush", 15_000],
    ["orders:expire", 60_000],
    ["reservations:sweep", 300_000],
    ["invoices:sync", 120_000],
    ["carts:remind", 900_000],
    ["loyalty:expire", 3_600_000],
    ["stock:digest", 1_800_000],
    ["cleanup", 3_600_000],
  ];
}
