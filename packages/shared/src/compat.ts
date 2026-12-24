import type { BuildSlot } from "./categories";
import type { Locale, LocalizedText } from "./locales";
import type { SpecValue } from "./specs";

/**
 * The PC builder's compatibility engine. It works only from the specification values stored on
 * each part (never from guesses): a rule whose data is missing on either side is skipped and, where
 * it matters, reported as "not enough data to check". Errors block "Add build to cart"; warnings and
 * notes are shown but do not block.
 */
export interface BuildPart {
  id: string;
  name: string;
  priceMinor: number;
  specs: Record<string, SpecValue>;
  quantity?: number;
}

export type Build = Partial<Record<Exclude<BuildSlot, "storage" | "accessory">, BuildPart>> & {
  storage?: BuildPart[];
  accessory?: BuildPart[];
};

export type Severity = "error" | "warning" | "info";

export interface Issue {
  code: IssueCode;
  severity: Severity;
  slots: BuildSlot[];
  params?: Record<string, string | number>;
}

export type IssueCode =
  | "cpu_socket"
  | "cooler_socket"
  | "cooler_missing"
  | "cooler_included"
  | "ram_type_board"
  | "ram_type_cpu"
  | "ram_slots"
  | "ram_capacity"
  | "ram_speed"
  | "ram_clearance"
  | "board_case"
  | "gpu_length"
  | "gpu_length_tight"
  | "cooler_height"
  | "radiator"
  | "psu_form"
  | "psu_form_bracket"
  | "psu_low"
  | "psu_tight"
  | "psu_16pin"
  | "psu_8pin"
  | "m2_slots"
  | "sata_ports"
  | "bays_25"
  | "bays_35"
  | "no_display"
  | "bios_update"
  | "bios_flashback"
  | "no_overclock"
  | "board_tdp"
  | "cooler_tdp"
  | "no_os"
  | "missing_data";

const num = (v: SpecValue | undefined): number | undefined => (typeof v === "number" ? v : undefined);
const str = (v: SpecValue | undefined): string | undefined => (typeof v === "string" ? v : undefined);
const list = (v: SpecValue | undefined): string[] | undefined => (Array.isArray(v) ? v : typeof v === "string" ? v.split(/\s*,\s*/) : undefined);
const bool = (v: SpecValue | undefined): boolean | undefined => (typeof v === "boolean" ? v : undefined);
const qty = (p: BuildPart) => Math.max(1, p.quantity ?? 1);

/** Motherboard sizes from largest to smallest; a case listing a size fits the smaller ones too only if it says so. */
const norm = (s: string) => s.trim().toLowerCase().replace(/[\s-]/g, "");

/** Estimated power draw of the build at full load, and the power supply size we recommend. */
export function powerEstimate(build: Build): { loadW: number; recommendedW: number } {
  const cpu = num(build.cpu?.specs["cpu.tdp_w"]) ?? 0;
  const gpu = num(build.gpu?.specs["gpu.tgp_w"]) ?? 0;
  const ramModules = build.ram ? (num(build.ram.specs["ram.modules"]) ?? 2) * qty(build.ram) : 0;
  const drives = (build.storage ?? []).reduce((n, d) => n + qty(d), 0);
  const aio = str(build.cooler?.specs["cooler.type"])?.startsWith("Liquid") ? 1 : 0;
  // Processors may briefly draw well above TDP: allow a third more. Board, fans and USB devices: about 75 W.
  const loadW = Math.round(cpu * 1.35 + gpu + ramModules * 5 + drives * 7 + aio * 12 + (build.motherboard ? 50 : 0) + 25);
  // 40% headroom keeps the power supply in its efficient range and absorbs graphics-card spikes,
  // then round up to the next common size; never below the card maker's own recommendation.
  const sizes = [450, 550, 650, 750, 850, 1000, 1200, 1600];
  const target = Math.max(loadW * 1.4, num(build.gpu?.specs["gpu.recommended_psu_w"]) ?? 0);
  const recommendedW = sizes.find((s) => s >= target) ?? Math.ceil(target / 100) * 100;
  return { loadW, recommendedW };
}

