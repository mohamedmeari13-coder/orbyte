import { formatMoney, isLocale, type Locale } from "@orbyte/shared";

/**
 * Customer and staff messages in Arabic, Hebrew and English. Each template gives a subject, a
 * plain-text body (also used for SMS and WhatsApp) and simple HTML with the right text direction.
 * Only facts from the payload are used: no message promises anything the store has not done.
 */
type P = Record<string, unknown>;
type T = { subject: string; lines: string[]; action?: { label: string; url: string } };
type Builder = (p: P, money: (minor: unknown) => string, store: string) => Record<Locale, T>;

const s = (v: unknown) => (v === undefined || v === null ? "" : String(v));

const TEMPLATES = {
  order_paid: (p, money, store) => ({
    en: { subject: `${store}: order ${s(p.number)} confirmed`, lines: [`Hello ${s(p.name)},`, `We received your payment of ${money(p.totalMinor)} for order ${s(p.number)}.`, p.pickup ? `We will let you know when it is ready for pickup at ${s(p.branch)}.` : `Estimated delivery: ${s(p.eta)}.`], action: { label: "Track your order", url: s(p.url) } },
    ar: { subject: `${store}: تم تأكيد الطلب ${s(p.number)}`, lines: [`مرحباً ${s(p.name)}،`, `استلمنا دفعتك بقيمة ${money(p.totalMinor)} للطلب ${s(p.number)}.`, p.pickup ? `سنبلغك عندما يصبح جاهزاً للاستلام من ${s(p.branch)}.` : `موعد التوصيل المتوقع: ${s(p.eta)}.`], action: { label: "تتبّع طلبك", url: s(p.url) } },
    he: { subject: `${store}: הזמנה ${s(p.number)} אושרה`, lines: [`שלום ${s(p.name)},`, `קיבלנו את התשלום בסך ${money(p.totalMinor)} עבור הזמנה ${s(p.number)}.`, p.pickup ? `נעדכן כשההזמנה תהיה מוכנה לאיסוף ב${s(p.branch)}.` : `מועד משלוח משוער: ${s(p.eta)}.`], action: { label: "מעקב הזמנה", url: s(p.url) } },
  }),
  order_status: (p, _m, store) => ({
    en: { subject: `${store}: order ${s(p.number)} – ${s(p.statusEn)}`, lines: [`Hello ${s(p.name)},`, `Your order ${s(p.number)} is now: ${s(p.statusEn)}.`, p.trackingUrl ? `Courier tracking: ${s(p.trackingUrl)}` : ""], action: { label: "View order", url: s(p.url) } },
    ar: { subject: `${store}: الطلب ${s(p.number)} – ${s(p.statusAr)}`, lines: [`مرحباً ${s(p.name)}،`, `حالة طلبك ${s(p.number)} الآن: ${s(p.statusAr)}.`, p.trackingUrl ? `تتبّع الشحنة: ${s(p.trackingUrl)}` : ""], action: { label: "عرض الطلب", url: s(p.url) } },
    he: { subject: `${store}: הזמנה ${s(p.number)} – ${s(p.statusHe)}`, lines: [`שלום ${s(p.name)},`, `סטטוס ההזמנה ${s(p.number)}: ${s(p.statusHe)}.`, p.trackingUrl ? `מעקב משלוח: ${s(p.trackingUrl)}` : ""], action: { label: "צפייה בהזמנה", url: s(p.url) } },
  }),
  order_cancelled: (p, _m, store) => ({
    en: { subject: `${store}: order ${s(p.number)} cancelled`, lines: [`Hello ${s(p.name)},`, `Order ${s(p.number)} was cancelled${p.reason ? `: ${s(p.reason)}` : "."}`, p.refunded ? "Any payment taken is being refunded to the same card." : ""] },
    ar: { subject: `${store}: تم إلغاء الطلب ${s(p.number)}`, lines: [`مرحباً ${s(p.name)}،`, `تم إلغاء الطلب ${s(p.number)}${p.reason ? `: ${s(p.reason)}` : "."}`, p.refunded ? "سيُعاد أي مبلغ دُفع إلى البطاقة نفسها." : ""] },
    he: { subject: `${store}: הזמנה ${s(p.number)} בוטלה`, lines: [`שלום ${s(p.name)},`, `הזמנה ${s(p.number)} בוטלה${p.reason ? `: ${s(p.reason)}` : "."}`, p.refunded ? "כל סכום שנגבה יוחזר לאותו כרטיס." : ""] },
  }),
  refund_issued: (p, money, store) => ({
    en: { subject: `${store}: refund for ${s(p.number)}`, lines: [`Hello ${s(p.name)},`, `We refunded ${money(p.amountMinor)} for ${s(p.number)}. Card refunds can take a few business days to appear.`] },
    ar: { subject: `${store}: استرداد للطلب ${s(p.number)}`, lines: [`مرحباً ${s(p.name)}،`, `أعدنا ${money(p.amountMinor)} للطلب ${s(p.number)}. قد يستغرق ظهور المبلغ في البطاقة بضعة أيام عمل.`] },
    he: { subject: `${store}: החזר עבור ${s(p.number)}`, lines: [`שלום ${s(p.name)},`, `זיכינו ${money(p.amountMinor)} עבור ${s(p.number)}. זיכוי בכרטיס עשוי להופיע בתוך כמה ימי עסקים.`] },
  }),
  repair_received: (p, _m, store) => ({
    en: { subject: `${store}: repair ${s(p.number)} received`, lines: [`Hello ${s(p.name)},`, `We received your ${s(p.device)} for repair (${s(p.number)}).`, `Follow it online with code ${s(p.code)}.`], action: { label: "Track repair", url: s(p.url) } },
    ar: { subject: `${store}: استلمنا جهازك للتصليح ${s(p.number)}`, lines: [`مرحباً ${s(p.name)}،`, `استلمنا جهاز ${s(p.device)} للتصليح (${s(p.number)}).`, `تابع الحالة عبر الإنترنت بالرمز ${s(p.code)}.`], action: { label: "تتبّع التصليح", url: s(p.url) } },
    he: { subject: `${store}: התיקון ${s(p.number)} התקבל`, lines: [`שלום ${s(p.name)},`, `קיבלנו את ה-${s(p.device)} לתיקון (${s(p.number)}).`, `ניתן לעקוב באתר עם הקוד ${s(p.code)}.`], action: { label: "מעקב תיקון", url: s(p.url) } },
  }),
  repair_quote: (p, money, store) => ({
    en: { subject: `${store}: quote for repair ${s(p.number)}`, lines: [`Hello ${s(p.name)},`, `Diagnosis: ${s(p.diagnosis)}`, `Repair price: ${money(p.totalMinor)}. Please approve or decline online.`], action: { label: "Review the quote", url: s(p.url) } },
    ar: { subject: `${store}: عرض سعر للتصليح ${s(p.number)}`, lines: [`مرحباً ${s(p.name)}،`, `التشخيص: ${s(p.diagnosis)}`, `سعر التصليح: ${money(p.totalMinor)}. يرجى الموافقة أو الرفض عبر الإنترنت.`], action: { label: "مراجعة العرض", url: s(p.url) } },
    he: { subject: `${store}: הצעת מחיר לתיקון ${s(p.number)}`, lines: [`שלום ${s(p.name)},`, `אבחון: ${s(p.diagnosis)}`, `מחיר התיקון: ${money(p.totalMinor)}. נא לאשר או לדחות באתר.`], action: { label: "צפייה בהצעה", url: s(p.url) } },
  }),
  repair_ready: (p, money, store) => ({
    en: { subject: `${store}: your ${s(p.device)} is ready`, lines: [`Hello ${s(p.name)},`, `Repair ${s(p.number)} is ready for collection at ${s(p.branch)}.`, Number(p.dueMinor) > 0 ? `Amount due: ${money(p.dueMinor)}.` : "", "Bring the collection code from your receipt."], action: { label: "Repair details", url: s(p.url) } },
    ar: { subject: `${store}: جهازك ${s(p.device)} جاهز`, lines: [`مرحباً ${s(p.name)}،`, `التصليح ${s(p.number)} جاهز للاستلام من ${s(p.branch)}.`, Number(p.dueMinor) > 0 ? `المبلغ المستحق: ${money(p.dueMinor)}.` : "", "أحضر رمز الاستلام الموجود في إيصالك."], action: { label: "تفاصيل التصليح", url: s(p.url) } },
    he: { subject: `${store}: ה-${s(p.device)} שלך מוכן`, lines: [`שלום ${s(p.name)},`, `תיקון ${s(p.number)} מוכן לאיסוף ב${s(p.branch)}.`, Number(p.dueMinor) > 0 ? `סכום לתשלום: ${money(p.dueMinor)}.` : "", "יש להביא את קוד האיסוף שבקבלה."], action: { label: "פרטי התיקון", url: s(p.url) } },
  }),
  repair_status: (p, _m, store) => ({
    en: { subject: `${store}: repair ${s(p.number)} – ${s(p.statusEn)}`, lines: [`Hello ${s(p.name)},`, `Repair ${s(p.number)}: ${s(p.statusEn)}.`], action: { label: "Track repair", url: s(p.url) } },
    ar: { subject: `${store}: التصليح ${s(p.number)} – ${s(p.statusAr)}`, lines: [`مرحباً ${s(p.name)}،`, `التصليح ${s(p.number)}: ${s(p.statusAr)}.`], action: { label: "تتبّع التصليح", url: s(p.url) } },
    he: { subject: `${store}: תיקון ${s(p.number)} – ${s(p.statusHe)}`, lines: [`שלום ${s(p.name)},`, `תיקון ${s(p.number)}: ${s(p.statusHe)}.`], action: { label: "מעקב תיקון", url: s(p.url) } },
  }),
  cart_reminder: (p, _m, store) => ({
    en: { subject: `${store}: you left something in your cart`, lines: [`Hello,`, `Your cart still has ${s(p.items)}. Items are not held until you check out.`, `Stop these reminders: ${s(p.unsubscribeUrl)}`], action: { label: "Return to your cart", url: s(p.url) } },
    ar: { subject: `${store}: تركت منتجات في سلتك`, lines: [`مرحباً،`, `سلتك ما زالت تحتوي على ${s(p.items)}. لا نحجز المنتجات قبل إتمام الطلب.`, `لإيقاف هذه التذكيرات: ${s(p.unsubscribeUrl)}`], action: { label: "العودة إلى السلة", url: s(p.url) } },
    he: { subject: `${store}: נשארו פריטים בעגלה`, lines: [`שלום,`, `בעגלה שלך עדיין יש ${s(p.items)}. הפריטים אינם שמורים עד להשלמת ההזמנה.`, `להפסקת התזכורות: ${s(p.unsubscribeUrl)}`], action: { label: "חזרה לעגלה", url: s(p.url) } },
  }),
  password_reset: (p, _m, store) => ({
    en: { subject: `${store}: reset your password`, lines: ["Someone asked to reset the password of this account. If it was not you, ignore this message.", "The link works for 30 minutes."], action: { label: "Choose a new password", url: s(p.url) } },
    ar: { subject: `${store}: إعادة تعيين كلمة المرور`, lines: ["طلب أحدهم إعادة تعيين كلمة مرور هذا الحساب. إن لم تكن أنت، تجاهل هذه الرسالة.", "الرابط صالح لمدة 30 دقيقة."], action: { label: "اختر كلمة مرور جديدة", url: s(p.url) } },
    he: { subject: `${store}: איפוס סיסמה`, lines: ["התבקש איפוס סיסמה לחשבון זה. אם לא ביקשת, אפשר להתעלם מההודעה.", "הקישור תקף ל-30 דקות."], action: { label: "בחירת סיסמה חדשה", url: s(p.url) } },
  }),
  gift_card: (p, money, store) => ({
    en: { subject: `${store}: your gift card`, lines: [`A gift card worth ${money(p.amountMinor)}.`, `Code: ${s(p.code)}`, p.message ? `“${s(p.message)}”` : ""] },
    ar: { subject: `${store}: بطاقة الهدية الخاصة بك`, lines: [`بطاقة هدية بقيمة ${money(p.amountMinor)}.`, `الرمز: ${s(p.code)}`, p.message ? `«${s(p.message)}»` : ""] },
    he: { subject: `${store}: כרטיס המתנה שלך`, lines: [`כרטיס מתנה בשווי ${money(p.amountMinor)}.`, `קוד: ${s(p.code)}`, p.message ? `"${s(p.message)}"` : ""] },
  }),
  return_update: (p, _m, store) => ({
    en: { subject: `${store}: return ${s(p.number)} – ${s(p.statusEn)}`, lines: [`Hello ${s(p.name)},`, `Your return request ${s(p.number)} is now: ${s(p.statusEn)}.`, s(p.note)] },
    ar: { subject: `${store}: الإرجاع ${s(p.number)} – ${s(p.statusAr)}`, lines: [`مرحباً ${s(p.name)}،`, `حالة طلب الإرجاع ${s(p.number)}: ${s(p.statusAr)}.`, s(p.note)] },
    he: { subject: `${store}: החזרה ${s(p.number)} – ${s(p.statusHe)}`, lines: [`שלום ${s(p.name)},`, `סטטוס בקשת ההחזרה ${s(p.number)}: ${s(p.statusHe)}.`, s(p.note)] },
  }),
  newsletter_confirm: (p, _m, store) => ({
    en: { subject: `${store}: confirm your subscription`, lines: ["Someone asked to receive deals and launches from us at this address. If it was not you, ignore this message and nothing changes.", "At most one email a week. Every email has a link to stop."], action: { label: "Confirm my subscription", url: s(p.url) } },
    ar: { subject: `${store}: أكّد اشتراكك`, lines: ["طلب أحدهم تلقي العروض والإصدارات منا على هذا العنوان. إن لم تكن أنت، تجاهل هذه الرسالة ولن يتغيّر شيء.", "رسالة واحدة أسبوعياً كحد أقصى، وفي كل رسالة رابط للإيقاف."], action: { label: "أكّد اشتراكي", url: s(p.url) } },
    he: { subject: `${store}: אישור ההרשמה`, lines: ["התבקשה הרשמה לקבלת מבצעים והשקות לכתובת הזו. אם לא ביקשת, אפשר להתעלם מההודעה ושום דבר לא ישתנה.", "לכל היותר מייל אחד בשבוע, ובכל מייל יש קישור להפסקה."], action: { label: "אישור ההרשמה", url: s(p.url) } },
  }),
  campaign: (p) => ({
    en: { subject: s(p.subject), lines: [s(p.body), `Unsubscribe: ${s(p.unsubscribeUrl)}`], action: p.url ? { label: s(p.cta) || "Open", url: s(p.url) } : undefined },
    ar: { subject: s(p.subject), lines: [s(p.body), `إلغاء الاشتراك: ${s(p.unsubscribeUrl)}`], action: p.url ? { label: s(p.cta) || "فتح", url: s(p.url) } : undefined },
    he: { subject: s(p.subject), lines: [s(p.body), `הסרה מרשימת התפוצה: ${s(p.unsubscribeUrl)}`], action: p.url ? { label: s(p.cta) || "פתיחה", url: s(p.url) } : undefined },
  }),
  staff_new_order: (p, money, store) => ({
    en: { subject: `${store}: new paid order ${s(p.number)}`, lines: [`${s(p.name)} paid ${money(p.totalMinor)} (${s(p.items)} items, ${p.pickup ? "pickup" : "delivery"}).`], action: { label: "Open in admin", url: s(p.url) } },
    ar: { subject: `${store}: طلب مدفوع جديد ${s(p.number)}`, lines: [`${s(p.name)} دفع ${money(p.totalMinor)} (${s(p.items)} منتجات، ${p.pickup ? "استلام" : "توصيل"}).`], action: { label: "فتح في الإدارة", url: s(p.url) } },
    he: { subject: `${store}: הזמנה חדשה ששולמה ${s(p.number)}`, lines: [`${s(p.name)} שילם/ה ${money(p.totalMinor)} (${s(p.items)} פריטים, ${p.pickup ? "איסוף" : "משלוח"}).`], action: { label: "פתיחה בניהול", url: s(p.url) } },
  }),
  staff_low_stock: (p, _m, store) => ({
    en: { subject: `${store}: low stock`, lines: [`${s(p.count)} items are at or below their reorder point.`, s(p.list)], action: { label: "Open purchasing", url: s(p.url) } },
    ar: { subject: `${store}: مخزون منخفض`, lines: [`${s(p.count)} منتجات وصلت إلى حد إعادة الطلب أو أقل.`, s(p.list)], action: { label: "فتح المشتريات", url: s(p.url) } },
    he: { subject: `${store}: מלאי נמוך`, lines: [`${s(p.count)} פריטים בנקודת ההזמנה מחדש או מתחתיה.`, s(p.list)], action: { label: "פתיחת רכש", url: s(p.url) } },
  }),
} satisfies Record<string, Builder>;

