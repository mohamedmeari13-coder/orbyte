import { mkdirSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import type { Request, Response } from "express";
import {
  DEFAULT_THEMES,
  internalBarcode,
  MODEL_OF,
  PERMISSION_GROUPS,
  PERMISSION_LABELS,
  SETTING_KEYS,
  settingDefaults,
  SPECS,
  SYSTEM_ROLES,
  type CategoryKind,
  type LocalizedText,
  type Permission,
} from "@orbyte/shared";
import { loadEnv } from "../config/env";
import type { StaffUser } from "../lib/context";
import { hashPassword, randomToken } from "../lib/crypto";
import { nextValue } from "../lib/numbering";
import { repoRoot } from "../lib/root";
import { refreshSearchDoc } from "../lib/search-index";
import { specColumns } from "../modules/catalog/listing";
import { placeOrder } from "../modules/checkout/place";
import { attachUnits, unitsForLine } from "../modules/orders/service";
import { quote } from "../modules/checkout/quote";
import { addStock, StockEffects } from "../modules/inventory/service";
import { settle } from "../modules/payments/service";
import { createSale, shiftReport } from "../modules/pos/service";
import { decideQuote, intake, moveRepair, sendQuote } from "../modules/repairs/service";
import { createServices } from "../services";
import { BRANDS, CATEGORIES, describe, PRODUCTS, REVIEW_TEXTS, t, type SeedProduct } from "./seed-catalog";
import { PAGES } from "./seed-pages";

/**
 * Prepares a store: permissions, roles, specification fields, settings, categories, an owner
 * account, pages and the home page; and unless --no-demo, a demonstration store (fictional
 * brands, three branches, stock, customers, a month of orders, till sales and repairs), all marked
 * as demo. Safe to run again: it only adds what is missing and never overwrites the owner's changes.
 *
 *   --no-demo      structure only (use this for the real store)
 *   --if-new       do nothing when the database was already prepared (used by npm run dev)
 *   --no-pictures  accepted for compatibility; the demo has no photos (the storefront draws products)
 */
const ROOT = repoRoot(import.meta.url);
try {
  process.loadEnvFile(resolve(ROOT, ".env.local"));
} catch {
  // defaults apply
}

const args = new Set(process.argv.slice(2));
const withDemo = !args.has("--no-demo");
const env = loadEnv();
const svc = await createServices(env);
const db = svc.db;
const log = (msg: string) => console.log(`  ${msg}`);
const DAY = 86_400_000;
const NOW = new Date();
const daysAgo = (n: number, hour = 12, minute = 0) => {
  const d = new Date(NOW.getTime() - n * DAY);
  d.setUTCHours(hour - 2, minute, 0, 0); // store hours (Israel is UTC+2/+3)
  return d;
};

// A seeded random generator, so every run of the demo looks the same.
let seed = 20261223;
const rand = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;

if (args.has("--if-new") && (await db.role.count()) > 0) {
  console.log("  store already prepared");
  await svc.close();
  process.exit(0);
}

// ── Structure (always) ──

/** A colour lightened towards white (the category "glow", for text on dark grounds). */
function tint(hex: string, f = 0.45): string {
  const n = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `#${n.map((c) => Math.round(c + (255 - c) * f).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

async function permissions() {
  for (const [group, keys] of Object.entries(PERMISSION_GROUPS)) {
    for (const key of keys as readonly Permission[]) {
      await db.permission.upsert({ where: { key }, create: { key, group, label: PERMISSION_LABELS[key] }, update: { group, label: PERMISSION_LABELS[key] } });
    }
  }
  for (const role of SYSTEM_ROLES) {
    const existing = await db.role.findUnique({ where: { key: role.key } });
    const row = existing ?? (await db.role.create({ data: { key: role.key, name: role.name, isSystem: true } }));
    // New roles get their starting permissions; the owner always keeps every permission, including new ones.
    if (!existing || role.key === "owner") {
      await db.rolePermission.createMany({ data: role.permissions.map((p) => ({ roleId: row.id, permissionKey: p })), skipDuplicates: true });
    }
  }
  log(`roles: ${SYSTEM_ROLES.map((r) => r.key).join(", ")}`);
}

async function specDefinitions() {
  let position = 0;
  for (const d of SPECS) {
    const data = { group: d.group, type: d.type, unit: d.unit ?? null, label: d.label, help: d.help ?? undefined, better: d.better ?? null, filter: d.filter ?? null, position: position++ };
    await db.specDefinition.upsert({ where: { key: d.key }, create: { key: d.key, ...data }, update: data });
  }
  log(`specification fields: ${SPECS.length}`);
}

async function settings() {
  for (const key of SETTING_KEYS) {
    if (await db.setting.findUnique({ where: { key } })) continue;
    const value = settingDefaults(key) as Record<string, unknown>;
    if (key === "store") value.demoBanner = withDemo;
    await db.setting.create({ data: { key, value: value as never } });
  }
  log("settings: defaults where missing");
}

const categoryIds = new Map<string, string>();
async function categories() {
  let position = 0;
  for (const c of CATEGORIES) {
    const row = await db.category.upsert({
      where: { slug: c.slug },
      create: {
        slug: c.slug,
        kind: c.kind,
        parentId: c.parent ? categoryIds.get(c.parent)! : null,
        name: c.name,
        tagline: c.tagline,
        theme: (c.accent ? { ...DEFAULT_THEMES[c.kind], accent: c.accent, glow: tint(c.accent) } : DEFAULT_THEMES[c.kind]) as never,
        position: position,
        isActive: !c.hidden,
        isFeatured: Boolean(c.featured),
      },
      update: {},
    });
    position++;
    categoryIds.set(c.slug, row.id);
  }
  log(`categories: ${CATEGORIES.length}`);
}

async function owner() {
  const staff = await db.user.count({ where: { kind: "STAFF" } });
  if (staff > 0) return log("owner: staff accounts already exist, none added");
  const email = (process.env.SEED_OWNER_EMAIL || "owner@orbyte.test").toLowerCase();
  const given = process.env.SEED_OWNER_PASSWORD;
  const password = given || `${randomToken(9)}-${randomToken(6)}`;
  const role = await db.role.findUniqueOrThrow({ where: { key: "owner" } });
  await db.user.create({
    data: {
      kind: "STAFF",
      email,
      name: "Store owner",
      passwordHash: await hashPassword(password),
      employee: { create: { employeeCode: "E001", jobTitle: "Owner", role: { connect: { id: role.id } } } },
    },
  });
  if (!given) {
    // The password goes to a git-ignored file, never to the screen.
    const file = resolve(ROOT, ".data/owner-login.txt");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `Admin sign-in for this local store\nemail: ${email}\npassword: ${password}\n\nChange it after signing in (Admin > My account).\n`, { mode: 0o600 });
    log(`owner: ${email} (password saved in .data/owner-login.txt)`);
  } else {
    log(`owner: ${email}`);
  }
}

const brandIds = new Map<string, string>();
async function brands(only?: string[]) {
  let position = 0;
  for (const b of BRANDS) {
    position++;
    if (only && !only.includes(b.slug)) continue;
    const row = await db.brand.upsert({
      where: { slug: b.slug },
      create: { slug: b.slug, name: b.name, description: b.description, isFeatured: Boolean(b.featured), position, isDemo: b.slug !== "orbyte" },
      update: {},
    });
    brandIds.set(b.slug, row.id);
  }
}

async function zones() {
  if (await db.deliveryZone.count()) return;
  // City names in the three languages customers type them in. Prices are a starting point: set your own in Admin > Delivery.
  const north = ["Nazareth", "الناصرة", "נצרת", "Nof HaGalil", "נוף הגליל", "نوف هجليل", "Haifa", "حيفا", "חיפה", "Akko", "عكا", "עכו", "Karmiel", "كرميئيل", "כרמיאל", "Afula", "العفولة", "עפולה", "Shefa-Amr", "شفاعمرو", "שפרעם", "Sakhnin", "سخنين", "סח'נין", "Tamra", "طمرة", "טמרה", "Umm al-Fahm", "أم الفحم", "אום אל-פחם"];
  const centre = ["Tel Aviv-Yafo", "Tel Aviv", "تل أبيب", "يافا", "תל אביב", "תל אביב-יפו", "Ramat Gan", "رمات غان", "רמת גן", "Petah Tikva", "بيتح تكفا", "פתח תקווה", "Holon", "حولون", "חולון", "Rishon LeZion", "ريشون لتسيون", "ראשון לציון", "Herzliya", "هرتسليا", "הרצליה", "Jerusalem", "القدس", "ירושלים"];
  await db.deliveryZone.createMany({
    data: [
      { name: t("North", "الشمال", "צפון"), cities: north, priceMinor: 2900, freeOverMinor: 49900, etaDaysMin: 1, etaDaysMax: 3, position: 1 },
      { name: t("Centre and Jerusalem", "المركز والقدس", "מרכז וירושלים"), cities: centre, priceMinor: 2900, freeOverMinor: 49900, etaDaysMin: 1, etaDaysMax: 2, position: 2 },
      { name: t("Rest of the country", "باقي البلاد", "שאר הארץ"), cities: [], isFallback: true, priceMinor: 3900, freeOverMinor: 79900, etaDaysMin: 2, etaDaysMax: 5, position: 3 },
    ],
  });
  log("delivery zones: north, centre, rest of the country");
}

async function pages() {
  for (const p of PAGES) {
    await db.page.upsert({ where: { slug: p.slug }, create: { slug: p.slug, title: p.title, body: p.body }, update: {} });
  }
  if (!(await db.navItem.count())) {
    const item = (menu: string, position: number, label: LocalizedText, href: string, parentId: string | null = null) => db.navItem.create({ data: { menu, position, label, href, parentId } });
    const shop = await item("main", 1, t("Shop", "تسوّق", "חנות"), "/c/phones");
    const sub: [string, LocalizedText][] = [
      ["phones", t("Phones", "هواتف", "טלפונים")],
      ["laptops", t("Laptops", "لابتوبات", "מחשבים ניידים")],
      ["gaming-pcs", t("Gaming PCs", "حواسيب ألعاب", "מחשבי גיימינג")],
      ["components", t("PC components", "قطع الحاسوب", "רכיבי מחשב")],
      ["audio", t("Audio", "صوتيات", "אודיו")],
      ["displays", t("Monitors & TVs", "شاشات وتلفزيونات", "מסכים וטלוויזיות")],
      ["gaming", t("Gaming", "ألعاب", "גיימינג")],
      ["accessories", t("Accessories", "إكسسوارات", "אביזרים")],
      ["networking", t("Networking", "شبكات", "רשתות")],
      ["smart-home", t("Smart home", "المنزل الذكي", "בית חכם")],
    ];
    for (const [i, [slug, label]] of sub.entries()) await item("main", i, label, `/c/${slug}`, shop.id);
    await item("main", 2, t("PC builder", "تجميع حاسوب", "בניית מחשב"), "/builder");
    await item("main", 3, t("Compare", "مقارنة", "השוואה"), "/compare");
    await item("main", 4, t("Refurbished", "مُجدَّد", "מחודש"), "/c/refurbished");
    await item("main", 5, t("Repairs", "تصليح", "מעבדה"), "/repairs");
    await item("main", 6, t("Stores", "الفروع", "סניפים"), "/stores");
    await item("footer", 1, t("Track an order", "تتبّع الطلب", "מעקב הזמנה"), "/track");
    await item("footer", 2, t("Repair status", "حالة التصليح", "סטטוס תיקון"), "/repairs");
    await item("footer", 3, t("Delivery and pickup", "التوصيل والاستلام", "משלוחים ואיסוף"), "/p/shipping");
    await item("footer", 4, t("Warranty", "الكفالة", "אחריות"), "/p/warranty");
    await item("footer", 5, t("About us", "من نحن", "אודות"), "/p/about");
    await item("footer", 6, t("Contact us", "اتصل بنا", "צור קשר"), "/contact");
    await item("legal", 1, t("Terms of sale", "شروط البيع", "תקנון"), "/p/terms");
    await item("legal", 2, t("Returns", "الإرجاع", "החזרות"), "/p/returns");
    await item("legal", 3, t("Privacy", "الخصوصية", "פרטיות"), "/p/privacy");
    await item("legal", 4, t("Accessibility", "إمكانية الوصول", "נגישות"), "/p/accessibility");
  }
  log(`pages: ${PAGES.map((p) => p.slug).join(", ")}; menus`);
}

/** The 16 home sections. Sections that name demo products simply hide when those products are not there. */
async function home() {
  if (await db.homeSection.count()) return;
  const sections: { type: string; settings: Record<string, unknown> }[] = [
    { type: "hero", settings: { eyebrow: t("New this month", "جديد هذا الشهر", "חדש החודש"), title: t("Technology, tested and explained.", "تقنية مُجرَّبة ومشروحة.", "טכנולוגיה, בדוקה ומוסברת."), subtitle: t("Phones, computers and everything around them, with honest comparisons, a repair lab and stock you can see in every branch.", "هواتف وحواسيب وكل ما حولها، بمقارنات صادقة ومختبر تصليح ومخزون تراه في كل فرع.", "טלפונים, מחשבים וכל מה שמסביב, עם השוואות כנות, מעבדת תיקונים ומלאי שרואים בכל סניף."), ctaLabel: t("Explore the Nova X Pro", "اكتشف Nova X Pro", "לגלות את Nova X Pro"), ctaHref: "/product/aurion-nova-x-pro", secondaryLabel: t("Build a PC", "جمّع حاسوبك", "לבנות מחשב"), secondaryHref: "/builder", slug: "aurion-nova-x-pro" } },
    { type: "categories", settings: { title: t("Shop by category", "تسوّق حسب الفئة", "קנייה לפי קטגוריה"), layout: "bento" } },
    { type: "flash_sale", settings: { title: t("Flash deals", "عروض خاطفة", "מבצעי בזק"), subtitle: t("Limited quantities at these prices.", "كميات محدودة بهذه الأسعار.", "כמויות מוגבלות במחירים האלה.") } },
    { type: "products", settings: { title: t("Just arrived", "وصل حديثاً", "הגיע עכשיו"), source: "newest", limit: 8, layout: "rail" } },
    { type: "spotlight", settings: { eyebrow: t("Gaming", "ألعاب", "גיימינג"), title: t("Built and stress-tested in our lab", "مُجمَّع ومُختبر في مختبرنا", "מורכב ונבדק במעבדה שלנו"), body: t("Every gaming PC runs a 12-hour stress test before it leaves. You get the temperatures and the results with the computer.", "كل حاسوب ألعاب يخضع لاختبار ضغط لمدة 12 ساعة قبل خروجه. تحصل على درجات الحرارة والنتائج مع الحاسوب.", "כל מחשב גיימינג עובר מבחן עומס של 12 שעות לפני שהוא יוצא. הטמפרטורות והתוצאות מגיעות עם המחשב."), slug: "vantor-forge-g7" } },
    { type: "builder", settings: { eyebrow: t("PC builder", "أداة التجميع", "בונה המחשבים"), title: t("Pick the parts. We check that they fit.", "اختر القطع. نحن نتحقّق من توافقها.", "בחרו רכיבים. אנחנו בודקים שהם מתאימים."), body: t("Socket, memory, size, cooling and power are checked as you choose, with the reason for every warning.", "المقبس والذاكرة والحجم والتبريد والطاقة تُفحص أثناء الاختيار، مع سبب كل تحذير.", "סוקט, זיכרון, גודל, קירור והספק נבדקים תוך כדי בחירה, עם הסבר לכל אזהרה."), ctaLabel: t("Start a build", "ابدأ التجميع", "להתחיל לבנות"), ctaHref: "/builder" } },
    { type: "products", settings: { title: t("Best sellers", "الأكثر مبيعاً", "הנמכרים ביותר"), source: "bestselling", limit: 8, layout: "grid" } },
    { type: "compare", settings: { title: t("Which phone is right for you?", "أي هاتف يناسبك؟", "איזה טלפון מתאים לכם?"), subtitle: t("Only the differences, side by side.", "الفروق فقط، جنباً إلى جنب.", "רק ההבדלים, זה לצד זה."), slugs: ["aurion-nova-x-pro", "aurion-nova-x", "veyra-flow-7-max"], ctaLabel: t("Open the full comparison", "افتح المقارنة الكاملة", "לפתוח את ההשוואה המלאה"), ctaHref: "/compare" } },
    { type: "products", settings: { title: t("Laptops for every day", "لابتوبات لكل يوم", "מחשבים ניידים לכל יום"), source: "category", category: "laptops", limit: 8, layout: "showcase" } },
    { type: "refurbished", settings: { title: t("Refurbished, honestly graded", "مُجدَّد بتصنيف صادق", "מחודש, מדורג בכנות"), subtitle: t("Tested in our lab, with warranty.", "مفحوص في مختبرنا، مع كفالة.", "נבדק במעבדה, עם אחריות."), limit: 6 } },
    { type: "repair", settings: { eyebrow: t("Repair lab", "مختبر التصليح", "מעבדת תיקונים"), title: t("Follow your repair like a delivery.", "تابع تصليح جهازك كما تتابع شحنة.", "עוקבים אחרי התיקון כמו אחרי משלוח."), body: t("A quote you approve before work starts, and every step on your phone.", "عرض سعر توافق عليه قبل بدء العمل، وكل خطوة على هاتفك.", "הצעת מחיר שאתם מאשרים לפני תחילת העבודה, וכל שלב בטלפון."), ctaLabel: t("Check a repair", "تحقّق من تصليح", "לבדוק תיקון"), ctaHref: "/repairs" } },
    { type: "assistant", settings: { title: t("Ask the store", "اسأل المتجر", "לשאול את החנות"), subtitle: t("Answers come only from our catalogue and policies.", "الإجابات من كتالوجنا وسياساتنا فقط.", "התשובות מגיעות רק מהקטלוג והמדיניות שלנו."), prompts: [t("A gaming laptop under ₪5,000", "لابتوب ألعاب بأقل من 5,000 ₪", "מחשב גיימינג נייד עד 5,000 ₪"), t("Phones with the longest battery", "هواتف بأطول عمر بطارية", "טלפונים עם הסוללה הארוכה ביותר"), t("Noise-cancelling headphones", "سماعات بعزل الضوضاء", "אוזניות עם סינון רעשים"), t("Where is my repair?", "أين وصل تصليحي؟", "איפה התיקון שלי?")] } },
    { type: "brands", settings: { title: t("Brands", "العلامات التجارية", "מותגים") } },
    { type: "reviews", settings: { title: t("What customers say", "ماذا يقول الزبائن", "מה הלקוחות אומרים") } },
    { type: "branches", settings: { title: t("Visit a branch", "زر أحد فروعنا", "בקרו בסניף"), subtitle: t("See today's stock in every branch before you come.", "شاهد مخزون اليوم في كل فرع قبل أن تأتي.", "רואים את המלאי של היום בכל סניף לפני שמגיעים.") } },
    { type: "newsletter", settings: { title: t("Deals and launches, only if you want them", "عروض وإطلاقات، فقط إن أردت", "מבצעים והשקות, רק אם תרצו"), subtitle: t("One email a week at most. Stop any time.", "رسالة أسبوعية واحدة على الأكثر. أوقفها متى شئت.", "מייל אחד בשבוע לכל היותר. אפשר להפסיק בכל רגע.") } },
  ];
  for (const [i, s] of sections.entries()) await db.homeSection.create({ data: { key: `${s.type}-${i + 1}`, type: s.type, position: i + 1, settings: s.settings as never } });
  log(`home page: ${sections.length} sections`);
}

async function banners() {
  if (await db.banner.count()) return;
  await db.banner.createMany({
    data: [
      { placement: "ANNOUNCEMENT", title: t("Free delivery over ₪499 · Pickup in 3 branches", "توصيل مجاني فوق 499 ₪ · استلام من 3 فروع", "משלוח חינם מעל 499 ₪ · איסוף מ־3 סניפים"), href: "/p/shipping", position: 1 },
      { placement: "HERO", title: t("Titanium. 5× zoom. A day and a half.", "تيتانيوم. تقريب 5×. يوم ونصف.", "טיטניום. זום פי 5. יום וחצי."), subtitle: t("Aurion Nova X Pro (demo product)", "Aurion Nova X Pro (منتج تجريبي)", "Aurion Nova X Pro (מוצר הדגמה)"), ctaLabel: t("Explore", "اكتشف", "לגלות"), href: "/product/aurion-nova-x-pro", position: 1 },
      { placement: "HERO", title: t("4K. Liquid-cooled. Ready to play.", "4K. تبريد مائي. جاهز للعب.", "4K. קירור נוזלי. מוכן למשחק."), subtitle: t("Vantor Forge gaming PCs (demo products)", "حواسيب ألعاب Vantor Forge (منتجات تجريبية)", "מחשבי גיימינג Vantor Forge (מוצרי הדגמה)"), ctaLabel: t("See the range", "شاهد التشكيلة", "לראות את הסדרה"), href: "/c/gaming-pcs", position: 2 },
      { placement: "HERO", title: t("Silence, on demand.", "هدوء عند الطلب.", "שקט, לפי דרישה."), subtitle: t("Echoform Halo Max (demo product)", "Echoform Halo Max (منتج تجريبي)", "Echoform Halo Max (מוצר הדגמה)"), ctaLabel: t("Listen in store", "استمع في الفرع", "להאזין בסניף"), href: "/product/echoform-halo-max", position: 3 },
      { placement: "HOME_STRIP", title: t("Trade in your old phone at any branch", "استبدل هاتفك القديم في أي فرع", "החליפו את הטלפון הישן בכל סניף"), subtitle: t("We check it in minutes and credit it toward the new one.", "نفحصه خلال دقائق ونحتسبه من ثمن الجديد.", "נבדוק אותו בתוך דקות ונזכה אתכם על חשבון החדש."), ctaLabel: t("Find a branch", "اعثر على فرع", "למצוא סניף"), href: "/stores", position: 1 },
    ],
  });
  log("banners: announcement, 3 hero slides, trade-in strip");
}

// ── Products ──

const warehouses = new Map<string, string>();
let imeiSeq = 0;
let serialSeq = 0;
/** A valid-looking but invented IMEI: "35" + 12 digits + the Luhn check digit. */
function demoImei(): string {
  imeiSeq++;
  const body = `35${String(990000000000 + imeiSeq).slice(-12)}`;
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    let d = Number(body[body.length - 1 - i]);
    if (i % 2 === 0) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return body + String((10 - (sum % 10)) % 10);
}

/** Where opening stock goes: mostly the central warehouse, some on each shop floor. */
function spread(units: number): Map<string, number> {
  const order = ["CENTRAL", "NAZ-FLOOR", "CENTRAL", "HFA-FLOOR", "TLV-FLOOR", "CENTRAL", "NAZ-FLOOR", "HFA-FLOOR"];
  const out = new Map<string, number>();
  for (let i = 0; i < units; i++) {
    const code = order[i % order.length]!;
    out.set(code, (out.get(code) ?? 0) + 1);
  }
  return out;
}

function modelFor(p: SeedProduct, kind: CategoryKind): Record<string, unknown> | null {
  let family: string | undefined = MODEL_OF[kind];
  const form = p.specs["audio.form"];
  if (form === "In-ear") family = "earbuds";
  if (form === "Portable speaker" || form === "Soundbar" || form === "Smart speaker") family = "speaker";
  if (!family) return null;
  return { family, ...(p.finish ? { material: p.finish } : {}) };
}

async function product(p: SeedProduct): Promise<string | null> {
  const existing = await db.product.findUnique({ where: { slug: p.slug } });
  if (existing) return null;
  const category = CATEGORIES.find((c) => c.slug === p.category)!;
  const created = new Date(NOW.getTime() - (p.age ?? 30) * DAY);
  const isDemo = !p.service;
  const effects = new StockEffects();
  const id = await db.$transaction(
    async (tx) => {
      const row = await tx.product.create({
        data: {
          slug: p.slug,
          brandId: brandIds.get(p.brand)!,
          categoryId: categoryIds.get(p.category)!,
          name: { en: p.name, ar: p.name, he: p.name },
          tagline: p.tagline,
          description: p.service ? undefined : describe(category.kind, p.name),
          condition: p.condition ?? "NEW",
          status: "ACTIVE",
          visibility: p.internal ? "INTERNAL" : "PUBLIC",
          isService: Boolean(p.service),
          serialKind: p.serial ?? "NONE",
          warrantyMonths: p.service ? 0 : p.condition?.startsWith("REFURB") ? 12 : category.kind === "SOFTWARE" ? 0 : category.kind === "LAPTOP" || category.kind === "GAMING_PC" || category.kind === "DESKTOP" ? 24 : 12,
          isFeatured: Boolean(p.featured),
          model3d: (modelFor(p, category.kind) ?? undefined) as never,
          specSource: isDemo ? "Demonstration data: fictional product" : null,
          specsVerified: false,
          isDemo,
          publishedAt: created,
          createdAt: created,
        },
      });
      const specRows = Object.entries(p.specs).map(([key, value]) => ({ productId: row.id, variantId: null as string | null, key, value: value as never, ...specColumns(value) }));
      for (const [i, v] of p.variants.entries()) {
        const barcode = internalBarcode(await nextValue(tx, "barcode"));
        const variant = await tx.productVariant.create({
          data: {
            productId: row.id,
            sku: v.sku,
            barcode,
            options: v.options ?? {},
            colorHex: v.color ?? null,
            priceMinor: v.price * 100,
            compareAtMinor: v.compareAt ? v.compareAt * 100 : null,
            costMinor: v.cost * 100,
            isDefault: i === 0,
            position: i,
          },
        });
        for (const [key, value] of Object.entries(v.specs ?? {})) specRows.push({ productId: row.id, variantId: variant.id, key, value: value as never, ...specColumns(value) });
        // Price history: the regular price first, then the sale price.
        if (v.compareAt) {
          await tx.priceHistory.create({ data: { variantId: variant.id, priceMinor: v.compareAt * 100, reason: "Opening price", createdAt: created } });
          await tx.priceHistory.create({ data: { variantId: variant.id, priceMinor: v.price * 100, compareAtMinor: v.compareAt * 100, reason: "Sale", createdAt: new Date(NOW.getTime() - 9 * DAY) } });
        } else {
          await tx.priceHistory.create({ data: { variantId: variant.id, priceMinor: v.price * 100, reason: "Opening price", createdAt: created } });
        }
        if (p.service) continue;
        const units = v.stock ?? p.stock ?? 5;
        const places = p.internal ? new Map([["NAZ-REPAIR", units]]) : spread(units);
        for (const [code, quantity] of places) {
          const warehouseId = warehouses.get(code)!;
          if (p.serial) {
            for (let n = 0; n < quantity; n++) {
              const unit = await tx.serialUnit.create({
                data: {
                  variantId: variant.id,
                  warehouseId,
                  imei: p.serial === "IMEI" ? demoImei() : null,
                  serial: p.serial === "SERIAL" ? `DM${String(++serialSeq).padStart(8, "0")}` : null,
                  condition: p.condition ?? "NEW",
                  costMinor: v.cost * 100,
                  notes: "Demonstration unit",
                },
              });
              await addStock(tx, effects, { variantId: variant.id, warehouseId, quantity: 1, reason: "OPENING", serialUnitId: unit.id, note: "Demo opening stock" });
            }
          } else {
            await addStock(tx, effects, { variantId: variant.id, warehouseId, quantity, reason: "OPENING", note: "Demo opening stock" });
          }
          await tx.inventoryLevel.update({ where: { warehouseId_variantId: { warehouseId, variantId: variant.id } }, data: { reorderPoint: code === "CENTRAL" ? 2 : 1, reorderQty: code === "CENTRAL" ? 5 : 2 } });
        }
      }
      if (specRows.length) await tx.productSpec.createMany({ data: specRows });
      for (const [i, f] of (p.faqs ?? []).entries()) await tx.productFaq.create({ data: { productId: row.id, question: f.q, answer: f.a, position: i } });
      return row.id;
    },
    { timeout: 120_000 },
  );
  await refreshSearchDoc(db, id);
  return id;
}

async function catalogue() {
  let made = 0;
  for (const p of PRODUCTS) {
    if (!withDemo && !p.service) continue;
    if (await product(p)) made++;
  }
  if (!withDemo) return log(`services: ${made} added`);
  // Accessories and reviews, for products added in this run only.
  const bySlug = new Map((await db.product.findMany({ select: { id: true, slug: true } })).map((r) => [r.slug, r.id]));
  for (const p of PRODUCTS) {
    const id = bySlug.get(p.slug);
    if (!id || !p.accessories?.length || (await db.productRelation.count({ where: { productId: id } }))) continue;
    await db.productRelation.createMany({ data: p.accessories.map((slug, i) => ({ productId: id, relatedId: bySlug.get(slug)!, kind: "ACCESSORY", position: i })) });
  }
  const reviewed = PRODUCTS.filter((p) => !p.internal && (p.featured || rand() < 0.35));
  for (const p of reviewed) {
    const id = bySlug.get(p.slug)!;
    if (await db.review.count({ where: { productId: id } })) continue;
    const n = 2 + Math.floor(rand() * 3);
    const chosen = [...REVIEW_TEXTS].sort(() => rand() - 0.5).slice(0, n);
    for (const [i, r] of chosen.entries()) {
      await db.review.create({ data: { productId: id, authorName: r.author, rating: r.rating, title: r.title, body: r.body, locale: r.locale, status: "APPROVED", verifiedPurchase: i % 2 === 0, isDemo: true, createdAt: new Date(NOW.getTime() - (3 + Math.floor(rand() * 40)) * DAY) } });
    }
    const agg = await db.review.aggregate({ where: { productId: id, status: "APPROVED" }, _avg: { rating: true }, _count: { _all: true } });
    await db.product.update({ where: { id }, data: { ratingAvg: Math.round((agg._avg.rating ?? 0) * 10) / 10, ratingCount: agg._count._all } });
  }
  log(`products: ${made} added (${PRODUCTS.length} in the demo catalogue)`);
}

// ── Demo store (branches, people, activity) ──

const branchIds = new Map<string, string>();
async function branches() {
  const hours = { sun: [["09:30", "20:00"]], mon: [["09:30", "20:00"]], tue: [["09:30", "20:00"]], wed: [["09:30", "20:00"]], thu: [["09:30", "21:00"]], fri: [["09:00", "14:00"]], sat: [] };
  const list = [
    { code: "NAZ", name: t("Nazareth (demo branch)", "الناصرة (فرع تجريبي)", "נצרת (סניף הדגמה)"), city: "Nazareth", address: { city: "Nazareth", street: "Demo Street", houseNumber: "1" }, phone: "04-000-0001", lat: 32.7019, lng: 35.2971, repair: true },
    { code: "HFA", name: t("Haifa (demo branch)", "حيفا (فرع تجريبي)", "חיפה (סניף הדגמה)"), city: "Haifa", address: { city: "Haifa", street: "Demo Street", houseNumber: "2" }, phone: "04-000-0002", lat: 32.794, lng: 34.9896, repair: true },
    { code: "TLV", name: t("Tel Aviv-Yafo (demo branch)", "تل أبيب - يافا (فرع تجريبي)", "תל אביב-יפו (סניף הדגמה)"), city: "Tel Aviv-Yafo", address: { city: "Tel Aviv-Yafo", street: "Demo Street", houseNumber: "3" }, phone: "03-000-0003", lat: 32.0853, lng: 34.7818, repair: false },
  ];
  for (const [i, b] of list.entries()) {
    const row = await db.branch.upsert({
      where: { code: b.code },
      create: { code: b.code, name: b.name, address: b.address, city: b.city, phone: b.phone, hours, lat: b.lat, lng: b.lng, isPickupPoint: true, hasRepairDesk: b.repair, position: i + 1, isDemo: true },
      update: {},
    });
    branchIds.set(b.code, row.id);
  }
  const places = [
    { code: "CENTRAL", name: "Central warehouse (demo)", kind: "WAREHOUSE" as const, branch: null, online: true, priority: 1 },
    { code: "NAZ-FLOOR", name: "Nazareth shop floor", kind: "STORE" as const, branch: "NAZ", online: true, priority: 5 },
    { code: "HFA-FLOOR", name: "Haifa shop floor", kind: "STORE" as const, branch: "HFA", online: true, priority: 10 },
    { code: "TLV-FLOOR", name: "Tel Aviv shop floor", kind: "STORE" as const, branch: "TLV", online: true, priority: 10 },
    { code: "NAZ-REPAIR", name: "Nazareth repair lab", kind: "REPAIR" as const, branch: "NAZ", online: false, priority: 50 },
  ];
  for (const w of places) {
    const row = await db.warehouse.upsert({ where: { code: w.code }, create: { code: w.code, name: w.name, kind: w.kind, branchId: w.branch ? branchIds.get(w.branch)! : null, sellsOnline: w.online, priority: w.priority }, update: {} });
    warehouses.set(w.code, row.id);
  }
  for (const [code, branch, floor, name] of [["NAZ-1", "NAZ", "NAZ-FLOOR", "Till 1"], ["NAZ-2", "NAZ", "NAZ-FLOOR", "Till 2"], ["HFA-1", "HFA", "HFA-FLOOR", "Till 1"], ["TLV-1", "TLV", "TLV-FLOOR", "Till 1"]] as const) {
    await db.register.upsert({ where: { code }, create: { code, name, branchId: branchIds.get(branch)!, warehouseId: warehouses.get(floor)! }, update: {} });
  }
  log("branches: Nazareth, Haifa, Tel Aviv-Yafo (demo); 5 stock locations; 4 tills");
}

/** Demo employees have no password and no PIN: nobody can sign in as them. They appear on demo sales and repairs. */
async function demoStaff() {
  const people = [
    { code: "E101", name: "Rana Haddad (demo)", email: "manager.demo@example.com", role: "manager", branch: "NAZ", title: "Branch manager" },
    { code: "E102", name: "Yousef Khoury (demo)", email: "cashier.demo@example.com", role: "cashier", branch: "NAZ", title: "Sales" },
    { code: "E103", name: "Noa Levi (demo)", email: "tech.demo@example.com", role: "technician", branch: "NAZ", title: "Repair technician" },
    { code: "E104", name: "Adam Cohen (demo)", email: "sales.haifa.demo@example.com", role: "cashier", branch: "HFA", title: "Sales" },
  ];
  for (const p of people) {
    if (await db.employee.findUnique({ where: { employeeCode: p.code } })) continue;
    const role = await db.role.findUniqueOrThrow({ where: { key: p.role } });
    await db.user.create({ data: { kind: "STAFF", email: p.email, name: p.name, employee: { create: { employeeCode: p.code, jobTitle: p.title, role: { connect: { id: role.id } }, branch: { connect: { id: branchIds.get(p.branch)! } } } } } });
  }
}

async function staffUser(code: string): Promise<StaffUser> {
  const e = await db.employee.findUniqueOrThrow({ where: { employeeCode: code }, include: { user: true, role: { include: { permissions: true } } } });
  return { id: e.userId, email: e.user.email, name: e.user.name, locale: "en", employeeId: e.id, branchId: e.branchId, roleKey: e.role.key, permissions: new Set(e.role.permissions.map((p) => p.permissionKey as Permission)), totpEnabled: false };
}

const CUSTOMERS = [
  ["Samer Nassar", "ar", "0500000101"], ["Lian Abu Ahmad", "ar", "0500000102"], ["Noa Peretz", "he", "0500000103"], ["Uri Friedman", "he", "0500000104"],
  ["Maya Klein", "en", "0500000105"], ["Daniel Mizrahi", "he", "0500000106"], ["Rami Zoabi", "ar", "0500000107"], ["Hala Sabbagh", "ar", "0500000108"],
  ["Tamar Ben-David", "he", "0500000109"], ["Omar Darawshe", "ar", "0500000110"], ["Yael Shapiro", "he", "0500000111"], ["Karim Haj", "ar", "0500000112"],
] as const;

async function customers() {
  for (const [i, [name, locale, phone]] of CUSTOMERS.entries()) {
    const email = `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`;
    const e164 = `+972${phone.slice(1)}`;
    if (await db.customer.findUnique({ where: { email } })) continue;
    const optIn = i % 3 !== 2;
    await db.customer.create({ data: { name, email, phone: e164, locale, emailOptIn: optIn, smsOptIn: i % 4 === 0, consentAt: optIn ? daysAgo(60 + i) : null, source: i % 2 ? "ONLINE" : "STORE", tags: i % 5 === 0 ? ["gamer"] : i % 5 === 1 ? ["business"] : [], isDemo: true, createdAt: daysAgo(60 + i * 3) } });
  }
  log(`customers: ${CUSTOMERS.length} (demo, example.com addresses)`);
}

async function suppliers() {
  if (await db.supplier.count()) return;
  const list = [
    { name: "Galil Distribution (demo)", contactName: "Fadi", phone: "04-000-1001", email: "orders@galil-distribution.example.com", terms: 30, brands: ["aurion", "veyra", "echoform", "playforge"] },
    { name: "Coastline Components (demo)", contactName: "Shira", phone: "03-000-1002", email: "sales@coastline.example.com", terms: 45, brands: ["kestrel", "zentra", "helix", "novix", "ferro", "memora", "strato", "vantor", "prismo"] },
    { name: "Negev Accessories (demo)", contactName: "Eli", phone: "08-000-1003", email: "office@negev-acc.example.com", terms: 30, brands: ["tactis", "joulo", "shieldline", "meshly", "clearsoft"] },
  ];
  for (const s of list) {
    const supplier = await db.supplier.create({ data: { name: s.name, contactName: s.contactName, phone: s.phone, email: s.email, paymentTermsDays: s.terms, isDemo: true } });
    const variants = await db.productVariant.findMany({ where: { product: { brand: { slug: { in: s.brands } }, isService: false } }, select: { id: true, sku: true, costMinor: true } });
    await db.supplierProduct.createMany({ data: variants.map((v) => ({ supplierId: supplier.id, variantId: v.id, supplierSku: `${s.name.slice(0, 3).toUpperCase()}-${v.sku}`, costMinor: v.costMinor, leadTimeDays: 3 + Math.floor(rand() * 5), isPreferred: true })) });
  }
  log("suppliers: 3 (demo)");
}

async function marketing() {
  if (!(await db.promotion.count())) {
    await db.promotion.createMany({
      data: [
        { name: t("Welcome: 10% off a first order over ₪500", "ترحيب: خصم 10% على أول طلب فوق 500 ₪", "ברוכים הבאים: 10% הנחה על הזמנה ראשונה מעל 500 ₪"), code: "WELCOME10", kind: "PERCENT", value: 10, minSubtotalMinor: 50000, maxDiscountMinor: 30000, perCustomerLimit: 1, channel: "ONLINE" },
        { name: t("Accessories: ₪50 off over ₪300", "إكسسوارات: خصم 50 ₪ فوق 300 ₪", "אביזרים: 50 ₪ הנחה מעל 300 ₪"), code: "ACC50", kind: "FIXED", value: 5000, minSubtotalMinor: 30000, channel: "BOTH", appliesTo: { categoryIds: ["keyboards", "mice", "chargers", "cables", "power-banks", "phone-cases", "screen-protectors"].map((s) => categoryIds.get(s)!) } },
        { name: t("Free delivery this week", "توصيل مجاني هذا الأسبوع", "משלוח חינם השבוע"), code: "SHIPFREE", kind: "FREE_SHIPPING", value: 0, startsAt: daysAgo(1, 0), endsAt: new Date(NOW.getTime() + 6 * DAY), channel: "ONLINE" },
      ],
    });
  }
  if (!(await db.flashSale.count())) {
    const variant = (sku: string) => db.productVariant.findUniqueOrThrow({ where: { sku } });
    const items = [
      { v: await variant("ECH-HLM-BK"), price: 1199, limit: 10 },
      { v: await variant("NVX-5070-12G"), price: 2399, limit: 5 },
      { v: await variant("PRS-V27Q-180"), price: 1099, limit: 8 },
      { v: await variant("JOU-VOLT-20K"), price: 189, limit: 20 },
    ];
    await db.flashSale.create({ data: { name: t("Weekend flash deals", "عروض نهاية الأسبوع الخاطفة", "מבצעי בזק לסוף השבוע"), startsAt: daysAgo(0, 0), endsAt: new Date(NOW.getTime() + 3 * DAY), items: { create: items.map((i) => ({ variantId: i.v.id, salePriceMinor: i.price * 100, quantityLimit: i.limit, soldCount: Math.floor(i.limit / 3) })) } } });
  }
  if (!(await db.bundle.count())) {
    const skus = ["AUR-NXP-GR-256", "SHL-CLRM-NXP", "SHL-GLS-NXP", "JOU-GAN65"];
    const variants = await db.productVariant.findMany({ where: { sku: { in: skus } } });
    await db.bundle.create({ data: { slug: "nova-x-pro-starter-kit", name: t("Nova X Pro starter kit", "حزمة البداية لـ Nova X Pro", "ערכת פתיחה ל־Nova X Pro"), description: t("The phone, a magnetic case, screen glass and a 65 W charger: 8% off together.", "الهاتف وغطاء مغناطيسي وزجاج حماية وشاحن 65 واط: خصم 8% معاً.", "הטלפון, כיסוי מגנטי, זכוכית מגן ומטען 65 וואט: 8% הנחה ביחד."), discountPercent: 8, items: { create: variants.map((v) => ({ variantId: v.id, quantity: 1 })) } } });
  }
  log("promotions: WELCOME10, ACC50, SHIPFREE; a flash sale; a bundle");
}

/** A month of online orders, placed and paid through the real checkout with the test payment method. */
async function orders() {
  if (await db.order.count()) return;
  if (!svc.payments.get("sandbox")) return log("orders: skipped (the test payment method is off)");
  const customers = await db.customer.findMany({ where: { isDemo: true }, orderBy: { createdAt: "asc" } });
  const variants = await db.productVariant.findMany({ where: { product: { visibility: "PUBLIC", isDemo: true, isService: false } }, select: { id: true, sku: true, priceMinor: true } });
  const cheap = variants.filter((v) => v.priceMinor < 120_000);
  const big = variants.filter((v) => v.priceMinor >= 120_000);
  const cities = ["Nazareth", "Haifa", "Tel Aviv-Yafo", "Beersheba", "Ramat Gan", "Akko"];
  let made = 0;
  for (let i = 0; i < 26; i++) {
    const c = customers[i % customers.length]!;
    const day = 27 - i;
    const lines = [pick(rand() < 0.55 ? big : cheap), ...(rand() < 0.5 ? [pick(cheap)] : [])].filter((v, idx, all) => all.findIndex((x) => x.id === v.id) === idx);
    const guestToken = randomToken(24);
    await db.cart.create({ data: { guestToken, items: { create: lines.map((v) => ({ variantId: v.id, quantity: 1 })) } } });
    const req = { ctx: { requestId: "seed", ip: "127.0.0.1", locale: c.locale, guestToken } } as unknown as Request;
    const pickup = i % 3 === 0;
    try {
      const placed = await placeOrder(svc, req, {} as Response, {
        contact: { name: c.name, email: c.email!, phone: c.phone! },
        fulfillment: pickup ? "PICKUP" : "DELIVERY",
        pickupBranchId: pickup ? branchIds.get(pick(["NAZ", "HFA", "TLV"])) : undefined,
        address: pickup ? undefined : { city: pick(cities), street: "Demo Street", houseNumber: String(10 + i) },
        provider: "sandbox",
        promoCode: i === 5 ? "WELCOME10" : undefined,
      });
      if (!placed.paid && placed.payment) {
        const payment = await db.payment.findUniqueOrThrow({ where: { id: placed.payment.paymentId } });
        await settle(svc, payment.id, { status: "captured", amountMinor: payment.amountMinor, currency: "ILS", cardLast4: String(1000 + Math.floor(rand() * 9000)), installments: 1 }, "seed");
      }
      const at = daysAgo(day, 10 + (i % 9), (i * 7) % 60);
      const flow = day > 6 ? (pickup ? ["PROCESSING", "READY_FOR_PICKUP", "COMPLETED"] : ["PROCESSING", "SHIPPED", "DELIVERED", "COMPLETED"]) : day > 2 ? (pickup ? ["PROCESSING", "READY_FOR_PICKUP"] : ["PROCESSING", "SHIPPED"]) : day > 0 ? ["PROCESSING"] : [];
      for (const [n, status] of flow.entries()) {
        await db.orderEvent.create({ data: { orderId: placed.orderId, status, note: "Demo history", createdAt: new Date(at.getTime() + (n + 1) * 20 * 3600_000) } });
      }
      // Orders that were packed record which units (IMEI or serial number) went in the box.
      if (flow.length > 1) {
        const items = await db.orderItem.findMany({ where: { orderId: placed.orderId, product: { serialKind: { not: "NONE" } } } });
        for (const item of items) {
          const units = await unitsForLine(db, placed.orderId, item.id);
          if (units.length >= item.quantity) await db.$transaction((tx) => attachUnits(svc, tx, placed.orderId, item.id, units.slice(0, item.quantity).map((u) => u.id)));
        }
      }
      const last = flow.at(-1);
      await db.order.update({ where: { id: placed.orderId }, data: { isDemo: true, placedAt: at, paidAt: new Date(at.getTime() + 60_000), ...(last ? { status: last } : {}) } });
      await db.orderEvent.updateMany({ where: { orderId: placed.orderId, note: { not: "Demo history" } }, data: { createdAt: at } });
      await db.payment.updateMany({ where: { orderId: placed.orderId }, data: { createdAt: at, capturedAt: new Date(at.getTime() + 60_000) } });
      await db.invoice.updateMany({ where: { orderId: placed.orderId }, data: { issuedAt: new Date(at.getTime() + 60_000) } });
      made++;
    } catch (err) {
      log(`order ${i + 1} skipped: ${(err as Error).message}`);
    }
  }
  log(`orders: ${made} demo online orders over the last four weeks (test payments)`);
}

/** Till sales over the last four weeks, one shift per till-day, through the real POS sale. */
async function tillSales() {
  if (await db.posSale.count()) return;
  const registers = await db.register.findMany({ where: { code: { in: ["NAZ-1", "HFA-1", "TLV-1"] } } });
  const cashiers = { "NAZ-1": await staffUser("E102"), "HFA-1": await staffUser("E104"), "TLV-1": await staffUser("E101") } as Record<string, StaffUser>;
  const customers = await db.customer.findMany({ where: { isDemo: true } });
  let made = 0;
  for (let day = 27; day >= 1; day--) {
    for (const reg of registers) {
      if (rand() < 0.35) continue;
      const staff = cashiers[reg.code]!;
      const opened = daysAgo(day, 9, 30);
      const shift = await db.registerShift.create({ data: { registerId: reg.id, openedById: staff.employeeId, openingFloatMinor: 50_000 } });
      const count = 1 + Math.floor(rand() * 4);
      const saleIds: string[] = [];
      for (let s = 0; s < count; s++) {
        const levels = await db.inventoryLevel.findMany({ where: { warehouseId: reg.warehouseId, onHand: { gt: 1 } }, include: { variant: { include: { product: { select: { serialKind: true, isService: true } } } } } });
        if (!levels.length) break;
        const chosen = [pick(levels), ...(rand() < 0.4 ? [pick(levels)] : [])].filter((l, idx, all) => all.findIndex((x) => x.variantId === l.variantId) === idx);
        const lines = [];
        for (const l of chosen) {
          let serialUnitId: string | null = null;
          if (l.variant.product.serialKind !== "NONE") {
            const unit = await db.serialUnit.findFirst({ where: { variantId: l.variantId, warehouseId: reg.warehouseId, status: "IN_STOCK" } });
            if (!unit) continue;
            serialUnitId = unit.id;
          }
          lines.push({ variantId: l.variantId, quantity: 1, serialUnitId });
        }
        if (!lines.length) continue;
        const customer = rand() < 0.4 ? pick(customers) : null;
        const q = await quote(db, { channel: "POS", lines: lines.map((l) => ({ variantId: l.variantId, quantity: 1 })), customerId: customer?.id ?? null, fulfillment: "PICKUP", locale: "he", now: svc.now() });
        const total = q.lines.reduce((n, l) => n + l.totalMinor, 0);
        const cash = total < 60_000 && rand() < 0.6;
        try {
          const sale = await createSale(svc, staff, { offlineId: randomUUID(), shiftId: shift.id, customerId: customer?.id ?? null, lines, payments: [cash ? { method: "CASH", amountMinor: total, tenderedMinor: Math.ceil(total / 5000) * 5000 } : { method: "CARD_TERMINAL", amountMinor: total, cardLast4: String(1000 + Math.floor(rand() * 9000)), authCode: String(100000 + Math.floor(rand() * 900000)) }] }, "he");
          saleIds.push(sale.id);
          const at = new Date(opened.getTime() + (s + 1) * 2.2 * 3600_000);
          await db.posSale.update({ where: { id: sale.id }, data: { isDemo: true, createdAt: at } });
          await db.cashMovement.updateMany({ where: { posSaleId: sale.id }, data: { createdAt: at } });
          await db.invoice.updateMany({ where: { posSaleId: sale.id }, data: { issuedAt: at } });
          made++;
        } catch (err) {
          log(`till sale skipped: ${(err as Error).message}`);
        }
      }
      const rep = await shiftReport(db, shift.id);
      const closed = new Date(opened.getTime() + 10 * 3600_000);
      await db.registerShift.update({ where: { id: shift.id }, data: { status: "CLOSED", openedAt: opened, closedAt: closed, closedById: staff.employeeId, countedCashMinor: rep.cash.expected, expectedCashMinor: rep.cash.expected, differenceMinor: 0, report: { ...rep, closedAt: closed.toISOString() } as never, notes: "Demo shift" } });
    }
  }
  log(`till sales: ${made} demo sales in closed shifts`);
}

/** Repairs in different stages, through the real repair flow. */
async function repairs() {
  if (await db.repairTicket.count()) return;
  const tech = await staffUser("E103");
  const actor = { employeeId: tech.employeeId, userId: tech.id };
  const customers = await db.customer.findMany({ where: { isDemo: true }, orderBy: { createdAt: "asc" }, take: 6 });
  const part = await db.productVariant.findUnique({ where: { sku: "PRT-SCR-NXP" } });
  const battery = await db.productVariant.findUnique({ where: { sku: "PRT-BAT-NX" } });
  const plan = [
    { device: "PHONE", brand: "Aurion", model: "Nova X Pro", issue: "Cracked screen after a drop; touch works.", stage: "AWAITING_APPROVAL", quote: [{ kind: "PART", variantId: part?.id, description: "Screen assembly", unitPriceMinor: 99_900 }, { kind: "LABOUR", description: "Labour", unitPriceMinor: 15_000 }], days: 3 },
    { device: "PHONE", brand: "Aurion", model: "Nova X", issue: "Battery drains by midday.", stage: "IN_REPAIR", quote: [{ kind: "PART", variantId: battery?.id, description: "Battery", unitPriceMinor: 24_900 }, { kind: "LABOUR", description: "Labour", unitPriceMinor: 10_000 }], days: 5 },
    { device: "LAPTOP", brand: "Kestrel", model: "Air 14", issue: "Does not charge; the charger works with another laptop.", stage: "DIAGNOSING", days: 1 },
    { device: "PHONE", brand: "Veyra", model: "Flow 7", issue: "USB-C port is loose, charges only at an angle.", stage: "READY", quote: [{ kind: "PART", description: "USB-C port board and labour", unitPriceMinor: 24_900 }], days: 6 },
    { device: "CONSOLE", brand: "Playforge", model: "Nexus 5", issue: "Fan is loud under load.", stage: "RECEIVED", days: 0 },
  ];
  let made = 0;
  for (const [i, r] of plan.entries()) {
    const c = customers[i % customers.length]!;
    try {
      const created = await intake(svc, { customer: { id: c.id }, branchId: branchIds.get("NAZ")!, deviceType: r.device, brand: r.brand, model: r.model, imei: r.device === "PHONE" ? demoImei() : undefined, serial: r.device !== "PHONE" ? `DMR${String(i + 1).padStart(6, "0")}` : undefined, accessories: i % 2 ? ["Case"] : [], condition: { screen: i === 0 ? "cracked" : "ok", body: "light marks", powersOn: true }, issue: r.issue, priority: i === 0 ? "HIGH" : "NORMAL", technicianId: tech.employeeId }, actor);
      const id = created.ticket.id;
      const steps: Record<string, string[]> = { RECEIVED: [], DIAGNOSING: ["DIAGNOSING"], AWAITING_APPROVAL: ["DIAGNOSING"], IN_REPAIR: ["DIAGNOSING"], READY: ["DIAGNOSING"] };
      for (const s of steps[r.stage]!) await moveRepair(svc, id, s as never, { actorId: actor.userId, note: "Demo", visible: true });
      if (r.quote) {
        await sendQuote(svc, id, r.quote.map((q) => ({ kind: q.kind as "PART" | "LABOUR", description: q.description, unitPriceMinor: q.unitPriceMinor, variantId: q.variantId ?? undefined, quantity: 1 })), "Found during diagnosis (demo).", actor.userId);
        if (r.stage === "IN_REPAIR" || r.stage === "READY") {
          await decideQuote(svc, id, true, { actorId: actor.userId, channel: "PHONE" });
          await moveRepair(svc, id, "IN_REPAIR", { actorId: actor.userId, note: "Demo", visible: true });
        }
        if (r.stage === "READY") {
          await moveRepair(svc, id, "TESTING", { actorId: actor.userId, note: "Demo", visible: true });
          await moveRepair(svc, id, "READY", { actorId: actor.userId, note: "Ready for collection (demo)", visible: true });
        }
      }
      await db.repairTicket.update({ where: { id }, data: { isDemo: true, createdAt: daysAgo(r.days, 11) } });
      made++;
    } catch (err) {
      log(`repair ${i + 1} skipped: ${(err as Error).message}`);
    }
  }
  log(`repairs: ${made} demo tickets in different stages`);
}

try {
  console.log(`Preparing the store${withDemo ? " with demonstration data" : ""}…`);
  await permissions();
  await specDefinitions();
  await settings();
  await categories();
  await owner();
  await zones();
  await pages();
  await home();
  await banners();
  await brands(withDemo ? undefined : ["orbyte"]);
  if (withDemo) await branches();
  await catalogue();
  if (withDemo) {
    await demoStaff();
    await customers();
    await suppliers();
    await marketing();
    await orders();
    await tillSales();
    await repairs();
    // Messages produced by the demo activity are never sent.
    const demoIds = (await db.customer.findMany({ where: { isDemo: true }, select: { id: true } })).map((c) => c.id);
    const quiet = await db.outboxMessage.updateMany({ where: { status: "PENDING", OR: [{ to: { endsWith: "@example.com" } }, { customerId: { in: demoIds } }] }, data: { status: "SKIPPED", error: "Demo data" } });
    if (quiet.count) log(`messages: ${quiet.count} demo notifications marked as not sent`);
  }
  console.log("Done.");
} finally {
  await svc.close();
}