export interface BuildCheck {
  issues: Issue[];
  /** No errors. */
  compatible: boolean;
  /** Every part needed to switch the computer on is chosen. */
  complete: boolean;
  missing: BuildSlot[];
  loadW: number;
  recommendedW: number;
  totalMinor: number;
}

export function checkBuild(build: Build): BuildCheck {
  const issues: Issue[] = [];
  const add = (code: IssueCode, severity: Severity, slots: BuildSlot[], params?: Issue["params"]) => issues.push({ code, severity, slots, params });
  const { cpu, motherboard: mb, gpu, ram, psu, cooler } = build;
  const pcCase = build.case;
  const drives = build.storage ?? [];

  // Processor ↔ motherboard
  if (cpu && mb) {
    const a = str(cpu.specs["cpu.socket"]);
    const b = str(mb.specs["mb.socket"]);
    if (a && b && a !== b) add("cpu_socket", "error", ["cpu", "motherboard"], { cpu: a, board: b });
    if (!a || !b) add("missing_data", "info", ["cpu", "motherboard"], { what: "socket" });
    const gen = str(cpu.specs["cpu.generation"]);
    const ready = list(mb.specs["mb.bios_ready"]);
    if (a === b && gen && ready && !ready.some((r) => norm(r) === norm(gen))) {
      if (bool(mb.specs["mb.bios_flashback"])) add("bios_flashback", "warning", ["cpu", "motherboard"], { generation: gen });
      else add("bios_update", "warning", ["cpu", "motherboard"], { generation: gen });
    }
    if (bool(cpu.specs["cpu.unlocked"]) && bool(mb.specs["mb.overclocking"]) === false) add("no_overclock", "info", ["cpu", "motherboard"]);
    const tdp = num(cpu.specs["cpu.tdp_w"]);
    const maxTdp = num(mb.specs["mb.max_cpu_tdp_w"]);
    if (tdp && maxTdp && tdp > maxTdp) add("board_tdp", "warning", ["cpu", "motherboard"], { tdp, max: maxTdp });
  }

  // Cooling
  const socket = str(cpu?.specs["cpu.socket"]) ?? str(mb?.specs["mb.socket"]);
  if (cooler) {
    const fits = list(cooler.specs["cooler.sockets"]);
    if (socket && fits && !fits.some((f) => norm(f) === norm(socket))) add("cooler_socket", "error", ["cooler", cpu ? "cpu" : "motherboard"], { socket });
    const tdp = num(cpu?.specs["cpu.tdp_w"]);
    const rating = num(cooler.specs["cooler.tdp_rating_w"]);
    if (tdp && rating && tdp > rating) add("cooler_tdp", "warning", ["cooler", "cpu"], { tdp, rating });
    const clearance = num(cooler.specs["cooler.ram_clearance_mm"]);
    const ramHeight = num(ram?.specs["ram.height_mm"]);
    if (clearance && ramHeight && ramHeight > clearance) add("ram_clearance", "warning", ["cooler", "ram"], { ram: ramHeight, clearance });
  } else if (cpu) {
    if (bool(cpu.specs["cpu.cooler_included"])) add("cooler_included", "info", ["cooler"]);
    else add("cooler_missing", "warning", ["cooler"]);
  }

  // Memory
  if (ram) {
    const type = str(ram.specs["ram.type"]);
    const boardType = str(mb?.specs["mb.memory_type"]);
    if (type && boardType && type !== boardType) add("ram_type_board", "error", ["ram", "motherboard"], { ram: type, board: boardType });
    const cpuTypes = list(cpu?.specs["cpu.memory_types"]);
    if (type && cpuTypes && !cpuTypes.includes(type)) add("ram_type_cpu", "error", ["ram", "cpu"], { ram: type });
    const modules = (num(ram.specs["ram.modules"]) ?? 1) * qty(ram);
    const slots = num(mb?.specs["mb.memory_slots"]);
    if (slots && modules > slots) add("ram_slots", "error", ["ram", "motherboard"], { modules, slots });
    const total = (num(ram.specs["ram.capacity_gb"]) ?? 0) * qty(ram);
    const max = num(mb?.specs["mb.max_memory_gb"]);
    if (max && total > max) add("ram_capacity", "error", ["ram", "motherboard"], { total, max });
    const speed = num(ram.specs["ram.speed_mts"]);
    const maxSpeed = num(mb?.specs["mb.max_memory_mts"]);
    if (speed && maxSpeed && speed > maxSpeed) add("ram_speed", "info", ["ram", "motherboard"], { speed, max: maxSpeed });
  }

  // Case ↔ board, card, cooler, power supply, drives
  if (pcCase) {
    const sizes = list(pcCase.specs["case.form_factors"]);
    const board = str(mb?.specs["mb.form_factor"]);
    if (sizes && board && !sizes.some((s) => norm(s) === norm(board))) add("board_case", "error", ["motherboard", "case"], { board });
    const maxGpu = num(pcCase.specs["case.max_gpu_mm"]);
    const len = num(gpu?.specs["gpu.length_mm"]);
    if (maxGpu && len) {
      if (len > maxGpu) add("gpu_length", "error", ["gpu", "case"], { length: len, max: maxGpu });
      else if (maxGpu - len < 10) add("gpu_length_tight", "warning", ["gpu", "case"], { length: len, max: maxGpu });
    }
    if (cooler && str(cooler.specs["cooler.type"]) === "Air") {
      const h = num(cooler.specs["cooler.height_mm"]);
      const maxH = num(pcCase.specs["case.max_cooler_mm"]);
      if (h && maxH && h > maxH) add("cooler_height", "error", ["cooler", "case"], { height: h, max: maxH });
    }
    if (cooler && str(cooler.specs["cooler.type"])?.startsWith("Liquid")) {
      const r = num(cooler.specs["cooler.radiator_mm"]);
      const ok = list(pcCase.specs["case.radiators"]);
      if (r && ok && !ok.map((x) => Number.parseInt(x, 10)).includes(r)) add("radiator", "error", ["cooler", "case"], { size: r });
    }
    const caseForm = str(pcCase.specs["case.psu_form"]);
    const psuForm = str(psu?.specs["psu.form_factor"]);
    if (caseForm && psuForm && caseForm !== psuForm) {
      if (caseForm === "ATX" && psuForm === "SFX") add("psu_form_bracket", "info", ["psu", "case"]);
      else add("psu_form", "error", ["psu", "case"], { psu: psuForm, case: caseForm });
    }
    const need25 = drives.filter((d) => str(d.specs["storage.form_factor"]) === '2.5"').reduce((n, d) => n + qty(d), 0);
    const need35 = drives.filter((d) => str(d.specs["storage.form_factor"]) === '3.5"').reduce((n, d) => n + qty(d), 0);
    const bays25 = num(pcCase.specs["case.bays_25"]);
    const bays35 = num(pcCase.specs["case.bays_35"]);
    if (bays25 !== undefined && need25 > bays25 + Math.max(0, (bays35 ?? 0) - need35)) add("bays_25", "error", ["storage", "case"], { need: need25, have: bays25 });
    if (bays35 !== undefined && need35 > bays35) add("bays_35", "error", ["storage", "case"], { need: need35, have: bays35 });
  }

  // Drives ↔ board
  if (mb && drives.length) {
    const m2 = drives.filter((d) => str(d.specs["storage.interface"]) === "M.2 NVMe").reduce((n, d) => n + qty(d), 0);
    const sata = drives.filter((d) => str(d.specs["storage.interface"]) === "SATA").reduce((n, d) => n + qty(d), 0);
    const m2Slots = num(mb.specs["mb.m2_slots"]);
    const sataPorts = num(mb.specs["mb.sata_ports"]);
    if (m2Slots !== undefined && m2 > m2Slots) add("m2_slots", "error", ["storage", "motherboard"], { need: m2, have: m2Slots });
    if (sataPorts !== undefined && sata > sataPorts) add("sata_ports", "error", ["storage", "motherboard"], { need: sata, have: sataPorts });
  }

  // Picture output
  if (cpu && !gpu && bool(cpu.specs["cpu.igpu"]) === false) add("no_display", "error", ["gpu", "cpu"]);

  // Power
  const { loadW, recommendedW } = powerEstimate(build);
  if (psu) {
    const w = num(psu.specs["psu.wattage"]);
    if (w && w < loadW) add("psu_low", "error", ["psu"], { watts: w, load: loadW, recommended: recommendedW });
    else if (w && w < recommendedW) add("psu_tight", "warning", ["psu"], { watts: w, load: loadW, recommended: recommendedW });
    const connector = str(gpu?.specs["gpu.power_connector"]);
    if (connector && /16-pin|12V-2x6|12VHPWR/i.test(connector) && (num(psu.specs["psu.pcie_16pin"]) ?? 0) < 1) add("psu_16pin", "warning", ["psu", "gpu"]);
    const need8 = num(gpu?.specs["gpu.pcie_8pin"]);
    const have8 = num(psu.specs["psu.pcie_8pin"]);
    if (need8 && have8 !== undefined && need8 > have8) add("psu_8pin", "error", ["psu", "gpu"], { need: need8, have: have8 });
  }

  if (!build.os && (cpu || mb)) add("no_os", "info", ["os"]);

  const required: BuildSlot[] = ["cpu", "motherboard", "ram", "storage", "psu", "case"];
  if (cpu && bool(cpu.specs["cpu.igpu"]) === false) required.push("gpu");
  if (cpu && !bool(cpu.specs["cpu.cooler_included"])) required.push("cooler");
  const missing = required.filter((s) => (s === "storage" ? drives.length === 0 : !build[s as keyof Build]));

  const parts: BuildPart[] = [cpu, mb, gpu, ram, psu, cooler, pcCase, build.os, ...drives, ...(build.accessory ?? [])].filter((p): p is BuildPart => Boolean(p));
  const totalMinor = parts.reduce((sum, p) => sum + p.priceMinor * qty(p), 0);
  const order: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
  issues.sort((a, b) => order[a.severity] - order[b.severity]);
  return {
    issues,
    compatible: !issues.some((i) => i.severity === "error"),
    complete: missing.length === 0,
    missing,
    loadW,
    recommendedW,
    totalMinor,
  };
}

