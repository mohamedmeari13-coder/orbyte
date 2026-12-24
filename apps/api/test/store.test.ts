import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { branch, ownerClient, startApi, variant, type Client } from "./helpers";

let api: Awaited<ReturnType<typeof startApi>>;
let owner: Client;
let shiftId: string;
let registerId: string;
let floorId: string;

beforeAll(async () => {
  api = await startApi();
  owner = await ownerClient(api);
  const reg = await api.svc.db.register.findUniqueOrThrow({ where: { code: "NAZ-2" } });
  registerId = reg.id;
  floorId = reg.warehouseId;
  const opened = await owner.post("/api/v1/pos/shifts", { registerId, openingFloatMinor: 50_000 });
  expect(opened.status).toBe(201);
  shiftId = opened.body.id;
});
afterAll(async () => {
  await api?.close();
});

const sale = (body: Record<string, unknown>) => owner.post("/api/v1/pos/sales", { offlineId: randomUUID(), shiftId, ...body });

describe("till", () => {
  it("sells for cash, rounds the change to 10 agorot and takes the item from the shop floor", async () => {
    const v = await variant(api, "JOU-C2C-240-2M");
    const level = v.levels.find((l) => l.warehouseId === floorId)!;
    const r = await sale({ lines: [{ variantId: v.id, quantity: 1 }], payments: [{ method: "CASH", amountMinor: 7900, tenderedMinor: 10_003 }] });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.changeMinor).toBe(2100);
    const after = await variant(api, "JOU-C2C-240-2M");
    expect(after.levels.find((l) => l.warehouseId === floorId)!.onHand).toBe(level.onHand - 1);
    const invoice = await api.svc.db.invoice.findFirstOrThrow({ where: { posSaleId: r.body.id } });
    expect(invoice.totalMinor).toBe(7900);
    expect(invoice.vatMinor).toBe(Math.round(7900 - 7900 / 1.18));
  });

  it("records the same offline sale once when the till sends it twice", async () => {
    const v = await variant(api, "JOU-C2C-240-2M");
    const offlineId = randomUUID();
    const body = { offlineId, shiftId, lines: [{ variantId: v.id, quantity: 1 }], payments: [{ method: "CARD_TERMINAL", amountMinor: 7900, cardLast4: "1234" }] };
    const first = await owner.post("/api/v1/pos/sales", body);
    const second = await owner.post("/api/v1/pos/sales", body);
    expect(second.body.id).toBe(first.body.id);
    expect(second.body.duplicate).toBe(true);
    expect(await api.svc.db.posSale.count({ where: { offlineId } })).toBe(1);
  });

  it("refuses payments that do not add up to the total", async () => {
    const v = await variant(api, "JOU-C2C-240-2M");
    const r = await sale({ lines: [{ variantId: v.id, quantity: 1 }], payments: [{ method: "CARD_TERMINAL", amountMinor: 5000 }] });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe("payment_mismatch");
  });

  it("needs the IMEI of the phone sold, and the IMEI then shows the warranty", async () => {
    const v = await variant(api, "AUR-LITE-BK");
    const missing = await sale({ lines: [{ variantId: v.id, quantity: 1 }], payments: [{ method: "CARD_TERMINAL", amountMinor: 119_900 }] });
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe("unit_needed");

    const unit = await api.svc.db.serialUnit.findFirstOrThrow({ where: { variantId: v.id, warehouseId: floorId, status: "IN_STOCK" } });
    const found = await owner.get(`/api/v1/pos/lookup?code=${unit.imei}&warehouseId=${floorId}`);
    expect(found.status).toBe(200);
    expect(found.body.unit.id).toBe(unit.id);

    const sold = await sale({ lines: [{ variantId: v.id, quantity: 1, serialUnitId: unit.id }], payments: [{ method: "CARD_TERMINAL", amountMinor: 119_900, cardLast4: "4321" }] });
    expect(sold.status).toBe(201);
    expect((await api.svc.db.serialUnit.findUniqueOrThrow({ where: { id: unit.id } })).status).toBe("SOLD");
    const check = await owner.get(`/api/v1/admin/warranty-check?imei=${unit.imei}`);
    expect(check.status).toBe(200);
    expect(check.body.status).toBe("IN_WARRANTY");

    // The same unit cannot be sold twice.
    const again = await sale({ lines: [{ variantId: v.id, quantity: 1, serialUnitId: unit.id }], payments: [{ method: "CARD_TERMINAL", amountMinor: 119_900 }] });
    expect(again.status).toBeGreaterThanOrEqual(400);
  });

  it("takes an item back as store credit and puts it back on the shelf", async () => {
    const v = await variant(api, "TAC-OFF-GLD");
    const sold = await sale({ lines: [{ variantId: v.id, quantity: 1 }], payments: [{ method: "CASH", amountMinor: 9900 }] });
    const detail = await owner.get(`/api/v1/pos/sales/${sold.body.id}`);
    const before = (await variant(api, "TAC-OFF-GLD")).levels.find((l) => l.warehouseId === floorId)!.onHand;
    const ret = await owner.post("/api/v1/pos/returns", { shiftId, saleId: sold.body.id, lines: [{ lineId: detail.body.lines[0].id, quantity: 1, condition: "RESELLABLE" }], refundTo: "STORE_CREDIT", reason: "Changed mind" });
    expect(ret.status).toBe(201);
    expect(ret.body.refundMinor).toBe(9900);
    expect(ret.body.storeCreditCode).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect((await variant(api, "TAC-OFF-GLD")).levels.find((l) => l.warehouseId === floorId)!.onHand).toBe(before + 1);
    const credit = await api.svc.db.invoice.count({ where: { returnId: ret.body.id } });
    expect(credit).toBe(1);

    const twice = await owner.post("/api/v1/pos/returns", { shiftId, saleId: sold.body.id, lines: [{ lineId: detail.body.lines[0].id, quantity: 1, condition: "RESELLABLE" }], refundTo: "CASH", reason: "Again" });
    expect(twice.status).toBeGreaterThanOrEqual(400);
  });

  it("closes the shift with the expected cash in the drawer", async () => {
    const report = await owner.get(`/api/v1/pos/shifts/${shiftId}/report`);
    expect(report.status).toBe(200);
    const expected = report.body.cash.expected;
    const closed = await owner.post(`/api/v1/pos/shifts/${shiftId}/close`, { countedCashMinor: expected - 500 });
    expect(closed.status).toBe(200);
    expect(closed.body.differenceMinor).toBe(-500);
    const late = await sale({ lines: [], payments: [] });
    expect(late.status).toBeGreaterThanOrEqual(400);
  });
});