export type TemplateName = keyof typeof TEMPLATES;
export const TEMPLATE_NAMES = Object.keys(TEMPLATES) as TemplateName[];

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function render(name: TemplateName, localeIn: string, payload: P, storeName: string) {
  const locale: Locale = isLocale(localeIn) ? localeIn : "ar";
  const money = (minor: unknown) => formatMoney(Number(minor) || 0, "ILS", locale);
  const t = (TEMPLATES[name] as Builder)(payload, money, storeName)[locale];
  const lines = t.lines.filter(Boolean);
  const text = [...lines, t.action ? `${t.action.label}: ${t.action.url}` : ""].filter(Boolean).join("\n");
  const dir = locale === "en" ? "ltr" : "rtl";
  const html = `<!doctype html><html lang="${locale}" dir="${dir}"><body style="margin:0;background:#0d0f14;padding:24px;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" style="max-width:560px;margin:auto;background:#ffffff;border-radius:14px;padding:28px;color:#11131a;text-align:${dir === "rtl" ? "right" : "left"}">
<tr><td style="font-size:13px;letter-spacing:.2em;text-transform:uppercase;color:#5a6172;padding-bottom:16px">${esc(storeName)}</td></tr>
${lines.map((l) => `<tr><td style="font-size:16px;line-height:1.6;padding:4px 0">${esc(l)}</td></tr>`).join("")}
${t.action ? `<tr><td style="padding-top:20px"><a href="${esc(t.action.url)}" style="display:inline-block;background:#11131a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:bold">${esc(t.action.label)}</a></td></tr>` : ""}
</table></body></html>`;
  return { subject: t.subject, text, html };
}
