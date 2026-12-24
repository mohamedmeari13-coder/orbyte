import type { LocalizedText, Permission } from "@orbyte/shared";
import { L } from "./i18n";

export interface NavItem {
  href: string;
  label: LocalizedText;
  perms: Permission[];
}
export interface NavGroup {
  label: LocalizedText;
  items: NavItem[];
}

/** The admin's sections. Each shows only to staff holding one of its permissions. */
export const NAV: NavGroup[] = [
  {
    label: L("Today", "اليوم", "היום"),
    items: [
      { href: "/", label: L("Dashboard", "لوحة المعلومات", "לוח בקרה"), perms: ["dashboard.view"] },
      { href: "/till", label: L("Till", "نقطة البيع", "קופה"), perms: ["pos.sell"] },
    ],
  },
  {
    label: L("Sales", "المبيعات", "מכירות"),
    items: [
      { href: "/orders", label: L("Online orders", "الطلبات", "הזמנות"), perms: ["orders.view"] },
      { href: "/returns", label: L("Returns", "المرتجعات", "החזרות"), perms: ["orders.view", "pos.refund"] },
      { href: "/till-sales", label: L("Till sales", "مبيعات الصندوق", "מכירות קופה"), perms: ["pos.reports", "pos.void"] },
      { href: "/payments", label: L("Payments", "المدفوعات", "תשלומים"), perms: ["payments.view"] },
      { href: "/invoices", label: L("Invoices", "الفواتير", "חשבוניות"), perms: ["payments.view", "orders.view"] },
    ],
  },
  {
    label: L("Service", "الخدمة", "שירות"),
    items: [
      { href: "/repairs", label: L("Repairs", "التصليحات", "תיקונים"), perms: ["repairs.view"] },
      { href: "/customers", label: L("Customers", "العملاء", "לקוחות"), perms: ["customers.view"] },
      { href: "/tickets", label: L("Messages", "الرسائل", "פניות"), perms: ["support.manage"] },
    ],
  },
  {
    label: L("Catalogue and stock", "الكتالوج والمخزون", "קטלוג ומלאי"),
    items: [
      { href: "/products", label: L("Products", "المنتجات", "מוצרים"), perms: ["catalog.view"] },
      { href: "/inventory", label: L("Stock", "المخزون", "מלאי"), perms: ["inventory.view"] },
      { href: "/transfers", label: L("Transfers", "التحويلات", "העברות"), perms: ["inventory.transfer"] },
      { href: "/purchase-orders", label: L("Purchase orders", "أوامر الشراء", "הזמנות רכש"), perms: ["purchasing.manage"] },
      { href: "/suppliers", label: L("Suppliers", "الموردون", "ספקים"), perms: ["suppliers.manage"] },
      { href: "/serials", label: L("IMEI and serials", "IMEI والأرقام التسلسلية", "IMEI ומספרים סידוריים"), perms: ["inventory.view", "repairs.view"] },
      { href: "/categories", label: L("Categories and brands", "الفئات والعلامات", "קטגוריות ומותגים"), perms: ["catalog.edit"] },
      { href: "/reviews", label: L("Reviews", "المراجعات", "ביקורות"), perms: ["reviews.moderate"] },
    ],
  },
  {
    label: L("Marketing", "التسويق", "שיווק"),
    items: [
      { href: "/promotions", label: L("Promotions", "العروض", "מבצעים"), perms: ["marketing.manage"] },
      { href: "/flash-sales", label: L("Flash sales", "العروض الخاطفة", "מבצעי בזק"), perms: ["marketing.manage"] },
      { href: "/bundles", label: L("Bundles", "الباقات", "חבילות"), perms: ["marketing.manage"] },
      { href: "/gift-cards", label: L("Gift cards", "بطاقات الهدايا", "כרטיסי מתנה"), perms: ["giftcards.manage"] },
      { href: "/campaigns", label: L("Campaigns", "الحملات", "קמפיינים"), perms: ["marketing.manage"] },
      { href: "/segments", label: L("Customer groups", "مجموعات العملاء", "קבוצות לקוחות"), perms: ["marketing.manage"] },
    ],
  },
  {
    label: L("Website", "الموقع", "האתר"),
    items: [
      { href: "/home-page", label: L("Home page", "الصفحة الرئيسية", "דף הבית"), perms: ["content.manage"] },
      { href: "/banners", label: L("Banners", "اللافتات", "באנרים"), perms: ["content.manage"] },
      { href: "/pages", label: L("Information pages", "صفحات المعلومات", "דפי מידע"), perms: ["content.manage"] },
      { href: "/menus", label: L("Menus", "القوائم", "תפריטים"), perms: ["content.manage"] },
      { href: "/media", label: L("Pictures and files", "الصور والملفات", "תמונות וקבצים"), perms: ["content.manage", "catalog.edit"] },
    ],
  },
  {
    label: L("Reports", "التقارير", "דוחות"),
    items: [{ href: "/reports", label: L("Reports", "التقارير", "דוחות"), perms: ["analytics.view", "analytics.margins"] }],
  },
  {
    label: L("Store", "المتجر", "החנות"),
    items: [
      { href: "/branches", label: L("Branches and tills", "الفروع والصناديق", "סניפים וקופות"), perms: ["branches.manage"] },
      { href: "/delivery", label: L("Delivery", "التوصيل", "משלוחים"), perms: ["settings.manage"] },
      { href: "/staff", label: L("Staff and roles", "الموظفون والأدوار", "עובדים ותפקידים"), perms: ["staff.manage", "roles.manage"] },
      { href: "/settings", label: L("Settings", "الإعدادات", "הגדרות"), perms: ["settings.manage", "theme.manage"] },
      { href: "/activity", label: L("Activity log", "سجل النشاط", "יומן פעילות"), perms: ["audit.view"] },
      { href: "/messages-sent", label: L("Messages sent", "الرسائل المرسلة", "הודעות שנשלחו"), perms: ["settings.manage", "customers.view"] },
      { href: "/system", label: L("System health", "حالة النظام", "תקינות המערכת"), perms: ["settings.manage"] },
    ],
  },
];
