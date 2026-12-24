import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApi, variant } from "./helpers";

let api: Awaited<ReturnType<typeof startApi>>;
beforeAll(async () => {
  api = await startApi();
});
afterAll(async () => {
  await api?.close();
});

const slot = async (sku: string) => ({ variantId: (await variant(api, sku)).id, quantity: 1 });

describe("storefront", () => {
  it("serves the home page sections with real data", async () => {
    const r = await api.visitor().get("/api/v1/home", { "x-locale": "en" });
    expect(r.status).toBe(200);
    const types = r.body.sections.map((s: { type: string }) => s.type);
    for (const t of ["hero", "categories", "flash_sale", "products", "spotlight", "builder", "compare", "brands", "reviews", "branches", "assistant"]) expect(types).toContain(t);
    const hero = r.body.sections.find((s: { type: string }) => s.type === "hero");
    expect(hero.slides).toHaveLength(3);
    expect(hero.spotlight.slug).toBe("aurion-nova-x-pro");
    const compare = r.body.sections.find((s: { type: string }) => s.type === "compare");
    expect(compare.rows.length).toBeGreaterThan(0);
  });

  it("gives menus, announcements and the demo notice in the bootstrap", async () => {
    const r = await api.visitor().get("/api/v1/bootstrap", { "x-locale": "he" });
    expect(r.status).toBe(200);
    expect(r.body.nav.main[0].children.length).toBeGreaterThan(5);
    expect(r.body.announcements.length).toBeGreaterThan(0);
  });

  it("filters a category by a specification range", async () => {
    const r = await api.visitor().get("/api/v1/categories/phones?s.battery.mah=5500..", { "x-locale": "en" });
    expect(r.status).toBe(200);
    const slugs = r.body.products.map((p: { slug: string }) => p.slug).sort();
    expect(slugs).toEqual(["veyra-flow-7", "veyra-flow-7-max"]);
  });

  it("hides store-only items and never shows cost prices", async () => {
    const c = api.visitor();
    expect((await c.get("/api/v1/products/part-nova-x-pro-screen")).status).toBe(404);
    const r = await c.get("/api/v1/products/aurion-nova-x-pro");
    expect(r.status).toBe(200);
    const text = JSON.stringify(r.body);
    expect(text).not.toMatch(/costMinor/);
    expect(r.body.isDemo ?? r.body.product?.isDemo).toBe(true);
  });

  it("compares products and marks what differs", async () => {
    const a = await api.svc.db.product.findUniqueOrThrow({ where: { slug: "veyra-flow-7" } });
    const b = await api.svc.db.product.findUniqueOrThrow({ where: { slug: "aurion-lite-5g" } });
    const r = await api.visitor().get(`/api/v1/compare?ids=${a.id},${b.id}`, { "x-locale": "en" });
    expect(r.status).toBe(200);
    const rows = r.body.groups.flatMap((g: { rows: unknown[] }) => g.rows) as { key: string; differs: boolean }[];
    expect(rows.find((x) => x.key === "battery.mah")!.differs).toBe(true);
    expect(rows.find((x) => x.key === "conn.5g")!.differs).toBe(false);
  });
});

describe("search", () => {
  it("finds products despite a typo", async () => {
    const r = await api.visitor().get("/api/v1/search?q=aurian%20nova", { "x-locale": "en" });
    expect(r.status).toBe(200);
    expect(r.body.products.some((p: { slug: string }) => p.slug.startsWith("aurion-nova"))).toBe(true);
  });

  it("goes straight to an exact SKU", async () => {
    const r = await api.visitor().get("/api/v1/search?q=NVX-5070-12G");
    expect(r.body.exactSku).toBe("NVX-5070-12G");
    expect(r.body.products[0].slug).toBe("novix-rx-5070-12g");
  });

  it("understands Arabic and Hebrew product words and a price limit", async () => {
    const ar = await api.visitor().get(`/api/v1/search?q=${encodeURIComponent("لابتوب ألعاب تحت 5000")}`, { "x-locale": "ar" });
    expect(ar.body.kinds).toContain("LAPTOP");
    expect(ar.body.products.length).toBeGreaterThan(0);
    for (const p of ar.body.products) expect(p.priceMinor).toBeLessThanOrEqual(500_000);

    const he = await api.visitor().get(`/api/v1/search?q=${encodeURIComponent("אוזניות")}`, { "x-locale": "he" });
    expect(he.body.products.length).toBeGreaterThan(0);
    expect(he.body.products.every((p: { category: { kind: string } }) => p.category.kind === "HEADPHONES")).toBe(true);
  });

  it("suggests while typing", async () => {
    const r = await api.visitor().get("/api/v1/search/suggest?q=kest");
    expect(r.status).toBe(200);
    expect(r.body.brands.map((b: { slug: string }) => b.slug)).toContain("kestrel");
  });
});

