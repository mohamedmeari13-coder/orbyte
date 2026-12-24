import { describe, expect, it } from "vitest";
import { candidateIssues, checkBuild, issueText, powerEstimate, type Build, type BuildPart } from "./compat";
import { includedTax } from "./money";
import { parseQuery, resolveFilterKeys } from "./query";
import { bestIndices, formatSpec, SPECS, TEMPLATES, validSpecValue, valuesDiffer } from "./specs";
import { canMove, ORDER_FLOW, REPAIR_FLOW } from "./statuses";
import { editDistance, normalizeText, searchTokens, wordForms } from "./text";
import { ean13CheckDigit, ean13Valid, internalBarcode, israeliIdValid, normalizeBarcode, normalizeImei, parsePhone, postalCodeValid } from "./validators";
import { PERMISSIONS, SYSTEM_ROLES } from "./permissions";
import { settingDefaults } from "./settings";

const part = (id: string, specs: BuildPart["specs"], priceMinor = 100_00): BuildPart => ({ id, name: id, priceMinor, specs });

const cpuAm5 = part("cpu", { "cpu.socket": "AM5", "cpu.tdp_w": 120, "cpu.igpu": true, "cpu.memory_types": ["DDR5"], "cpu.cooler_included": false, "cpu.generation": "Ryzen 9000", "cpu.unlocked": true }, 1500_00);
const boardAm5 = part("mb", {
  "mb.socket": "AM5",
  "mb.form_factor": "ATX",
  "mb.memory_type": "DDR5",
  "mb.memory_slots": 4,
  "mb.max_memory_gb": 192,
  "mb.max_memory_mts": 6400,
  "mb.m2_slots": 2,
  "mb.sata_ports": 4,
  "mb.overclocking": true,
  "mb.bios_ready": ["Ryzen 7000", "Ryzen 9000"],
});
const ddr5 = part("ram", { "ram.type": "DDR5", "ram.capacity_gb": 32, "ram.modules": 2, "ram.speed_mts": 6000, "ram.height_mm": 34 });
const gpu = part("gpu", { "gpu.tgp_w": 320, "gpu.length_mm": 310, "gpu.recommended_psu_w": 750, "gpu.power_connector": "16-pin (12V-2x6)" }, 4000_00);
const psu850 = part("psu", { "psu.wattage": 850, "psu.form_factor": "ATX", "psu.pcie_16pin": 1, "psu.pcie_8pin": 3 });
const airCooler = part("cooler", { "cooler.type": "Air", "cooler.sockets": ["AM4", "AM5", "LGA1700"], "cooler.height_mm": 158, "cooler.tdp_rating_w": 220 });
const midTower = part("case", { "case.form_factors": ["ATX", "Micro-ATX", "Mini-ITX"], "case.max_gpu_mm": 360, "case.max_cooler_mm": 165, "case.radiators": ["240", "280", "360"], "case.psu_form": "ATX", "case.bays_25": 2, "case.bays_35": 2 });
const nvme = part("ssd", { "storage.interface": "M.2 NVMe", "storage.form_factor": "M.2 2280" });

const goodBuild: Build = { cpu: cpuAm5, motherboard: boardAm5, ram: ddr5, gpu, psu: psu850, cooler: airCooler, case: midTower, storage: [nvme] };

