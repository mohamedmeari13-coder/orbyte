import type { Locale } from "./locales";
import type { CategoryKind } from "./categories";
import { normalizeText, wordForms } from "./text";

/**
 * Reads what a shopper typed, in Arabic, Hebrew or English, and turns the parts it understands into
 * structured filters: product kind, price limits, storage and memory sizes, use (gaming, coding,
 * office), qualities ("good battery", "light", "fast charging"), refurbished, sort order and
 * "compatible with my computer". What it does not understand stays as free text for the full-text
 * and typo-tolerant search. Every rule here maps a phrase to a specification threshold that the
 * catalogue data can answer; nothing is scored from invented benchmarks.
 */
export type UseCase = "gaming" | "programming" | "office" | "creative" | "student";
export type SortKey = "relevance" | "price_asc" | "price_desc" | "rating" | "newest" | `spec_desc:${string}` | `spec_asc:${string}`;

export interface SpecFilter {
  key: string;
  op: "gte" | "lte" | "eq";
  value: number | string | boolean;
}

export interface ParsedQuery {
  /** Words left for text search, normalised. */
  text: string;
  kinds: CategoryKind[];
  useCase?: UseCase;
  priceMinMinor?: number;
  priceMaxMinor?: number;
  specs: SpecFilter[];
  sort?: SortKey;
  refurbished?: boolean;
  compatibleWithBuild?: boolean;
  /** What was understood, for the "We searched for…" chips. */
  understood: { kind: "category" | "price" | "spec" | "use" | "sort" | "condition" | "compat"; label: string }[];
}

type Phrase = { words: string[]; kind: CategoryKind[] };

