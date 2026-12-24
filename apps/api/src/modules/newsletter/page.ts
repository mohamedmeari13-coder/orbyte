import type { Response } from "express";
import type { Locale } from "@orbyte/shared";

/**
 * Small pages the API serves itself (from links in emails): confirm a subscription, unsubscribe.
 * They work without the storefront and carry their own strict security policy.
 */
const TEXT = {
  confirmAsk: { en: ["Confirm your subscription?", "Deals and launches by email, at most once a week. You can stop at any time."], ar: ["تأكيد الاشتراك؟", "عروض وإصدارات بالبريد، مرة أسبوعياً كحد أقصى. يمكنك الإيقاف في أي وقت."], he: ["לאשר את ההרשמה?", "מבצעים והשקות במייל, לכל היותר פעם בשבוע. אפשר להפסיק בכל עת."] },
  confirmButton: { en: ["Confirm", ""], ar: ["تأكيد", ""], he: ["אישור", ""] },
  confirmed: { en: ["You are subscribed", "Thank you. Every email has a link to stop."], ar: ["تم الاشتراك", "شكراً لك. في كل رسالة رابط للإيقاف."], he: ["ההרשמה אושרה", "תודה. בכל מייל יש קישור להפסקה."] },
  badLink: { en: ["This link has expired", "Sign up again from the store's home page."], ar: ["انتهت صلاحية الرابط", "اشترك من جديد من الصفحة الرئيسية للمتجر."], he: ["תוקף הקישור פג", "אפשר להירשם שוב מדף הבית של החנות."] },
  unsubAsk: { en: ["Stop marketing messages?", "You will still receive messages about your orders and repairs."], ar: ["إيقاف الرسائل التسويقية؟", "ستستمر رسائل طلباتك وتصليحاتك."], he: ["להפסיק הודעות שיווקיות?", "הודעות על הזמנות ותיקונים ימשיכו להגיע."] },
  unsubButton: { en: ["Unsubscribe", ""], ar: ["إلغاء الاشتراك", ""], he: ["הסרה", ""] },
  unsubDone: { en: ["You are unsubscribed", "You will not receive marketing messages from us any more. Messages about your orders and repairs continue."], ar: ["تم إلغاء الاشتراك", "لن تصلك منا رسائل تسويقية بعد الآن. تستمر رسائل طلباتك وتصليحاتك."], he: ["ההסרה בוצעה", "לא יישלחו אליך עוד הודעות שיווקיות. הודעות על הזמנות ותיקונים ימשיכו."] },
  unsubBad: { en: ["Link not found", "This unsubscribe link is not valid. You can change your preferences in your account."], ar: ["الرابط غير موجود", "رابط إلغاء الاشتراك غير صالح. يمكنك تغيير تفضيلاتك من حسابك."], he: ["הקישור לא נמצא", "קישור ההסרה לא תקין. אפשר לשנות העדפות בחשבון."] },
} as const;

export type PageKey = keyof typeof TEXT;

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function sendPage(res: Response, status: number, locale: Locale, key: PageKey, button?: PageKey) {
  const [title, text] = TEXT[key][locale];
  const form = button ? `<form method="post"><button type="submit">${esc(TEXT[button][locale][0])}</button></form>` : "";
  const dir = locale === "en" ? "ltr" : "rtl";
  const html = `<!doctype html><html lang="${locale}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>body{font:17px/1.55 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.5rem;color:#24282C;background:#E4E6E3}h1{font-size:1.5rem;line-height:1.25}button{font:inherit;font-weight:600;padding:.75rem 1.3rem;border-radius:10px;border:0;background:#E9B714;color:#24282C;cursor:pointer}button:focus-visible{outline:2px solid #24282C;outline-offset:3px}</style></head><body><h1>${esc(title)}</h1><p>${esc(text)}</p>${form}</body></html>`;
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  res.status(status).type("html").send(html);
}