describe("PC compatibility engine", () => {
  it("passes a correct build, with only the 'no operating system' note", () => {
    const r = checkBuild(goodBuild);
    expect(r.compatible).toBe(true);
    expect(r.complete).toBe(true);
    expect(r.issues.map((i) => i.code)).toEqual(["no_os"]);
    expect(r.totalMinor).toBe(1500_00 + 4000_00 + 6 * 100_00);
  });

  it("refuses a processor on a board with another socket", () => {
    const r = checkBuild({ ...goodBuild, motherboard: part("mb2", { ...boardAm5.specs, "mb.socket": "LGA1700" }) });
    expect(r.compatible).toBe(false);
    expect(r.issues[0]).toMatchObject({ code: "cpu_socket", severity: "error", params: { cpu: "AM5", board: "LGA1700" } });
    expect(issueText(r.issues[0]!, "en")).toContain("AM5");
  });

  it("refuses DDR4 memory on a DDR5 board, and too many modules", () => {
    const r = checkBuild({ ...goodBuild, ram: { ...part("ram4", { ...ddr5.specs, "ram.type": "DDR4" }), quantity: 3 } });
    const codes = r.issues.map((i) => i.code);
    expect(codes).toContain("ram_type_board");
    expect(codes).toContain("ram_type_cpu");
    expect(codes).toContain("ram_slots");
  });

  it("checks graphics card length and cooler height against the case", () => {
    const small = part("case2", { ...midTower.specs, "case.max_gpu_mm": 300, "case.max_cooler_mm": 150 });
    const codes = checkBuild({ ...goodBuild, case: small }).issues.map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(["gpu_length", "cooler_height"]));
    const tight = part("case3", { ...midTower.specs, "case.max_gpu_mm": 315 });
    expect(checkBuild({ ...goodBuild, case: tight }).issues.map((i) => i.code)).toContain("gpu_length_tight");
  });

  it("refuses a Mini-ITX case for an ATX board and an unsupported radiator", () => {
    const itx = part("itx", { ...midTower.specs, "case.form_factors": ["Mini-ITX"], "case.radiators": ["240"] });
    const aio = part("aio", { "cooler.type": "Liquid (AIO)", "cooler.sockets": ["AM5"], "cooler.radiator_mm": 360 });
    const codes = checkBuild({ ...goodBuild, case: itx, cooler: aio }).issues.map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(["board_case", "radiator"]));
  });

  it("sizes the power supply from the parts and flags a weak one", () => {
    const { loadW, recommendedW } = powerEstimate(goodBuild);
    // 120 × 1.35 + 320 + 2 × 5 + 7 + 50 + 25 = 574 W; × 1.4 = 803.6 → 850 W
    expect(loadW).toBe(574);
    expect(recommendedW).toBe(850);
    const weak = checkBuild({ ...goodBuild, psu: part("p", { ...psu850.specs, "psu.wattage": 550 }) });
    expect(weak.issues[0]).toMatchObject({ code: "psu_low", severity: "error" });
    const tight = checkBuild({ ...goodBuild, psu: part("p2", { ...psu850.specs, "psu.wattage": 750 }) });
    expect(tight.issues.map((i) => i.code)).toContain("psu_tight");
    expect(tight.compatible).toBe(true);
  });

  it("asks for a graphics card when the processor has no integrated graphics", () => {
    const f = part("cpuF", { ...cpuAm5.specs, "cpu.igpu": false });
    const r = checkBuild({ ...goodBuild, cpu: f, gpu: undefined });
    expect(r.issues.map((i) => i.code)).toContain("no_display");
    expect(r.missing).toContain("gpu");
  });

  it("warns about BIOS only when the data says so, and mentions Flashback", () => {
    const old = part("mbOld", { ...boardAm5.specs, "mb.bios_ready": ["Ryzen 7000"], "mb.bios_flashback": true });
    const r = checkBuild({ ...goodBuild, motherboard: old });
    expect(r.issues.find((i) => i.code === "bios_flashback")?.severity).toBe("warning");
    const unknown = part("mbNoData", { ...boardAm5.specs, "mb.bios_ready": undefined as never });
    expect(checkBuild({ ...goodBuild, motherboard: unknown }).issues.some((i) => i.code.startsWith("bios"))).toBe(false);
  });

  it("counts M.2 drives against the board's slots", () => {
    const r = checkBuild({ ...goodBuild, storage: [nvme, nvme, nvme] });
    expect(r.issues.find((i) => i.code === "m2_slots")?.params).toEqual({ need: 3, have: 2 });
  });

  it("reports only the new problems a candidate part would cause", () => {
    const issues = candidateIssues({ cpu: cpuAm5, motherboard: boardAm5 }, "ram", part("r4", { "ram.type": "DDR4", "ram.modules": 2, "ram.capacity_gb": 16 }));
    expect(issues.map((i) => i.code).sort()).toEqual(["ram_type_board", "ram_type_cpu"]);
  });

  it("explains every issue in all three languages", () => {
    const r = checkBuild({ ...goodBuild, motherboard: part("x", { ...boardAm5.specs, "mb.socket": "AM4" }) });
    for (const l of ["en", "ar", "he"] as const) expect(issueText(r.issues[0]!, l)).toMatch(/AM5/);
  });
});

