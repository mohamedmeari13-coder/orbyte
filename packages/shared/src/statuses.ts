import type { LocalizedText } from "./locales";

/**
 * Status machines for orders, repairs, purchase orders, transfers and returns: the allowed next
 * steps and the words shown for each status. The API refuses any move not listed here.
 */
const L = (en: string, ar: string, he: string): LocalizedText => ({ en, ar, he });

export const ORDER_STATUSES = ["PENDING_PAYMENT", "PAID", "PROCESSING", "READY_FOR_PICKUP", "SHIPPED", "DELIVERED", "COMPLETED", "CANCELLED", "REFUNDED"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_FLOW: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING_PAYMENT: ["PAID", "CANCELLED"],
  PAID: ["PROCESSING", "READY_FOR_PICKUP", "SHIPPED", "CANCELLED", "REFUNDED"],
  PROCESSING: ["READY_FOR_PICKUP", "SHIPPED", "CANCELLED", "REFUNDED"],
  READY_FOR_PICKUP: ["COMPLETED", "CANCELLED", "REFUNDED"],
  SHIPPED: ["DELIVERED", "REFUNDED"],
  DELIVERED: ["COMPLETED", "REFUNDED"],
  COMPLETED: ["REFUNDED"],
  CANCELLED: [],
  REFUNDED: [],
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, LocalizedText> = {
  PENDING_PAYMENT: L("Awaiting payment", "بانتظار الدفع", "ממתין לתשלום"),
  PAID: L("Paid", "مدفوع", "שולם"),
  PROCESSING: L("Being prepared", "قيد التجهيز", "בהכנה"),
  READY_FOR_PICKUP: L("Ready for pickup", "جاهز للاستلام", "מוכן לאיסוף"),
  SHIPPED: L("On its way", "في الطريق", "בדרך"),
  DELIVERED: L("Delivered", "تم التوصيل", "נמסר"),
  COMPLETED: L("Completed", "مكتمل", "הושלם"),
  CANCELLED: L("Cancelled", "ملغى", "בוטל"),
  REFUNDED: L("Refunded", "مُسترد", "זוכה"),
};

export const REPAIR_STATUSES = [
  "RECEIVED",
  "DIAGNOSING",
  "AWAITING_APPROVAL",
  "APPROVED",
  "WAITING_PARTS",
  "IN_REPAIR",
  "TESTING",
  "READY",
  "COLLECTED",
  "DECLINED",
  "CANCELLED",
] as const;
export type RepairStatus = (typeof REPAIR_STATUSES)[number];

export const REPAIR_FLOW: Record<RepairStatus, readonly RepairStatus[]> = {
  RECEIVED: ["DIAGNOSING", "CANCELLED"],
  DIAGNOSING: ["AWAITING_APPROVAL", "IN_REPAIR", "WAITING_PARTS", "READY", "CANCELLED"],
  AWAITING_APPROVAL: ["APPROVED", "DECLINED", "CANCELLED"],
  APPROVED: ["WAITING_PARTS", "IN_REPAIR"],
  WAITING_PARTS: ["IN_REPAIR", "CANCELLED"],
  IN_REPAIR: ["TESTING", "WAITING_PARTS"],
  TESTING: ["READY", "IN_REPAIR"],
  READY: ["COLLECTED"],
  DECLINED: ["READY"],
  COLLECTED: [],
  CANCELLED: ["READY"],
};

export const REPAIR_STATUS_LABELS: Record<RepairStatus, LocalizedText> = {
  RECEIVED: L("Received", "تم الاستلام", "התקבל"),
  DIAGNOSING: L("Being diagnosed", "قيد الفحص", "באבחון"),
  AWAITING_APPROVAL: L("Waiting for your approval", "بانتظار موافقتك", "ממתין לאישורך"),
  APPROVED: L("Approved", "تمت الموافقة", "אושר"),
  WAITING_PARTS: L("Waiting for parts", "بانتظار القطع", "ממתין לחלקים"),
  IN_REPAIR: L("Being repaired", "قيد التصليح", "בתיקון"),
  TESTING: L("Final testing", "الفحص النهائي", "בדיקה סופית"),
  READY: L("Ready for collection", "جاهز للاستلام", "מוכן לאיסוף"),
  COLLECTED: L("Collected", "تم التسليم", "נאסף"),
  DECLINED: L("Quote declined", "رُفض العرض", "ההצעה נדחתה"),
  CANCELLED: L("Cancelled", "ملغى", "בוטל"),
};

/** Steps shown on the customer's repair timeline, in order. */
export const REPAIR_TIMELINE: readonly RepairStatus[] = ["RECEIVED", "DIAGNOSING", "AWAITING_APPROVAL", "IN_REPAIR", "TESTING", "READY", "COLLECTED"];

export const PO_STATUSES = ["DRAFT", "ORDERED", "PARTIAL", "RECEIVED", "CANCELLED"] as const;
export type PoStatus = (typeof PO_STATUSES)[number];

export const TRANSFER_STATUSES = ["DRAFT", "IN_TRANSIT", "RECEIVED", "CANCELLED"] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

export const RETURN_STATUSES = ["REQUESTED", "APPROVED", "RECEIVED", "REFUNDED", "EXCHANGED", "REJECTED"] as const;
export type ReturnStatus = (typeof RETURN_STATUSES)[number];

export const RETURN_FLOW: Record<ReturnStatus, readonly ReturnStatus[]> = {
  REQUESTED: ["APPROVED", "REJECTED"],
  APPROVED: ["RECEIVED", "REJECTED"],
  RECEIVED: ["REFUNDED", "EXCHANGED"],
  REFUNDED: [],
  EXCHANGED: [],
  REJECTED: [],
};

export const RETURN_STATUS_LABELS: Record<ReturnStatus, LocalizedText> = {
  REQUESTED: L("Requested", "تم الطلب", "התבקשה"),
  APPROVED: L("Approved: bring or send the item", "تمت الموافقة: أحضر المنتج أو أرسله", "אושרה: הביאו או שלחו את המוצר"),
  RECEIVED: L("Item received", "تم استلام المنتج", "המוצר התקבל"),
  REFUNDED: L("Refunded", "تم الاسترداد", "זוכה"),
  EXCHANGED: L("Exchanged", "تم الاستبدال", "הוחלף"),
  REJECTED: L("Not accepted", "مرفوض", "לא אושרה"),
};

export function canMove<S extends string>(flow: Record<S, readonly S[]>, from: S, to: S): boolean {
  return flow[from]?.includes(to) ?? false;
}