/**
 * The issues one candidate part would cause in the current build: the builder greys out parts
 * with errors and labels those with warnings, and search uses it for "compatible with my build".
 */
export function candidateIssues(build: Build, slot: BuildSlot, part: BuildPart): Issue[] {
  const before = new Set(checkBuild(build).issues.map((i) => `${i.code}|${i.slots.join(",")}`));
  const next: Build = { ...build };
  if (slot === "storage") next.storage = [...(build.storage ?? []), part];
  else if (slot === "accessory") next.accessory = [...(build.accessory ?? []), part];
  else next[slot] = part;
  return checkBuild(next).issues.filter((i) => i.slots.includes(slot) && !before.has(`${i.code}|${i.slots.join(",")}`) && i.code !== "missing_data");
}

const T = (en: string, ar: string, he: string): LocalizedText => ({ en, ar, he });

/** Explanations for every issue, with {placeholders} filled from the issue's params. */
export const ISSUE_TEXT: Record<IssueCode, LocalizedText> = {
  cpu_socket: T(
    "The processor uses socket {cpu} but the motherboard has {board}. They cannot be fitted together.",
    "المعالج يستخدم المقبس {cpu} واللوحة الأم مقبسها {board}. لا يمكن تركيبهما معًا.",
    "המעבד בתושבת {cpu} ולוח האם בתושבת {board}. אי אפשר להרכיב אותם יחד.",
  ),
  cooler_socket: T(
    "This cooler has no mounting for socket {socket}.",
    "هذا المبرد ليس له تثبيت للمقبس {socket}.",
    "לקירור הזה אין תושבת ל־{socket}.",
  ),
  cooler_missing: T(
    "This processor comes without a cooler. Choose one.",
    "هذا المعالج يأتي بلا مبرد. اختر مبردًا.",
    "המעבד מגיע בלי קירור. בחרו קירור.",
  ),
  cooler_included: T(
    "The processor's own boxed cooler will be used. A stronger cooler is optional.",
    "سيُستخدم المبرد المرفق مع المعالج. المبرد الأقوى اختياري.",
    "ייעשה שימוש בקירור שמגיע עם המעבד. קירור חזק יותר אופציונלי.",
  ),
  ram_type_board: T(
    "The memory is {ram} but the motherboard takes {board}.",
    "الذاكرة من نوع {ram} واللوحة الأم تقبل {board}.",
    "הזיכרון מסוג {ram} ולוח האם מקבל {board}.",
  ),
  ram_type_cpu: T("The processor does not support {ram} memory.", "المعالج لا يدعم ذاكرة {ram}.", "המעבד לא תומך בזיכרון {ram}."),
  ram_slots: T(
    "{modules} memory modules chosen, but the motherboard has {slots} slots.",
    "اخترت {modules} شرائح ذاكرة واللوحة الأم فيها {slots} فتحات.",
    "נבחרו {modules} מודולי זיכרון אבל ללוח האם יש {slots} חריצים.",
  ),
  ram_capacity: T(
    "{total} GB of memory is more than the motherboard's maximum of {max} GB.",
    "{total} جيجابايت أكثر من الحد الأقصى للوحة الأم وهو {max} جيجابايت.",
    "‏{total}GB זיכרון זה יותר מהמקסימום של לוח האם, {max}GB.",
  ),
  ram_speed: T(
    "The memory is rated {speed} MT/s; this board runs memory at up to {max} MT/s, so it will run slower.",
    "سرعة الذاكرة {speed} MT/s؛ اللوحة تشغّل الذاكرة حتى {max} MT/s، فستعمل أبطأ.",
    "הזיכרון מדורג {speed} MT/s; הלוח מריץ עד {max} MT/s, כך שהוא יעבוד לאט יותר.",
  ),
  ram_clearance: T(
    "The memory is {ram} mm tall but the cooler leaves {clearance} mm: the cooler's fan may need to sit higher.",
    "ارتفاع الذاكرة {ram} مم والمبرد يترك {clearance} مم: قد تحتاج مروحة المبرد إلى رفعها.",
    "גובה הזיכרון {ram} מ\"מ והקירור משאיר {clearance} מ\"מ: ייתכן שצריך להגביה את המאוורר.",
  ),
  board_case: T(
    "A {board} motherboard does not fit in this case.",
    "لوحة أم بحجم {board} لا تدخل في هذا الصندوق.",
    "לוח אם בגודל {board} לא נכנס למארז הזה.",
  ),
  gpu_length: T(
    "The graphics card is {length} mm long; this case takes cards up to {max} mm.",
    "طول بطاقة الرسومات {length} مم؛ هذا الصندوق يتسع لبطاقات حتى {max} مم.",
    "אורך כרטיס המסך {length} מ\"מ; המארז מקבל כרטיסים עד {max} מ\"מ.",
  ),
  gpu_length_tight: T(
    "The graphics card fits with under 10 mm to spare ({length} of {max} mm). Front fans or a radiator may be in the way.",
    "بطاقة الرسومات تدخل بهامش أقل من 10 مم ({length} من {max} مم). قد تعترضها المراوح الأمامية أو المشعاع.",
    "כרטיס המסך נכנס עם פחות מ־10 מ\"מ מרווח ({length} מתוך {max}). מאווררים קדמיים או רדיאטור עלולים להפריע.",
  ),
  cooler_height: T(
    "The cooler is {height} mm tall; this case fits coolers up to {max} mm.",
    "ارتفاع المبرد {height} مم؛ الصندوق يتسع لمبردات حتى {max} مم.",
    "גובה הקירור {height} מ\"מ; המארז מקבל עד {max} מ\"מ.",
  ),
  radiator: T("The case has no mounting for a {size} mm radiator.", "الصندوق لا يدعم مشعاعًا بحجم {size} مم.", "אין במארז מקום לרדיאטור {size} מ\"מ."),
  psu_form: T(
    "An {psu} power supply does not fit this case, which takes {case}.",
    "مزوّد طاقة {psu} لا يدخل هذا الصندوق، فهو يأخذ {case}.",
    "ספק {psu} לא נכנס למארז הזה, שמקבל {case}.",
  ),
  psu_form_bracket: T(
    "An SFX power supply fits this ATX case with an adapter bracket.",
    "مزوّد طاقة SFX يدخل هذا الصندوق ATX باستخدام حامل محوّل.",
    "ספק SFX נכנס למארז ATX עם תושבת מתאם.",
  ),
  psu_low: T(
    "The {watts} W power supply is below the build's estimated {load} W load. Choose at least {recommended} W.",
    "مزوّد الطاقة {watts} واط أقل من الحمل المقدّر {load} واط. اختر {recommended} واط على الأقل.",
    "ספק של {watts}W נמוך מהעומס המשוער {load}W. בחרו לפחות {recommended}W.",
  ),
  psu_tight: T(
    "The {watts} W power supply covers the estimated {load} W load with little headroom; we recommend {recommended} W.",
    "مزوّد الطاقة {watts} واط يغطي الحمل المقدّر {load} واط بهامش ضئيل؛ نوصي بـ {recommended} واط.",
    "ספק של {watts}W מכסה את העומס המשוער {load}W עם מרווח קטן; אנו ממליצים על {recommended}W.",
  ),
  psu_16pin: T(
    "The graphics card uses a 16-pin (12V-2x6) plug and this power supply has none: use the card's adapter or choose an ATX 3.x supply.",
    "بطاقة الرسومات تستخدم قابس 16-pin ‏(12V-2x6) ومزوّد الطاقة لا يملكه: استخدم المحوّل المرفق أو اختر مزوّد ATX 3.x.",
    "כרטיס המסך משתמש בתקע 16-pin ‏(12V-2x6) ולספק אין כזה: השתמשו במתאם או בחרו ספק ATX 3.x.",
  ),
  psu_8pin: T(
    "The graphics card needs {need} 8-pin power cables; this supply has {have}.",
    "بطاقة الرسومات تحتاج {need} كابلات 8-pin؛ هذا المزوّد فيه {have}.",
    "כרטיס המסך צריך {need} כבלי 8-pin; לספק יש {have}.",
  ),
  m2_slots: T("{need} M.2 drives chosen; the motherboard has {have} M.2 slots.", "اخترت {need} أقراص M.2؛ اللوحة فيها {have} فتحات M.2.", "נבחרו {need} כונני M.2; ללוח יש {have} חריצי M.2."),
  sata_ports: T("{need} SATA drives chosen; the motherboard has {have} SATA ports.", "اخترت {need} أقراص SATA؛ اللوحة فيها {have} منافذ SATA.", "נבחרו {need} כונני SATA; ללוח יש {have} חיבורי SATA."),
  bays_25: T("{need} 2.5\" drives chosen; the case has {have} bays for them.", "اخترت {need} أقراص 2.5\"؛ الصندوق فيه {have} حجرات لها.", "נבחרו {need} כוננים 2.5\"; במארז {have} מפרצים."),
  bays_35: T("{need} 3.5\" drives chosen; the case has {have} bays for them.", "اخترت {need} أقراص 3.5\"؛ الصندوق فيه {have} حجرات لها.", "נבחרו {need} כוננים 3.5\"; במארז {have} מפרצים."),
  no_display: T(
    "This processor has no built-in graphics: add a graphics card or the screen will stay black.",
    "هذا المعالج بلا رسومات مدمجة: أضف بطاقة رسومات وإلا ستبقى الشاشة سوداء.",
    "למעבד אין גרפיקה מובנית: הוסיפו כרטיס מסך, אחרת המסך יישאר שחור.",
  ),
  bios_update: T(
    "The motherboard's factory BIOS may not recognise {generation} processors yet. We can update it in store before delivery.",
    "قد لا يتعرّف BIOS المصنع في اللوحة على معالجات {generation} بعد. يمكننا تحديثه في المتجر قبل التسليم.",
    "ייתכן שה־BIOS המקורי של הלוח עדיין לא מזהה מעבדי {generation}. נוכל לעדכן בחנות לפני המסירה.",
  ),
  bios_flashback: T(
    "The factory BIOS may need an update for {generation} processors. This board has BIOS Flashback, so it can be updated from a USB stick without a processor.",
    "قد يحتاج BIOS المصنع إلى تحديث لمعالجات {generation}. هذه اللوحة تدعم BIOS Flashback فيمكن تحديثها من ذاكرة USB دون معالج.",
    "ייתכן שה־BIOS יצטרך עדכון למעבדי {generation}. ללוח יש BIOS Flashback, כך שאפשר לעדכן מדיסק און קי בלי מעבד.",
  ),
  no_overclock: T(
    "The processor is unlocked, but this motherboard's chipset does not allow overclocking it. It will run at its normal speeds.",
    "المعالج قابل لكسر السرعة لكن شريحة هذه اللوحة لا تسمح بذلك. سيعمل بسرعاته العادية.",
    "המעבד פתוח להאצה אבל השבבים של הלוח לא מאפשרים זאת. הוא יעבוד במהירויות הרגילות.",
  ),
  board_tdp: T(
    "The processor's {tdp} W TDP is above what the motherboard is rated for ({max} W).",
    "TDP المعالج {tdp} واط أعلى مما صُممت له اللوحة ({max} واط).",
    "ה־TDP של המעבד, {tdp}W, גבוה ממה שהלוח מדורג אליו ({max}W).",
  ),
  cooler_tdp: T(
    "The cooler is rated for {rating} W; the processor's TDP is {tdp} W. Expect higher temperatures and fan noise.",
    "المبرد مصنّف لـ {rating} واط؛ و TDP المعالج {tdp} واط. توقّع حرارة وضجيج مراوح أعلى.",
    "הקירור מדורג ל־{rating}W; ה־TDP של המעבד {tdp}W. צפו לטמפרטורות ורעש גבוהים יותר.",
  ),
  no_os: T("No operating system chosen. The computer will arrive without one.", "لم تختر نظام تشغيل. سيصل الحاسوب من دونه.", "לא נבחרה מערכת הפעלה. המחשב יגיע בלעדיה."),
  missing_data: T(
    "We do not have enough data to check {what}. Ask our team before ordering.",
    "ليست لدينا بيانات كافية لفحص {what}. اسأل فريقنا قبل الطلب.",
    "אין לנו מספיק נתונים לבדוק {what}. שאלו את הצוות לפני ההזמנה.",
  ),
};

export function issueText(issue: Issue, locale: Locale): string {
  const template = ISSUE_TEXT[issue.code][locale] ?? ISSUE_TEXT[issue.code].en ?? issue.code;
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(issue.params?.[k] ?? ""));
}