/** Words that name a kind of product. Multi-word phrases come first so they win. */
const KIND_WORDS: Phrase[] = [
  { words: ["graphics card", "video card", "كرت شاشه", "كرت الشاشه", "بطاقه رسومات", "بطاقه الرسومات", "كارت شاشه", "כרטיס מסך", "כרטיס גרפי", "gpu"], kind: ["GPU"] },
  { words: ["power supply", "مزود طاقه", "مزود الطاقه", "باور سبلاي", "ספק כוח", "psu"], kind: ["PSU"] },
  { words: ["power bank", "powerbank", "باور بانك", "بنك طاقه", "شاحن متنقل", "מטען נייד", "סוללת גיבוי", "פאוור בנק"], kind: ["POWER_BANK"] },
  { words: ["screen protector", "واقي شاشه", "حمايه شاشه", "מגן מסך"], kind: ["SCREEN_PROTECTOR"] },
  { words: ["phone case", "كفر", "غطاء هاتف", "جراب", "כיסוי לטלפון", "כיסוי", "קייס", "case for"], kind: ["PHONE_CASE"] },
  { words: ["gaming pc", "gaming computer", "gaming desktop", "حاسوب العاب", "كمبيوتر العاب", "بي سي جيمنج", "מחשב גיימינג", "מחשב גיימינג נייח"], kind: ["GAMING_PC"] },
  { words: ["gaming laptop", "لابتوب العاب", "لابتوب جيمنج", "מחשב נייד לגיימינג", "לפטופ גיימינג"], kind: ["LAPTOP"] },
  { words: ["laptop", "notebook", "macbook", "ultrabook", "لابتوب", "لاب توب", "حاسوب محمول", "كمبيوتر محمول", "מחשב נייד", "לפטופ", "נוטבוק"], kind: ["LAPTOP"] },
  { words: ["desktop", "pc", "computer", "كمبيوتر مكتبي", "حاسوب مكتبي", "كمبيوتر", "حاسوب", "מחשב נייח", "מחשב"], kind: ["DESKTOP", "GAMING_PC"] },
  { words: ["smartphone", "phone", "mobile", "cellphone", "هاتف", "جوال", "موبايل", "تلفون", "טלפון", "סמארטפון", "פלאפון", "סלולרי"], kind: ["PHONE"] },
  { words: ["tablet", "ipad", "تابلت", "جهاز لوحي", "ايباد", "טאבלט", "אייפד"], kind: ["TABLET"] },
  { words: ["earbuds", "earphones", "سماعات اذن", "ايربودز", "אוזניות אלחוטיות", "אוזניות כפתור"], kind: ["HEADPHONES"] },
  { words: ["headphones", "headset", "سماعات", "سماعه راس", "אוזניות"], kind: ["HEADPHONES"] },
  { words: ["speaker", "soundbar", "سماعه", "مكبر صوت", "רמקול", "מקרן קול"], kind: ["SPEAKER"] },
  { words: ["smartwatch", "watch", "ساعه ذكيه", "ساعه", "שעון חכם", "שעון"], kind: ["WATCH"] },
  { words: ["console", "playstation", "xbox", "منصه العاب", "جهاز العاب", "קונסולה"], kind: ["CONSOLE"] },
  { words: ["controller", "gamepad", "يد تحكم", "ذراع تحكم", "שלט משחק", "בקר משחק"], kind: ["GAMING_ACCESSORY"] },
  { words: ["monitor", "شاشه كمبيوتر", "شاشه", "מסך מחשב", "מוניטור", "מסך"], kind: ["MONITOR"] },
  { words: ["tv", "television", "تلفزيون", "تلفاز", "شاشه تلفزيون", "טלוויזיה", "טלויזיה"], kind: ["TV"] },
  { words: ["keyboard", "كيبورد", "لوحه مفاتيح", "מקלדת"], kind: ["KEYBOARD"] },
  { words: ["mouse", "ماوس", "فاره", "עכבר"], kind: ["MOUSE"] },
  { words: ["charger", "adapter", "شاحن", "מטען", "ראש מטען"], kind: ["CHARGER"] },
  { words: ["cable", "كابل", "سلك", "كيبل", "כבל"], kind: ["CABLE"] },
  { words: ["router", "mesh", "wifi", "راوتر", "مقوي اشاره", "נתב", "ראוטר", "מגדיל טווח"], kind: ["NETWORK"] },
  { words: ["smart home", "smart plug", "smart bulb", "منزل ذكي", "مقبس ذكي", "لمبه ذكيه", "בית חכם", "שקע חכם", "נורה חכמה"], kind: ["SMART_HOME"] },
  { words: ["ssd", "nvme", "hard drive", "hard disk", "hdd", "external drive", "قرص صلب", "هارد", "اس اس دي", "قرص", "דיסק קשיח", "כונן", "דיסק"], kind: ["STORAGE"] },
  { words: ["cpu", "processor", "معالج", "بروسيسور", "מעבד"], kind: ["CPU"] },
  { words: ["motherboard", "mainboard", "لوحه ام", "مذربورد", "לוח אם"], kind: ["MOTHERBOARD"] },
  { words: ["ram kit", "memory kit", "رامات", "ذاكره رام", "זיכרון ram"], kind: ["RAM"] },
  { words: ["cpu cooler", "cooler", "aio", "liquid cooler", "مبرد", "تبريد مائي", "קירור", "קירור נוזלי"], kind: ["COOLER"] },
  { words: ["pc case", "computer case", "tower case", "كيس كمبيوتر", "صندوق كمبيوتر", "מארז מחשב", "מארז"], kind: ["PC_CASE"] },
];

const USE_WORDS: { words: string[]; use: UseCase }[] = [
  { words: ["gaming", "gamer", "games", "for gaming", "للالعاب", "العاب", "جيمنج", "قيمنق", "גיימינג", "למשחקים", "משחקים"], use: "gaming" },
  { words: ["programming", "coding", "developer", "development", "software development", "برمجه", "للبرمجه", "مبرمج", "תכנות", "לתכנות", "מתכנת", "פיתוח"], use: "programming" },
  { words: ["office", "work", "business", "للعمل", "مكتبي", "للمكتب", "עבודה", "לעבודה", "משרד", "למשרד"], use: "office" },
  { words: ["video editing", "editing", "design", "creative", "مونتاج", "تصميم", "עריכת וידאו", "עריכה", "עיצוב"], use: "creative" },
  { words: ["student", "students", "school", "university", "طالب", "طلاب", "للدراسه", "סטודנט", "סטודנטים", "ללימודים"], use: "student" },
];

