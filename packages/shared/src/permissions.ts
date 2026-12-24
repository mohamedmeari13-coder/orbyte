import type { LocalizedText } from "./locales";

/**
 * Every permission a staff role can hold. Routes in the API declare the permission they need; the
 * admin and POS hide what a person cannot use. Roles are edited in the admin; the system roles
 * below are created by the seed and can be copied but not deleted.
 */
export const PERMISSION_GROUPS = {
  dashboard: ["dashboard.view", "analytics.view", "analytics.margins"],
  catalog: ["catalog.view", "catalog.edit", "catalog.publish", "prices.edit", "costs.view", "reviews.moderate"],
  inventory: ["inventory.view", "inventory.adjust", "inventory.transfer", "inventory.receive", "purchasing.manage", "suppliers.manage"],
  orders: ["orders.view", "orders.manage", "orders.refund", "returns.manage"],
  pos: ["pos.sell", "pos.discount", "pos.price_override", "pos.refund", "pos.void", "pos.shift", "pos.cash", "pos.reports"],
  repairs: ["repairs.view", "repairs.manage", "repairs.diagnose", "repairs.quote"],
  customers: ["customers.view", "customers.manage", "customers.export", "support.manage"],
  marketing: ["marketing.manage", "giftcards.manage", "loyalty.manage"],
  content: ["content.manage", "theme.manage"],
  finance: ["payments.view", "payments.manage", "invoices.manage"],
  admin: ["staff.manage", "roles.manage", "branches.manage", "settings.manage", "audit.view"],
} as const;

export type PermissionGroup = keyof typeof PERMISSION_GROUPS;
export type Permission = (typeof PERMISSION_GROUPS)[PermissionGroup][number];

export const PERMISSIONS: readonly Permission[] = Object.values(PERMISSION_GROUPS).flat() as Permission[];

export function isPermission(v: unknown): v is Permission {
  return typeof v === "string" && (PERMISSIONS as readonly string[]).includes(v);
}

const L = (en: string, ar: string, he: string): LocalizedText => ({ en, ar, he });

export const PERMISSION_LABELS: Record<Permission, LocalizedText> = {
  "dashboard.view": L("See the dashboard", "عرض لوحة المعلومات", "צפייה בלוח הבקרה"),
  "analytics.view": L("See sales reports", "عرض تقارير المبيعات", "צפייה בדוחות מכירות"),
  "analytics.margins": L("See profit margins", "عرض هوامش الربح", "צפייה ברווחיות"),
  "catalog.view": L("See products", "عرض المنتجات", "צפייה במוצרים"),
  "catalog.edit": L("Edit products", "تعديل المنتجات", "עריכת מוצרים"),
  "catalog.publish": L("Publish and hide products", "نشر المنتجات وإخفاؤها", "פרסום והסתרת מוצרים"),
  "prices.edit": L("Change prices", "تغيير الأسعار", "שינוי מחירים"),
  "costs.view": L("See cost prices", "عرض أسعار التكلفة", "צפייה במחירי עלות"),
  "reviews.moderate": L("Moderate reviews", "إدارة المراجعات", "ניהול ביקורות"),
  "inventory.view": L("See stock", "عرض المخزون", "צפייה במלאי"),
  "inventory.adjust": L("Adjust stock", "تعديل المخزون", "עדכון מלאי"),
  "inventory.transfer": L("Transfer stock between locations", "نقل المخزون بين المواقع", "העברת מלאי בין מיקומים"),
  "inventory.receive": L("Receive deliveries", "استلام البضاعة", "קבלת סחורה"),
  "purchasing.manage": L("Manage purchase orders", "إدارة أوامر الشراء", "ניהול הזמנות רכש"),
  "suppliers.manage": L("Manage suppliers", "إدارة الموردين", "ניהול ספקים"),
  "orders.view": L("See online orders", "عرض الطلبات", "צפייה בהזמנות"),
  "orders.manage": L("Handle online orders", "معالجة الطلبات", "טיפול בהזמנות"),
  "orders.refund": L("Refund online orders", "استرداد الطلبات", "זיכוי הזמנות"),
  "returns.manage": L("Handle returns", "معالجة المرتجعات", "טיפול בהחזרות"),
  "pos.sell": L("Sell at the till", "البيع في نقطة البيع", "מכירה בקופה"),
  "pos.discount": L("Give discounts at the till", "منح خصومات في نقطة البيع", "מתן הנחות בקופה"),
  "pos.price_override": L("Change a price at the till", "تغيير السعر في نقطة البيع", "שינוי מחיר בקופה"),
  "pos.refund": L("Refunds and exchanges at the till", "الاسترداد والاستبدال في نقطة البيع", "זיכויים והחלפות בקופה"),
  "pos.void": L("Cancel till sales", "إلغاء مبيعات نقطة البيع", "ביטול מכירות בקופה"),
  "pos.shift": L("Open and close the till", "فتح الصندوق وإغلاقه", "פתיחה וסגירה של הקופה"),
  "pos.cash": L("Cash in and out of the drawer", "إدخال وإخراج النقد من الدرج", "הכנסה והוצאה של מזומן מהמגירה"),
  "pos.reports": L("See till reports", "عرض تقارير نقطة البيع", "צפייה בדוחות קופה"),
  "repairs.view": L("See repairs", "عرض التصليحات", "צפייה בתיקונים"),
  "repairs.manage": L("Receive and hand back repairs", "استلام التصليحات وتسليمها", "קבלה ומסירה של תיקונים"),
  "repairs.diagnose": L("Diagnose and repair devices", "تشخيص الأجهزة وتصليحها", "אבחון ותיקון מכשירים"),
  "repairs.quote": L("Price repairs", "تسعير التصليحات", "תמחור תיקונים"),
  "customers.view": L("See customers", "عرض العملاء", "צפייה בלקוחות"),
  "customers.manage": L("Edit customers", "تعديل العملاء", "עריכת לקוחות"),
  "customers.export": L("Export customer lists", "تصدير قوائم العملاء", "ייצוא רשימות לקוחות"),
  "support.manage": L("Answer support tickets", "الرد على طلبات الدعم", "מענה לפניות תמיכה"),
  "marketing.manage": L("Promotions and campaigns", "العروض والحملات", "מבצעים וקמפיינים"),
  "giftcards.manage": L("Gift cards", "بطاقات الهدايا", "כרטיסי מתנה"),
  "loyalty.manage": L("Loyalty points", "نقاط الولاء", "נקודות מועדון"),
  "content.manage": L("Edit website content", "تعديل محتوى الموقع", "עריכת תוכן האתר"),
  "theme.manage": L("Change colours and fonts", "تغيير الألوان والخطوط", "שינוי צבעים וגופנים"),
  "payments.view": L("See payments", "عرض المدفوعات", "צפייה בתשלומים"),
  "payments.manage": L("Reconcile payments", "مطابقة المدفوعات", "התאמת תשלומים"),
  "invoices.manage": L("Issue invoices and credit notes", "إصدار الفواتير وإشعارات الدائن", "הפקת חשבוניות וזיכויים"),
  "staff.manage": L("Manage employees", "إدارة الموظفين", "ניהול עובדים"),
  "roles.manage": L("Manage roles", "إدارة الأدوار", "ניהול תפקידים"),
  "branches.manage": L("Manage branches", "إدارة الفروع", "ניהול סניפים"),
  "settings.manage": L("Store settings", "إعدادات المتجر", "הגדרות החנות"),
  "audit.view": L("See the activity log", "عرض سجل النشاط", "צפייה ביומן הפעילות"),
};

