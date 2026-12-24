import { formatMoney, pickText, type LocalizedText } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { HttpError } from "../../lib/errors";
import { getSetting } from "../../lib/settings";
import type { InvoiceLine } from "./service";

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * A printable invoice in Hebrew (the language of record) with English captions. When Morning issues
 * the legal document, this page links to it and says so.
 */
export async function invoiceHtml(svc: Services, invoiceId: string) {
  const inv = await svc.db.invoice.findUnique({ where: { id: invoiceId }, include: { order: { select: { number: true } }, posSale: { select: { number: true } } } });
  if (!inv) throw new HttpError(404, "not_found", "Invoice not found");
  const store = await getSetting(svc.db, "store");
  const money = (m: number) => formatMoney(m, "ILS", "he");
  const lines = inv.lines as unknown as InvoiceLine[];
  const title = inv.type === "CREDIT_NOTE" ? "חשבונית זיכוי · Credit note" : "חשבונית מס / קבלה · Tax invoice / receipt";
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>${esc(inv.number)}</title>
<meta name="robots" content="noindex"><style>
body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:32px;max-width:820px}h1{font-size:20px;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:18px}
th,td{padding:8px;border-bottom:1px solid #ddd;text-align:right;font-size:14px}th{background:#f4f4f6}.num{font-variant-numeric:tabular-nums;white-space:nowrap}
.meta{display:flex;justify-content:space-between;gap:24px;margin-top:12px;font-size:14px;line-height:1.6}.tot td{border:0;font-weight:bold}.note{margin-top:24px;font-size:12px;color:#555}
@media print{button{display:none}body{margin:0}}</style></head><body>
<button onclick="print()">הדפסה · Print</button>
<h1>${esc(title)} ${esc(inv.number)}</h1>
<div class="meta"><div><strong>${esc(store.legalName || pickText(store.name as LocalizedText, "he"))}</strong><br>${store.companyNumber ? `ע.מ / ח.פ ${esc(store.companyNumber)}<br>` : ""}${esc(store.phone ?? "")} ${esc(store.email ?? "")}</div>
<div>תאריך · Date: ${esc(inv.issuedAt.toISOString().slice(0, 10))}<br>${inv.order ? `הזמנה · Order: ${esc(inv.order.number)}<br>` : ""}${inv.posSale ? `קופה · Sale: ${esc(inv.posSale.number)}<br>` : ""}לקוח · Customer: ${esc(inv.customerName)}${inv.customerCompanyNumber ? `<br>ח.פ · Company no.: ${esc(inv.customerCompanyNumber)}` : ""}${inv.allocationNumber ? `<br>מספר הקצאה · Allocation no.: ${esc(inv.allocationNumber)}` : ""}</div></div>
<table><thead><tr><th>פריט · Item</th><th>מק"ט · SKU</th><th>כמות · Qty</th><th>מחיר · Price</th><th>הנחה · Discount</th><th>סה"כ · Total</th></tr></thead><tbody>
${lines.map((l) => `<tr><td>${esc(l.name)}</td><td>${esc(l.sku)}</td><td class="num">${l.quantity}</td><td class="num">${money(l.unitMinor)}</td><td class="num">${l.discountMinor ? money(l.discountMinor) : ""}</td><td class="num">${money(l.totalMinor)}</td></tr>`).join("")}
</tbody><tbody class="tot"><tr><td colspan="5">סה"כ לפני מע"מ · Before VAT</td><td class="num">${money(inv.netMinor)}</td></tr>
<tr><td colspan="5">מע"מ ${inv.vatPercent}% · VAT</td><td class="num">${money(inv.vatMinor)}</td></tr>
<tr><td colspan="5">סה"כ לתשלום · Total</td><td class="num">${money(inv.totalMinor)}</td></tr></tbody></table>
<p class="note">${inv.providerUrl ? `המסמך החוקי הופק במערכת Morning: <a href="${esc(inv.providerUrl)}">פתיחה</a> · The legal document was issued in Morning.` : "מסמך שהופק במערכת החנות. · Issued by the store system."}${inv.allocationStatus === "REQUIRED" ? " נדרש מספר הקצאה מרשות המסים. · An allocation number is required." : ""}</p>
</body></html>`;
}