/** Qualities: each phrase becomes a sort or a threshold that depends on the kind being searched. */
const QUALITY_WORDS: { words: string[]; quality: "battery" | "camera" | "fast_charge" | "light" | "big_screen" | "compact" | "anc" | "wireless" | "5g" | "esim" | "cheap" | "best" | "new" | "refurb" | "compat" }[] = [
  { words: ["good battery", "long battery", "battery life", "big battery", "بطاريه قويه", "بطاريه كبيره", "بطاريه تدوم", "سوללה טובה", "סוללה טובה", "סוללה חזקה", "סוללה גדולה"], quality: "battery" },
  { words: ["good camera", "best camera", "camera", "كاميرا ممتازه", "كاميرا قويه", "كاميرا جيده", "מצלמה טובה", "מצלמה"], quality: "camera" },
  { words: ["fast charging", "quick charge", "شحن سريع", "טעינה מהירה"], quality: "fast_charge" },
  { words: ["lightweight", "light", "portable", "خفيف", "خفيفه", "اقل وزن", "קל", "קליל", "קל משקל"], quality: "light" },
  { words: ["big screen", "large screen", "شاشه كبيره", "מסך גדול"], quality: "big_screen" },
  { words: ["compact", "small", "صغير", "קומפקטי", "קטן"], quality: "compact" },
  { words: ["noise cancelling", "noise canceling", "anc", "عزل ضوضاء", "عزل الضوضاء", "الغاء الضوضاء", "סינון רעשים", "ביטול רעשים"], quality: "anc" },
  { words: ["wireless", "bluetooth", "لاسلكي", "لاسلكيه", "بلوتوث", "אלחוטי", "אלחוטית", "בלוטות'"], quality: "wireless" },
  { words: ["5g"], quality: "5g" },
  { words: ["esim", "e-sim"], quality: "esim" },
  { words: ["cheap", "budget", "affordable", "cheapest", "رخيص", "ارخص", "اقتصادي", "זול", "הכי זול", "משתלם"], quality: "cheap" },
  { words: ["best", "top rated", "الافضل", "افضل", "הכי טוב", "הטוב ביותר", "מומלץ"], quality: "best" },
  { words: ["newest", "latest", "new", "احدث", "جديد", "הכי חדש", "חדש"], quality: "new" },
  { words: ["refurbished", "renewed", "used", "مجدد", "مستعمل", "מחודש", "משומש", "יד שנייה"], quality: "refurb" },
  { words: ["compatible with my computer", "compatible with my pc", "compatible with my build", "for my build", "for my computer", "متوافق مع جهازي", "متوافق مع كمبيوتري", "يناسب جهازي", "תואם למחשב שלי", "מתאים למחשב שלי"], quality: "compat" },
];

const CURRENCY = "(?:nis|ils|shekels?|₪|شيكل|شيقل|شواكل|ש\"ח|שח|שקל|שקלים)";
const NUM = "(\\d+(?:[.,]\\d{3})*(?:\\.\\d+)?)\\s*(k|الف|אלף)?";

function toNumber(raw: string, thousands?: string): number {
  const n = Number(raw.replace(/,(?=\d{3}\b)/g, "").replace(/\.(?=\d{3}\b)/g, ""));
  return thousands ? n * 1000 : n;
}

interface Hit {
  start: number;
  end: number;
}

function findPhrase(text: string, phrase: string): Hit | null {
  // Match whole words, also with an Arabic or Hebrew prefix glued to the first word.
  const words = phrase.split(" ");
  const tokens = text.split(" ");
  for (let i = 0; i + words.length <= tokens.length; i++) {
    let ok = true;
    for (let j = 0; j < words.length; j++) {
      const forms = wordForms(tokens[i + j]!);
      if (!forms.includes(words[j]!)) {
        ok = false;
        break;
      }
    }
    if (ok) {
      const start = tokens.slice(0, i).join(" ").length + (i > 0 ? 1 : 0);
      const end = start + tokens.slice(i, i + words.length).join(" ").length;
      return { start, end };
    }
  }
  return null;
}

function blank(text: string, hit: Hit): string {
  return text.slice(0, hit.start) + " ".repeat(hit.end - hit.start) + text.slice(hit.end);
}