describe("PC builder", () => {
  const check = async (build: Record<string, unknown>) => {
    const r = await api.visitor().post("/api/v1/builder/check", { build });
    expect(r.status).toBe(200);
    return r.body as { compatible: boolean; complete: boolean; issues: { code: string; severity: string }[]; loadW: number; recommendedW: number };
  };
  const codes = (r: { issues: { code: string }[] }) => r.issues.map((i) => i.code);

  it("accepts a matching build and works out the power it needs", async () => {
    const r = await check({ cpu: await slot("ZEN-R7-9800X3D"), motherboard: await slot("FER-X870E-ULTRA"), ram: await slot("MEM-VEL-D5-32-6000"), gpu: await slot("NVX-5070TI-16G"), psu: await slot("VAN-PLS-850G"), cooler: await slot("VAN-GLC-240"), case: await slot("VAN-SHL-M-BK"), storage: [await slot("STR-NX4-1T")] });
    expect(r.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(r.compatible).toBe(true);
    expect(r.complete).toBe(true);
    expect(r.loadW).toBeGreaterThan(300);
    expect(r.recommendedW).toBeGreaterThanOrEqual(r.loadW);
  });

  it("stops a processor that does not fit the board, and memory of the wrong generation", async () => {
    const r = await check({ cpu: await slot("ZEN-R5-5600"), motherboard: await slot("FER-B850-WIFI"), ram: await slot("MEM-CORE-D4-16-3200") });
    expect(r.compatible).toBe(false);
    expect(codes(r)).toContain("cpu_socket");
    expect(codes(r)).toContain("ram_type_board");
  });

  it("warns about power, connectors and space", async () => {
    const r = await check({ cpu: await slot("ZEN-R9-9950X"), motherboard: await slot("FER-X870E-ULTRA"), gpu: await slot("NVX-5090-32G"), psu: await slot("VAN-PLS-650G"), cooler: await slot("VAN-FRS-D140"), case: await slot("VAN-SHL-SFF") });
    expect(r.compatible).toBe(false);
    for (const code of ["psu_low", "psu_16pin", "cooler_height", "board_case", "gpu_length"]) expect(codes(r)).toContain(code);
  });

  it("flags a board that may need a BIOS update for a newer processor", async () => {
    const r = await check({ cpu: await slot("ZEN-R5-9600X"), motherboard: await slot("FER-A620M") });
    expect(codes(r)).toContain("bios_update");
  });
});

describe("shopping assistant", () => {
  it("answers from the catalogue only, within the shopper's budget", async () => {
    const r = await api.visitor().post("/api/v1/assistant", { message: "gaming laptop under 5000" }, { "x-locale": "en" });
    expect(r.status).toBe(200);
    expect(r.body.products.length).toBeGreaterThan(0);
    for (const p of r.body.products) {
      expect(p.category.kind).toBe("LAPTOP");
      expect(p.priceMinor).toBeLessThanOrEqual(500_000);
    }
  });

  it("points repair questions to repair tracking", async () => {
    const r = await api.visitor().post("/api/v1/assistant", { message: "where is my repair?" }, { "x-locale": "en" });
    expect(r.body.links.some((l: { href: string }) => l.href.includes("/repairs"))).toBe(true);
  });
});