describe("natural-language search", () => {
  it("reads 'Gaming laptop under 4000 NIS'", () => {
    const q = parseQuery("Gaming laptop under 4000 NIS");
    expect(q.kinds).toEqual(["LAPTOP"]);
    expect(q.useCase).toBe("gaming");
    expect(q.priceMaxMinor).toBe(4000_00);
    expect(q.specs).toContainEqual({ key: "gpu.vram_gb", op: "gte", value: 6 });
    expect(q.text).toBe("");
  });

  it("reads 'Phone with 256GB storage and good battery'", () => {
    const q = parseQuery("Phone with 256GB storage and good battery");
    expect(q.kinds).toEqual(["PHONE"]);
    expect(q.specs).toContainEqual({ key: "storage.capacity_gb", op: "gte", value: 256 });
    expect(q.specs).toContainEqual({ key: "battery.mah", op: "gte", value: 4500 });
    expect(q.text).toBe("");
  });

  it("reads 'Graphics card compatible with my computer'", () => {
    const q = parseQuery("Graphics card compatible with my computer");
    expect(q.kinds).toEqual(["GPU"]);
    expect(q.compatibleWithBuild).toBe(true);
    expect(q.text).toBe("");
  });

  it("reads Arabic: لابتوب للألعاب أقل من 4000 شيكل", () => {
    const q = parseQuery("لابتوب للألعاب أقل من 4000 شيكل");
    expect(q.kinds).toEqual(["LAPTOP"]);
    expect(q.useCase).toBe("gaming");
    expect(q.priceMaxMinor).toBe(4000_00);
  });

  it("reads Arabic: هاتف 256 جيجا بطارية قوية", () => {
    const q = parseQuery("هاتف 256 جيجا بطارية قوية");
    expect(q.kinds).toEqual(["PHONE"]);
    expect(q.specs).toContainEqual({ key: "storage.capacity_gb", op: "gte", value: 256 });
    expect(q.specs).toContainEqual({ key: "battery.mah", op: "gte", value: 4500 });
  });

  it("reads Hebrew: מחשב נייד לגיימינג עד 4,000 ש\"ח", () => {
    const q = parseQuery('מחשב נייד לגיימינג עד 4,000 ש"ח');
    expect(q.kinds).toEqual(["LAPTOP"]);
    expect(q.useCase).toBe("gaming");
    expect(q.priceMaxMinor).toBe(4000_00);
  });

  it("reads Hebrew with a prefix: והטלפון עם 512GB", () => {
    const q = parseQuery("והטלפון עם 512GB");
    expect(q.kinds).toEqual(["PHONE"]);
    expect(q.specs[0]).toEqual({ key: "storage.capacity_gb", op: "gte", value: 512 });
  });

  it("tells memory from storage and reads ranges, refresh rates and sockets", () => {
    const q = parseQuery("laptop for programming 32gb ram 1tb between 3000 and 6000 nis");
    expect(q.specs).toContainEqual({ key: "memory.ram_gb", op: "gte", value: 32 });
    expect(q.specs).toContainEqual({ key: "storage.capacity_gb", op: "gte", value: 1000 });
    expect([q.priceMinMinor, q.priceMaxMinor]).toEqual([3000_00, 6000_00]);
    expect(parseQuery("27 inch monitor 165hz").specs).toContainEqual({ key: "display.refresh_hz", op: "gte", value: 165 });
    const s = parseQuery("am5 motherboard ddr5");
    expect(s.kinds).toEqual(["MOTHERBOARD"]);
    expect(s.specs.flatMap((f) => resolveFilterKeys(f, s.kinds)).map((f) => f.key).sort()).toEqual(["mb.memory_type", "mb.socket"]);
  });

  it("keeps unknown words as text and does not read model numbers as prices", () => {
    const q = parseQuery("nexa 15 pro");
    expect(q.priceMaxMinor).toBeUndefined();
    expect(q.text).toBe("nexa 15 pro");
  });

  it("understands refurbished, cheapest and noise cancelling", () => {
    const q = parseQuery("cheapest refurbished noise cancelling headphones");
    expect(q).toMatchObject({ refurbished: true, sort: "price_asc", kinds: ["HEADPHONES"] });
    expect(q.specs).toContainEqual({ key: "audio.anc", op: "eq", value: true });
  });
});

describe("text normalisation", () => {
  it("unifies Arabic letters, removes diacritics and Hebrew points, keeps decimals", () => {
    expect(normalizeText("الشّاشة")).toBe("الشاشه");
    expect(normalizeText("أحدث إصدار")).toBe("احدث اصدار");
    expect(normalizeText("שָׁלוֹם")).toBe("שלום");
    expect(normalizeText('Screen 6.7" — ₪4,000!')).toBe('screen 6.7" ₪4.000');
    expect(normalizeText("٢٥٦ جيجا")).toBe("256 جيجا");
  });

  it("strips common Arabic and Hebrew prefixes", () => {
    expect(wordForms("الهاتف")).toContain("هاتف");
    expect(wordForms("והמחשב")).toContain("מחשב");
    expect(wordForms("לב")).toEqual(["לב"]);
    expect(searchTokens("بالكاميرا")).toContain("كاميرا");
  });

  it("measures typos", () => {
    expect(editDistance("laptop", "labtop")).toBe(1);
    expect(editDistance("headphones", "headphnes")).toBe(1);
    expect(editDistance("phone", "monitor", 2)).toBe(3);
  });
});

