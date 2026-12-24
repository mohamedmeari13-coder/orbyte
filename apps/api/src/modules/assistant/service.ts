import { formatMoney, formatSpec, normalizeText, parseQuery, pickText, specDef, type Locale, type LocalizedText, type SpecValue } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { getSetting } from "../../lib/settings";
import { checkBuildInput, type BuildInput } from "../builder/service";
import { compareProducts } from "../catalog/service";
import type { ProductCard } from "../catalog/serialize";
import { search } from "../search/service";

/**
 * The shopping assistant. It runs on the store's own data, with no outside AI service: it reads the
 * question with the same parser as search (kind, budget, specifications, use), finds matching
 * products in the catalogue, and explains its picks only with specifications the store holds. It
 * never states a figure that is not in the catalogue, and says so when it cannot answer.
 */
type Reply = {
  text: string;
  products: ProductCard[];
  chips: string[];
  links: { label: string; href: string }[];
  understood: { kind: string; label: string }[];
};

const L = (en: string, ar: string, he: string): LocalizedText => ({ en, ar, he });

const INTENTS: { intent: "hours" | "delivery" | "returns" | "warranty" | "repair" | "order" | "builder" | "compare" | "hello"; words: string[] }[] = [
  { intent: "hello", words: ["hi", "hello", "hey", "مرحبا", "اهلا", "السلام", "שלום", "היי"] },
  { intent: "hours", words: ["hours", "open", "opening", "address", "branch", "store location", "ساعات", "دوام", "عنوان", "فرع", "شعات", "שעות", "כתובת", "סניף", "פתוח"] },
  { intent: "delivery", words: ["delivery", "shipping", "deliver", "توصيل", "شحن", "משלוח", "משלוחים"] },
  { intent: "returns", words: ["return", "refund", "exchange", "ارجاع", "استرجاع", "استبدال", "החזרה", "החלפה", "זיכוי"] },
  { intent: "warranty", words: ["warranty", "guarantee", "كفاله", "ضمان", "אחריות"] },
  { intent: "repair", words: ["repair", "fix", "broken", "screen replacement", "تصليح", "صيانه", "اصلاح", "مكسور", "תיקון", "מעבדה", "שבור"] },
  { intent: "order", words: ["my order", "track", "where is", "طلبي", "تتبع", "وين طلبي", "ההזמנה שלי", "מעקב", "איפה ההזמנה"] },
  { intent: "builder", words: ["build a pc", "custom pc", "build my pc", "تجميع", "تجميعه", "بناء جهاز", "הרכבה", "להרכיב מחשב"] },
  { intent: "compare", words: ["compare", "vs", "versus", "difference between", "قارن", "مقارنه", "الفرق بين", "השוואה", "להשוות", "ההבדל בין"] },
];

function detect(text: string) {
  const n = ` ${normalizeText(text)} `;
  return INTENTS.find((i) => i.words.some((w) => n.includes(` ${normalizeText(w)} `) || (w.includes(" ") && n.includes(normalizeText(w)))))?.intent ?? null;
}

const CHEAPER = ["cheaper", "less expensive", "ارخص", "اقل سعر", "זול יותר", "יותר זול"];

/** Why a product suits the question, from its own stored values only. */
function reasons(card: ProductCard, locale: Locale): string {
  return card.highlights
    .slice(0, 3)
    .map((h) => `${pickText(specDef(h.key)?.label, locale)}: ${formatSpec(h.key, h.value as SpecValue, locale)}`)
    .join(" · ");
}