export function parseQuery(input: string): ParsedQuery {
  let text = normalizeText(input);
  const out: ParsedQuery = { text: "", kinds: [], specs: [], understood: [] };
  const addSpec = (key: string, op: SpecFilter["op"], value: SpecFilter["value"], label: string) => {
    if (!out.specs.some((s) => s.key === key && s.op === op)) {
      out.specs.push({ key, op, value });
      out.understood.push({ kind: "spec", label });
    }
  };

  // ── Prices: "under 4000 nis", "between 2000 and 3000", "עד 4,000 ש"ח", "أقل من 4000 شيكل" ──
  const between = new RegExp(`(?:between|from|بين|من|בין|מ-?)\\s*${NUM}\\s*${CURRENCY}?\\s*(?:and|to|-|و|الى|إلى|ל-?|עד)\\s*${NUM}\\s*${CURRENCY}?`, "u");
  const max = new RegExp(`(?:under|below|less than|up to|max|maximum|cheaper than|<|تحت|اقل من|لا يزيد عن|حتى|بحدود|عن|עד|מתחת ל-?|פחות מ-?|לא יותר מ-?)\\s*${NUM}\\s*${CURRENCY}?`, "u");
  const min = new RegExp(`(?:over|above|more than|at least|from|>|فوق|اكثر من|ابتداء من|מעל|יותר מ-?|לפחות|החל מ-?)\\s*${NUM}\\s*${CURRENCY}`, "u");
  const bare = new RegExp(`${NUM}\\s*${CURRENCY}`, "u");
  let m = between.exec(text);
  if (m) {
    out.priceMinMinor = Math.round(toNumber(m[1]!, m[2]) * 100);
    out.priceMaxMinor = Math.round(toNumber(m[3]!, m[4]) * 100);
    text = text.replace(m[0], " ");
  } else {
    m = max.exec(text);
    if (m && (m[0].match(new RegExp(CURRENCY, "u")) || toNumber(m[1]!, m[2]) >= 50)) {
      out.priceMaxMinor = Math.round(toNumber(m[1]!, m[2]) * 100);
      text = text.replace(m[0], " ");
    }
    m = min.exec(text);
    if (m) {
      out.priceMinMinor = Math.round(toNumber(m[1]!, m[2]) * 100);
      text = text.replace(m[0], " ");
    }
    if (out.priceMaxMinor === undefined && out.priceMinMinor === undefined) {
      m = bare.exec(text);
      if (m) {
        out.priceMaxMinor = Math.round(toNumber(m[1]!, m[2]) * 100);
        text = text.replace(m[0], " ");
      }
    }
  }
  if (out.priceMinMinor !== undefined || out.priceMaxMinor !== undefined) {
    const f = (n?: number) => (n === undefined ? "" : `₪${(n / 100).toLocaleString("en-US")}`);
    out.understood.push({
      kind: "price",
      label: out.priceMinMinor !== undefined && out.priceMaxMinor !== undefined ? `${f(out.priceMinMinor)}–${f(out.priceMaxMinor)}` : out.priceMaxMinor !== undefined ? `≤ ${f(out.priceMaxMinor)}` : `≥ ${f(out.priceMinMinor)}`,
    });
  }

  // ── Sizes: "16gb ram", "256gb", "1tb", "256 جيجا", "512 ג'יגה" ──
  const size = /(\d+(?:\.\d+)?)\s*(tb|gb|تيرا|تيرابايت|جيجا|جيجابايت|جيغا|ג'יגה|גיגה|טרה)(?![\p{L}])\s*(ram|memory|رام|ذاكره|זיכרון|ראם)?/gu;
  const ramFirst = /(ram|memory|رام|ذاكره|זיכרון|ראם)\s*(\d+)\s*(gb|جيجا|جيجابايت|ג'יגה|גיגה)?/u;
  let sm: RegExpExecArray | null;
  const sizeHits: { gb: number; ram: boolean; text: string }[] = [];
  while ((sm = size.exec(text))) {
    const unit = sm[2]!;
    const gb = Number(sm[1]) * (/tb|تيرا|טרה/.test(unit) ? 1000 : 1);
    sizeHits.push({ gb, ram: Boolean(sm[3]), text: sm[0] });
  }
  for (const h of sizeHits) {
    text = text.replace(h.text, " ");
    // Without the word "RAM", 4-32 GB on a computer is memory; anything else is storage.
    if (h.ram) addSpec("memory.ram_gb", "gte", h.gb, `${h.gb} GB RAM`);
    else addSpec("storage.capacity_gb", "gte", h.gb, h.gb >= 1000 ? `${h.gb / 1000} TB` : `${h.gb} GB`);
  }
  const rm = ramFirst.exec(text);
  if (rm) {
    addSpec("memory.ram_gb", "gte", Number(rm[2]), `${rm[2]} GB RAM`);
    text = text.replace(rm[0], " ");
  }
  const hz = /(\d{2,3})\s*(hz|هرتز|הרץ)(?![\p{L}])/u.exec(text);
  if (hz) {
    addSpec("display.refresh_hz", "gte", Number(hz[1]), `${hz[1]} Hz`);
    text = text.replace(hz[0], " ");
  }
  const inch = /(\d{1,2}(?:\.\d)?)\s*(inch|inches|in|"|انش|بوصه|אינץ'|אינץ)(?=\s|$)/u.exec(text);
  if (inch) {
    const v = Number(inch[1]);
    out.specs.push({ key: "display.size_in", op: "gte", value: v - 0.3 }, { key: "display.size_in", op: "lte", value: v + 0.4 });
    out.understood.push({ kind: "spec", label: `${v}″` });
    text = text.replace(inch[0], " ");
  }
  const watts = /(\d{2,4})\s*(w|watt|watts|واط|וואט)(?![\p{L}])/u.exec(text);
  if (watts) {
    out.specs.push({ key: "__watts", op: "gte", value: Number(watts[1]) });
    out.understood.push({ kind: "spec", label: `${watts[1]} W` });
    text = text.replace(watts[0], " ");
  }
  const mah = /(\d{4,5})\s*(mah|ملي امبير|מיליאמפר)/u.exec(text);
  if (mah) {
    out.specs.push({ key: "__mah", op: "gte", value: Number(mah[1]) });
    out.understood.push({ kind: "spec", label: `${mah[1]} mAh` });
    text = text.replace(mah[0], " ");
  }
  for (const t of ["ddr5", "ddr4"]) {
    const hit = findPhrase(text, t);
    if (hit) {
      out.specs.push({ key: "__memtype", op: "eq", value: t.toUpperCase() });
      out.understood.push({ kind: "spec", label: t.toUpperCase() });
      text = blank(text, hit);
    }
  }
  for (const sock of ["am5", "am4", "lga1700", "lga1851"]) {
    const hit = findPhrase(text, sock);
    if (hit) {
      out.specs.push({ key: "__socket", op: "eq", value: sock.toUpperCase() });
      out.understood.push({ kind: "spec", label: sock.toUpperCase() });
      text = blank(text, hit);
    }
  }

  // ── Qualities and conditions ──
  const qualities = new Set<string>();
  for (const q of QUALITY_WORDS) {
    for (const w of [...q.words].sort((a, b) => b.length - a.length)) {
      const hit = findPhrase(text, normalizeText(w));
      if (hit) {
        qualities.add(q.quality);
        text = blank(text, hit);
        break;
      }
    }
  }

  // ── Kinds and uses ──
  const kinds = new Set<CategoryKind>();
  const phrases = KIND_WORDS.flatMap((p) => p.words.map((w) => ({ w: normalizeText(w), kind: p.kind }))).sort((a, b) => b.w.split(" ").length - a.w.split(" ").length || b.w.length - a.w.length);
  for (const p of phrases) {
    const hit = findPhrase(text, p.w);
    if (hit) {
      // "gaming laptop" already chose a laptop: a later bare "pc" must not add desktops.
      if (!(kinds.size && p.kind.every((k) => k === "DESKTOP" || k === "GAMING_PC") && kinds.has("LAPTOP"))) for (const k of p.kind) kinds.add(k);
      text = blank(text, hit);
      if (/gaming|العاب|جيمنج|גיימינג/.test(p.w)) out.useCase = "gaming";
    }
  }
  for (const u of USE_WORDS) {
    for (const w of [...u.words].sort((a, b) => b.length - a.length)) {
      const hit = findPhrase(text, normalizeText(w));
      if (hit) {
        out.useCase ??= u.use;
        text = blank(text, hit);
        break;
      }
    }
  }
  // "Gaming" alone with a computer-ish request means gaming PCs too.
  if (kinds.has("DESKTOP") && out.useCase === "gaming") kinds.delete("DESKTOP");
  out.kinds = [...kinds];
  if (out.kinds.length) out.understood.unshift({ kind: "category", label: out.kinds.join(" · ") });
  if (out.useCase) out.understood.push({ kind: "use", label: out.useCase });

  // ── Translate qualities into thresholds for the kinds asked about ──
  const only = (k: CategoryKind) => out.kinds.length === 0 || out.kinds.includes(k);
  const isLaptop = out.kinds.includes("LAPTOP");
  if (qualities.has("battery")) {
    if (isLaptop) addSpec("battery.wh", "gte", 60, "battery ≥ 60 Wh");
    else if (only("PHONE") && !out.kinds.some((k) => k === "HEADPHONES" || k === "WATCH")) addSpec("battery.mah", "gte", 4500, "battery ≥ 4500 mAh");
    else if (out.kinds.includes("HEADPHONES")) addSpec("audio.battery_h", "gte", 30, "≥ 30 h");
    out.sort ??= isLaptop ? "spec_desc:battery.wh" : "spec_desc:battery.mah";
  }
  if (qualities.has("camera")) out.sort ??= "spec_desc:camera.main_mp";
  if (qualities.has("fast_charge")) addSpec("charging.wired_w", "gte", 45, "≥ 45 W charging");
  if (qualities.has("light")) {
    if (isLaptop) addSpec("build.weight_g", "lte", 1400, "≤ 1.4 kg");
    else out.sort ??= "spec_asc:build.weight_g";
  }
  if (qualities.has("big_screen")) addSpec("display.size_in", "gte", isLaptop ? 15.5 : out.kinds.includes("MONITOR") ? 31 : 6.6, "big screen");
  if (qualities.has("compact")) addSpec("display.size_in", "lte", isLaptop ? 14.2 : 6.3, "compact");
  if (qualities.has("anc")) addSpec("audio.anc", "eq", true, "ANC");
  if (qualities.has("wireless")) {
    if (out.kinds.some((k) => k === "KEYBOARD" || k === "MOUSE" || k === "GAMING_ACCESSORY")) addSpec("conn.wireless", "eq", true, "wireless");
  }
  if (qualities.has("5g")) addSpec("conn.5g", "eq", true, "5G");
  if (qualities.has("esim")) addSpec("conn.esim", "eq", true, "eSIM");
  if (qualities.has("cheap")) {
    out.sort = "price_asc";
    out.understood.push({ kind: "sort", label: "price ↑" });
  }
  if (qualities.has("best")) {
    out.sort ??= "rating";
    out.understood.push({ kind: "sort", label: "rating" });
  }
  if (qualities.has("new")) out.sort ??= "newest";
  if (qualities.has("refurb")) {
    out.refurbished = true;
    out.understood.push({ kind: "condition", label: "refurbished" });
  }
  if (qualities.has("compat")) {
    out.compatibleWithBuild = true;
    out.understood.push({ kind: "compat", label: "compatible" });
  }

  // ── Uses become thresholds ──
  if (out.useCase === "gaming") {
    if (isLaptop || out.kinds.includes("GAMING_PC") || out.kinds.includes("DESKTOP")) addSpec("gpu.vram_gb", "gte", 6, "dedicated GPU");
    if (out.kinds.includes("MONITOR")) addSpec("display.refresh_hz", "gte", 144, "≥ 144 Hz");
    if (out.kinds.length === 0) out.kinds = ["GAMING_PC", "LAPTOP", "CONSOLE", "GAMING_ACCESSORY", "GPU", "MONITOR"];
  }
  if (out.useCase === "programming") {
    addSpec("memory.ram_gb", "gte", 16, "≥ 16 GB RAM");
    if (out.kinds.length === 0) out.kinds = ["LAPTOP", "DESKTOP"];
  }
  if (out.useCase === "creative") {
    addSpec("memory.ram_gb", "gte", 16, "≥ 16 GB RAM");
    if (out.kinds.length === 0) out.kinds = ["LAPTOP", "DESKTOP", "MONITOR"];
  }
  if ((out.useCase === "office" || out.useCase === "student") && out.kinds.length === 0) out.kinds = ["LAPTOP"];

  // Filler words that carry no meaning for search.
  const STOP = new Set([
    "a", "an", "the", "with", "and", "for", "of", "in", "my", "i", "want", "need", "looking", "show", "me", "some", "that", "has", "is", "storage", "good",
    "مع", "في", "من", "على", "اريد", "بدي", "ابحث", "عن", "ذو", "ذات", "فيه", "و", "او", "تخزين", "جيد",
    "עם", "של", "את", "אני", "רוצה", "מחפש", "מחפשת", "צריך", "ל", "ו", "או", "שיש", "לו", "אחסון", "טוב",
  ]);
  out.text = text
    .split(" ")
    .filter((w) => w && !STOP.has(w) && !/^[\-+/×x]$/.test(w))
    .join(" ");
  return out;
}

/** Resolves the placeholder filters (__watts and friends) to real keys for the kinds searched. */
export function resolveFilterKeys(filter: SpecFilter, kinds: CategoryKind[]): SpecFilter[] {
  const has = (k: CategoryKind) => kinds.length === 0 || kinds.includes(k);
  switch (filter.key) {
    case "__watts": {
      const out: SpecFilter[] = [];
      if (has("PSU")) out.push({ ...filter, key: "psu.wattage" });
      if (has("CHARGER") || has("POWER_BANK")) out.push({ ...filter, key: "power.output_w" });
      if (has("PHONE")) out.push({ ...filter, key: "charging.wired_w" });
      return out;
    }
    case "__mah":
      return [{ ...filter, key: has("POWER_BANK") && !has("PHONE") ? "power.capacity_mah" : "battery.mah" }];
    case "__memtype":
      return [{ ...filter, key: has("RAM") && !has("MOTHERBOARD") ? "ram.type" : has("MOTHERBOARD") ? "mb.memory_type" : "ram.type" }];
    case "__socket":
      return [{ ...filter, key: has("MOTHERBOARD") && !has("CPU") ? "mb.socket" : "cpu.socket" }];
    default:
      return [filter];
  }
}

/** Words the parser understood, in the shopper's language (prices and figures stay as written). */
const UNDERSTOOD_WORDS: Record<string, { ar: string; he: string }> = {
  gaming: { ar: "ألعاب", he: "גיימינג" },
  programming: { ar: "برمجة", he: "תכנות" },
  creative: { ar: "تصميم ومونتاج", he: "עיצוב ועריכה" },
  office: { ar: "عمل مكتبي", he: "עבודה משרדית" },
  student: { ar: "دراسة", he: "לימודים" },
  "dedicated GPU": { ar: "كرت شاشة منفصل", he: "כרטיס מסך נפרד" },
  "big screen": { ar: "شاشة كبيرة", he: "מסך גדול" },
  compact: { ar: "صغير الحجم", he: "קומפקטי" },
  wireless: { ar: "لاسلكي", he: "אלחוטי" },
  "fast charge": { ar: "شحن سريع", he: "טעינה מהירה" },
  "price ↑": { ar: "الأرخص أولاً", he: "מהזול ליקר" },
  rating: { ar: "الأعلى تقييماً", he: "דירוג גבוה" },
  refurbished: { ar: "مُجدَّد", he: "מחודש" },
  compatible: { ar: "متوافق مع تجميعتي", he: "תואם לבנייה שלי" },
};

export function localizeUnderstood(entries: ParsedQuery["understood"], locale: Locale, kindName: (kind: string) => string): ParsedQuery["understood"] {
  return entries.map((u) => {
    if (u.kind === "category") return { ...u, label: u.label.split(" · ").map(kindName).join(locale === "en" ? ", " : "، ").replace(/، /g, locale === "he" ? ", " : "، ") };
    if (locale === "en") return { ...u, label: u.label.replace(/_/g, " ") };
    const word = UNDERSTOOD_WORDS[u.label.replace(/_/g, " ")];
    return word ? { ...u, label: word[locale] } : u;
  });
}