describe("identifiers", () => {
  it("validates IMEI numbers with the Luhn check", () => {
    expect(normalizeImei("49-015420-323751-8")).toBe("490154203237518");
    expect(normalizeImei("490154203237519")).toBeNull();
    expect(normalizeImei("12345")).toBeNull();
  });

  it("validates and creates EAN-13 barcodes", () => {
    expect(ean13Valid("4006381333931")).toBe(true);
    expect(ean13Valid("4006381333932")).toBe(false);
    expect(ean13CheckDigit("400638133393")).toBe(1);
    const own = internalBarcode(42);
    expect(own).toMatch(/^29\d{11}$/);
    expect(ean13Valid(own)).toBe(true);
    expect(normalizeBarcode("036000291452")).toBe("0036000291452");
  });

  it("reads Israeli phone numbers in any spelling", () => {
    expect(parsePhone("050-1234567")).toEqual({ e164: "+972501234567", display: "050-123-4567", mobile: true });
    expect(parsePhone("+972 50 123 4567")?.e164).toBe("+972501234567");
    expect(parsePhone("00972-3-5551234")).toEqual({ e164: "+97235551234", display: "03-555-1234", mobile: false });
    expect(parsePhone("0599123456")?.e164).toBe("+970599123456");
    expect(parsePhone("12345")).toBeNull();
  });

  it("checks ID numbers and postal codes", () => {
    expect(israeliIdValid("000000018")).toBe(true);
    expect(israeliIdValid("000000019")).toBe(false);
    expect(postalCodeValid("6100000")).toBe(true);
    expect(postalCodeValid("61000")).toBe(false);
  });
});

describe("specifications", () => {
  it("has unique keys and every template uses known keys", () => {
    const keys = SPECS.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const [kind, t] of Object.entries(TEMPLATES)) {
      for (const k of [...t!.keys, ...t!.filters, ...t!.highlights]) expect(keys, `${kind}: ${k}`).toContain(k);
    }
  });

  it("names every specification in all three languages", () => {
    for (const s of SPECS) for (const l of ["en", "ar", "he"] as const) expect(s.label[l], `${s.key} ${l}`).toBeTruthy();
  });

  it("formats values with units", () => {
    expect(formatSpec("display.size_in", 6.7, "en")).toBe("6.7″");
    expect(formatSpec("storage.capacity_gb", 1000, "en")).toBe("1 TB");
    expect(formatSpec("display.refresh_hz", 120, "en")).toBe("120 Hz");
    expect(formatSpec("conn.5g", true, "he")).toBe("כן");
  });

  it("validates values against their type", () => {
    expect(validSpecValue("display.panel", "OLED")).toBe(true);
    expect(validSpecValue("display.panel", "Plasma")).toBe(false);
    expect(validSpecValue("battery.mah", "5000")).toBe(false);
    expect(validSpecValue("no.such.key", 1)).toBe(false);
  });

  it("finds the best values in a comparison row", () => {
    expect(bestIndices("battery.mah", [4500, 5000, undefined])).toEqual([1]);
    expect(bestIndices("build.weight_g", [190, 170, 170])).toEqual([1, 2]);
    expect(bestIndices("display.panel", ["OLED", "IPS"])).toEqual([]);
    expect(valuesDiffer([120, 120])).toBe(false);
    expect(valuesDiffer([120, undefined])).toBe(true);
  });
});

describe("statuses, roles, settings and money", () => {
  it("allows only listed moves", () => {
    expect(canMove(ORDER_FLOW, "PENDING_PAYMENT", "PAID")).toBe(true);
    expect(canMove(ORDER_FLOW, "CANCELLED", "PAID")).toBe(false);
    expect(canMove(REPAIR_FLOW, "AWAITING_APPROVAL", "APPROVED")).toBe(true);
    expect(canMove(REPAIR_FLOW, "COLLECTED", "IN_REPAIR")).toBe(false);
  });

  it("gives the owner every permission and only known permissions to others", () => {
    const owner = SYSTEM_ROLES.find((r) => r.key === "owner")!;
    expect([...owner.permissions].sort()).toEqual([...PERMISSIONS].sort());
    for (const r of SYSTEM_ROLES) for (const p of r.permissions) expect(PERMISSIONS).toContain(p);
  });

  it("starts settings from safe defaults", () => {
    expect(settingDefaults("tax").vatPercent).toBe(18);
    expect(settingDefaults("checkout").holdMinutes).toBe(30);
  });

  it("works out the VAT inside a price", () => {
    // ₪1,180 including 18% VAT holds ₪180 VAT.
    expect(includedTax(1180_00, 18)).toBe(180_00);
  });
});