export async function answer(svc: Services, input: { message: string; history: { role: "user" | "assistant"; text: string }[]; build?: BuildInput; locale: Locale }): Promise<Reply> {
  const { locale } = input;
  const t = (x: LocalizedText) => pickText(x, locale);
  const money = (m: number) => formatMoney(m, "ILS", locale);
  const msg = input.message.trim().slice(0, 300);
  const intent = detect(msg);
  const empty: Reply = { text: "", products: [], chips: [], links: [], understood: [] };

  if (intent === "hello" && msg.split(/\s+/).length <= 3) {
    return { ...empty, text: t(L("Hello! Tell me what you are looking for, your budget and what you will use it for, and I will suggest products from our stock.", "مرحباً! أخبرني ما الذي تبحث عنه وميزانيتك واستخدامك له، وسأقترح عليك منتجات من مخزوننا.", "שלום! ספרו לי מה אתם מחפשים, מה התקציב ולמה זה ישמש, ואציע מוצרים מהמלאי שלנו.")), chips: [t(L("Gaming laptop under 4000 NIS", "لابتوب ألعاب بأقل من 4000 شيكل", "מחשב נייד לגיימינג עד 4000 ש\"ח")), t(L("Phone with 256GB and a good battery", "هاتف 256 جيجا مع بطارية قوية", "טלפון 256GB עם סוללה טובה")), t(L("Noise-cancelling headphones", "سماعات بخاصية إلغاء الضوضاء", "אוזניות עם סינון רעשים"))] };
  }
  if (intent === "hours") {
    const branches = await svc.db.branch.findMany({ where: { isActive: true }, orderBy: { position: "asc" } });
    const lines = branches.map((b) => `${pickText(b.name as LocalizedText, locale)} – ${b.city}${b.phone ? ` · ${b.phone}` : ""}`);
    return { ...empty, text: [t(L("Our stores:", "فروعنا:", "הסניפים שלנו:")), ...lines].join("\n"), links: [{ label: t(L("Store locations", "مواقع الفروع", "סניפים")), href: `/${locale}/stores` }] };
  }
  if (intent === "delivery") {
    const zones = await svc.db.deliveryZone.findMany({ where: { isActive: true }, orderBy: { position: "asc" } });
    const lines = zones.map((z) => `${pickText(z.name as LocalizedText, locale)}: ${money(z.priceMinor)}${z.freeOverMinor ? ` (${t(L("free over", "مجاني فوق", "חינם מעל"))} ${money(z.freeOverMinor)})` : ""} · ${z.etaDaysMin}–${z.etaDaysMax} ${t(L("working days", "أيام عمل", "ימי עסקים"))}`);
    return { ...empty, text: [t(L("Delivery options:", "خيارات التوصيل:", "אפשרויות משלוח:")), ...lines, t(L("You can also pick up from a store for free.", "يمكنك أيضاً الاستلام من أحد الفروع مجاناً.", "אפשר גם לאסוף מסניף ללא תשלום."))].join("\n") };
  }
  if (intent === "returns") {
    const cfg = await getSetting(svc.db, "checkout");
    return { ...empty, text: t(L(`You can ask to return items within ${cfg.returnDays} days from your order page. Opened items are checked in store.`, `يمكنك طلب إرجاع المنتجات خلال ${cfg.returnDays} يوماً من صفحة طلبك. يتم فحص المنتجات المفتوحة في المتجر.`, `אפשר לבקש החזרה תוך ${cfg.returnDays} ימים מדף ההזמנה. מוצרים שנפתחו נבדקים בחנות.`)), links: [{ label: t(L("Returns policy", "سياسة الإرجاع", "מדיניות החזרות")), href: `/${locale}/pages/returns` }] };
  }
  if (intent === "warranty" || intent === "repair") {
    return { ...empty, text: t(L("Our repair lab handles phones, tablets, laptops and computers. Bring the device to any branch with a repair desk; we check the warranty with its IMEI or serial number, and you follow the repair online.", "مختبر التصليح لدينا يصلح الهواتف والأجهزة اللوحية والحواسيب. أحضر الجهاز إلى أي فرع فيه قسم تصليح؛ نتحقق من الكفالة عبر رقم IMEI أو الرقم التسلسلي، وتتابع التصليح عبر الإنترنت.", "מעבדת התיקונים שלנו מטפלת בטלפונים, טאבלטים ומחשבים. הביאו את המכשיר לכל סניף עם עמדת תיקונים; נבדוק אחריות לפי IMEI או מספר סידורי, ותוכלו לעקוב אחרי התיקון באתר.")), links: [{ label: t(L("Track a repair", "تتبّع تصليح", "מעקב תיקון")), href: `/${locale}/repairs` }] };
  }
  if (intent === "order") {
    return { ...empty, text: t(L("You can follow your order with its number and the link from your confirmation email, or from your account.", "يمكنك متابعة طلبك برقمه وبالرابط في رسالة التأكيد، أو من حسابك.", "אפשר לעקוב אחרי ההזמנה עם מספר ההזמנה והקישור מהמייל, או מהחשבון.")), links: [{ label: t(L("Track an order", "تتبّع طلب", "מעקב הזמנה")), href: `/${locale}/track` }] };
  }
  if (intent === "builder" && !parseQuery(msg).kinds.length) {
    return { ...empty, text: t(L("The PC builder checks every part as you choose it: socket, memory type, case size, cooler height and power supply. Start with the processor or the graphics card.", "أداة تجميع الحاسوب تفحص كل قطعة عند اختيارها: المقبس ونوع الذاكرة وحجم الكيس وارتفاع المبرّد ومزوّد الطاقة. ابدأ بالمعالج أو بطاقة الرسومات.", "בונה המחשבים בודק כל רכיב בזמן הבחירה: סוקט, סוג זיכרון, גודל מארז, גובה קירור וספק כוח. התחילו מהמעבד או מכרטיס המסך.")), links: [{ label: t(L("Open the PC builder", "افتح أداة التجميع", "לבונה המחשבים")), href: `/${locale}/builder` }] };
  }

  // Product questions. A short follow-up ("cheaper", "with more storage") continues the last question.
  const lastUser = [...input.history].reverse().find((h) => h.role === "user")?.text ?? "";
  const parsedNow = parseQuery(msg);
  const isFollowUp = lastUser && parsedNow.kinds.length === 0 && msg.split(/\s+/).length <= 6;
  let query = isFollowUp ? `${lastUser} ${msg}` : msg;
  const cheaper = CHEAPER.some((w) => normalizeText(msg).includes(normalizeText(w)));
  let maxPrice: number | undefined;
  if (cheaper && lastUser) {
    const before = await search(svc, { q: lastUser, locale, pageSize: 6, log: false });
    const min = Math.min(...before.products.map((p) => p.priceMinor).filter((p) => p > 0));
    if (Number.isFinite(min)) maxPrice = min - 1;
    query = lastUser;
  }

  if (intent === "compare") {
    const parts = msg.split(/\s+(?:vs\.?|and|و|או|ו-|מול|مقابل)\s+/i);
    const found = await Promise.all(parts.slice(0, 3).map((p) => search(svc, { q: p.replace(/compare|قارن|بين|השווה|את/gi, ""), locale, pageSize: 1, log: false })));
    const ids = found.map((f) => f.products[0]?.id).filter((x): x is string => Boolean(x));
    if (ids.length >= 2) {
      const c = await compareProducts(svc, ids, locale);
      const diffs = c.groups.flatMap((g) => g.rows as { label: string; cells: string[]; differs: boolean }[]).filter((r) => r.differs).slice(0, 5);
      const text = [t(L("Here are the main differences we hold data for:", "هذه أبرز الفروقات المتوفرة لدينا:", "אלה ההבדלים העיקריים שיש לנו נתונים עליהם:")), ...diffs.map((d) => `• ${d.label}: ${d.cells.join(" ↔ ")}`), c.note].join("\n");
      return { ...empty, text, products: c.products, links: [{ label: t(L("Full comparison", "المقارنة الكاملة", "השוואה מלאה")), href: `/${locale}/compare?ids=${ids.join(",")}` }] };
    }
  }

  const result = await search(svc, { q: query, locale, pageSize: 4, log: false, extra: maxPrice ? { priceMaxMinor: maxPrice } : undefined });
  let products = result.products;
  // "Compatible with my build": keep only parts that raise no error with the saved build.
  if (result.compatibleWithBuild && input.build && Object.keys(input.build).length) {
    const kept: ProductCard[] = [];
    for (const p of products) {
      if (!p.defaultVariantId) continue;
      const slot = ({ GPU: "gpu", CPU: "cpu", RAM: "ram", MOTHERBOARD: "motherboard", PSU: "psu", COOLER: "cooler", PC_CASE: "case", STORAGE: "storage" } as Record<string, string>)[p.category.kind];
      if (!slot) continue;
      const check = await checkBuildInput(svc, { ...input.build, [slot]: slot === "storage" ? [{ variantId: p.defaultVariantId, quantity: 1 }] : { variantId: p.defaultVariantId, quantity: 1 } }, locale);
      if (check.compatible) kept.push(p);
    }
    products = kept;
  }
  const understoodText = result.understood.map((u) => u.label).join(locale === "ar" ? "، " : ", ");
  if (products.length === 0) {
    return {
      ...empty,
      understood: result.understood,
      text: t(
        L(
          `I could not find products matching ${understoodText || "that"} in our catalogue right now. Try a higher budget or fewer requirements.`,
          `لم أجد حالياً منتجات تطابق ${understoodText || "طلبك"} في الكتالوج. جرّب ميزانية أعلى أو متطلبات أقل.`,
          `לא מצאתי כרגע מוצרים שמתאימים ל${understoodText || "בקשה"} בקטלוג. נסו תקציב גבוה יותר או פחות דרישות.`,
        ),
      ),
      chips: [t(L("Show all laptops", "اعرض كل اللابتوبات", "הצג את כל המחשבים הניידים")), t(L("Show all phones", "اعرض كل الهواتف", "הצג את כל הטלפונים"))],
    };
  }
  const intro = understoodText
    ? t(L(`I looked for: ${understoodText}. ${countText(result.total, "en")}; here are the best fits:`, `بحثت عن: ${understoodText}. ${countText(result.total, "ar")}، وهذه أنسبها:`, `חיפשתי: ${understoodText}. ${countText(result.total, "he")}, ואלה המתאימים ביותר:`))
    : t(L("Here is what we have:", "هذا ما لدينا:", "זה מה שיש לנו:"));
  const lines = products.map((p) => `• ${p.name.startsWith(p.brand) ? p.name : `${p.brand} ${p.name}`} – ${money(p.priceMinor)}${reasons(p, locale) ? ` (${reasons(p, locale)})` : ""}`);
  const unverified = products.some((p) => p.isDemo);
  return {
    text: [intro, ...lines, unverified ? t(L("Note: these are demonstration products; their figures are examples.", "ملاحظة: هذه منتجات تجريبية وأرقامها أمثلة.", "הערה: אלה מוצרי הדגמה והנתונים שלהם לדוגמה.")) : ""].filter(Boolean).join("\n"),
    products,
    understood: result.understood,
    chips: [t(L("Cheaper", "أرخص", "זול יותר"))],
    links: [
      { label: t(L("See all results", "كل النتائج", "כל התוצאות")), href: `/${locale}/search?q=${encodeURIComponent(query)}` },
      ...(products.length >= 2 ? [{ label: t(L("Compare the first two", "قارن أول اثنين", "השוואה בין שני הראשונים")), href: `/${locale}/compare?ids=${products[0]!.id},${products[1]!.id}` }] : []),
    ],
  };
}

/** "3 products match", with each language's plural forms (Arabic has dual and 3–10 forms). */
function countText(n: number, locale: Locale): string {
  if (locale === "en") return n === 1 ? "1 product matches" : `${n} products match`;
  if (locale === "he") return n === 1 ? "נמצא מוצר אחד מתאים" : `נמצאו ${n} מוצרים מתאימים`;
  if (n === 1) return "يوجد منتج واحد مطابق";
  if (n === 2) return "يوجد منتجان مطابقان";
  if (n >= 3 && n <= 10) return `يوجد ${n} منتجات مطابقة`;
  return `يوجد ${n} منتجاً مطابقاً`;
}