const all = PERMISSIONS;
const pick = (...groups: PermissionGroup[]) => groups.flatMap((g) => [...PERMISSION_GROUPS[g]]) as Permission[];

/** Roles created by the seed. The owner role always holds every permission. */
export const SYSTEM_ROLES: { key: string; name: LocalizedText; permissions: readonly Permission[] }[] = [
  { key: "owner", name: L("Owner", "المالك", "בעלים"), permissions: all },
  {
    key: "manager",
    name: L("Branch manager", "مدير الفرع", "מנהל סניף"),
    permissions: all.filter((p) => !["roles.manage", "settings.manage", "theme.manage", "payments.manage"].includes(p)),
  },
  {
    key: "cashier",
    name: L("Sales associate", "موظف مبيعات", "איש מכירות"),
    permissions: ["dashboard.view", "catalog.view", "inventory.view", "orders.view", "pos.sell", "pos.discount", "pos.shift", "pos.cash", "repairs.view", "repairs.manage", "customers.view", "customers.manage"],
  },
  {
    key: "technician",
    name: L("Technician", "فني", "טכנאי"),
    permissions: ["dashboard.view", "catalog.view", "inventory.view", "repairs.view", "repairs.manage", "repairs.diagnose", "repairs.quote", "customers.view"],
  },
  {
    key: "warehouse",
    name: L("Warehouse", "المستودع", "מחסן"),
    permissions: ["dashboard.view", "catalog.view", "costs.view", ...pick("inventory"), "orders.view", "orders.manage"],
  },
  {
    key: "support",
    name: L("Customer care", "خدمة العملاء", "שירות לקוחות"),
    permissions: ["dashboard.view", "catalog.view", "inventory.view", "orders.view", "orders.manage", "returns.manage", "repairs.view", ...pick("customers"), "reviews.moderate"],
  },
  {
    key: "marketing",
    name: L("Marketing", "التسويق", "שיווק"),
    permissions: ["dashboard.view", "analytics.view", "catalog.view", "catalog.edit", ...pick("marketing"), ...pick("content"), "customers.view", "customers.export", "reviews.moderate"],
  },
  {
    key: "accountant",
    name: L("Accountant", "المحاسب", "רואה חשבון"),
    permissions: ["dashboard.view", "analytics.view", "analytics.margins", "costs.view", "inventory.view", "orders.view", "pos.reports", ...pick("finance"), "audit.view"],
  },
];