describe("repairs", () => {
  it("takes in a device, lets the customer follow and approve the quote online, and hands it back with the code", async () => {
    const naz = await branch(api, "NAZ");
    const made = await owner.post("/api/v1/admin/repairs", { customer: { name: "Repair Customer", phone: "052-777-1234" }, branchId: naz.id, deviceType: "PHONE", brand: "Aurion", model: "Nova X", issue: "Screen flickers", accessories: [], condition: { screen: "ok" } });
    expect(made.status).toBe(201);
    expect(made.body.collectionCode).toMatch(/^\d{6}$/);
    const { id, publicCode, collectionCode } = made.body;

    const visitor = api.visitor();
    expect((await visitor.get(`/api/v1/repairs/track?code=${publicCode}&phone=0000`)).status).toBe(404);
    const tracked = await visitor.get(`/api/v1/repairs/track?code=${publicCode}&phone=1234`);
    expect(tracked.status).toBe(200);
    expect(tracked.body.status).toBe("RECEIVED");

    expect((await owner.post(`/api/v1/admin/repairs/${id}/status`, { status: "DIAGNOSING" })).status).toBe(200);
    const quoted = await owner.post(`/api/v1/admin/repairs/${id}/quote`, { diagnosis: "Display connector loose", lines: [{ kind: "LABOUR", description: "Reseat connector", quantity: 1, unitPriceMinor: 15_000 }] });
    expect(quoted.status).toBe(200);

    // The approval link travels in the customer's message only.
    // A walk-in customer who gave only a phone number gets it by SMS.
    const message = await api.svc.db.outboxMessage.findFirstOrThrow({ where: { template: "repair_quote", channel: "SMS", to: "+972527771234" }, orderBy: { createdAt: "desc" } });
    const token = new URL(String((message.payload as { url: string }).url)).searchParams.get("approve")!;
    expect((await visitor.post("/api/v1/repairs/decision", { code: publicCode, phone: "1234", token: "wrong-token-000000", approve: true })).status).toBe(403);
    const approved = await visitor.post("/api/v1/repairs/decision", { code: publicCode, phone: "1234", token, approve: true });
    expect(approved.status).toBe(200);
    expect((await visitor.get(`/api/v1/repairs/track?code=${publicCode}&phone=1234`)).body.status).toBe("APPROVED");

    for (const status of ["IN_REPAIR", "TESTING", "READY"]) expect((await owner.post(`/api/v1/admin/repairs/${id}/status`, { status })).status).toBe(200);
    expect((await owner.post(`/api/v1/admin/repairs/${id}/collect`, { code: "000000", collectedByName: "Repair Customer" })).status).toBeGreaterThanOrEqual(400);
    const unpaid = await owner.post(`/api/v1/admin/repairs/${id}/collect`, { code: collectionCode, collectedByName: "Repair Customer" });
    expect(unpaid.status).toBe(409);
    expect(unpaid.body.error.code).toBe("payment_required");

    // The amount due is charged at the till as a repair line.
    const till = await api.svc.db.register.findUniqueOrThrow({ where: { code: "NAZ-1" } });
    const shift = await owner.post("/api/v1/pos/shifts", { registerId: till.id, openingFloatMinor: 0 });
    const paid = await owner.post("/api/v1/pos/sales", { offlineId: randomUUID(), shiftId: shift.body.id, repairTicketId: id, lines: [], payments: [{ method: "CARD_TERMINAL", amountMinor: 15_000 }] });
    expect(paid.status).toBe(201);
    const collected = await owner.post(`/api/v1/admin/repairs/${id}/collect`, { code: collectionCode, collectedByName: "Repair Customer" });
    expect(collected.status).toBe(200);
    expect((await api.svc.db.repairTicket.findUniqueOrThrow({ where: { id } })).status).toBe("COLLECTED");
    // The repair itself carries a warranty from now on.
    expect(await api.svc.db.warranty.count({ where: { repairTicketId: id, kind: "REPAIR" } })).toBe(1);
  });

  it("refuses a move the repair flow does not allow", async () => {
    const naz = await branch(api, "NAZ");
    const made = await owner.post("/api/v1/admin/repairs", { customer: { name: "Flow Customer", phone: "052-777-9999" }, branchId: naz.id, deviceType: "LAPTOP", brand: "Kestrel", model: "Air 14", issue: "Fan noise" });
    const r = await owner.post(`/api/v1/admin/repairs/${made.body.id}/status`, { status: "COLLECTED" });
    expect(r.status).toBe(409);
  });
});
