import { z } from "zod";
import { localizedText } from "./locales";

/**
 * Store settings edited in the admin. Each key has a schema with safe defaults, so a fresh store
 * runs before anyone fills them in. Figures that depend on the owner's business (VAT, return
 * window, loyalty rates) start at the stated defaults and are listed in the launch checklist.
 */
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/**
 * The storefront is set in one family per script (Archivo, Noto Kufi Arabic / Noto Sans Arabic,
 * Noto Sans Hebrew), all with a width axis: the setting chooses how wide headlines are drawn.
 */
export const FONT_CHOICES = {
  display: ["wide", "regular", "condensed"] as const,
  body: ["standard"] as const,
};

export const SETTING_SCHEMAS = {
  store: z.object({
    name: localizedText(80).default({ en: "Orbyte", ar: "أوربايت", he: "אורבייט" }),
    tagline: localizedText(160).default({
      en: "Technology, tested and explained.",
      ar: "تقنية مُجرَّبة ومشروحة.",
      he: "טכנולוגיה, בדוקה ומוסברת.",
    }),
    legalName: z.string().max(120).default(""),
    /** Company number (ח.פ.) or licensed dealer number (עוסק מורשה). */
    companyNumber: z.string().max(20).default(""),
    email: z.string().max(120).default(""),
    phone: z.string().max(30).default(""),
    whatsapp: z.string().max(30).default(""),
    /** Shown as a ribbon while the catalogue holds demonstration data. */
    demoBanner: z.boolean().default(true),
  }),
  tax: z.object({
    /** Israeli VAT. 18% since 1 January 2025; change it here if the rate changes. */
    vatPercent: z.number().min(0).max(50).default(18),
  }),
  checkout: z.object({
    guestCheckout: z.boolean().default(true),
    pickup: z.boolean().default(true),
    delivery: z.boolean().default(true),
    /** Minutes stock stays held for an unpaid order. */
    holdMinutes: z.number().int().min(5).max(240).default(30),
    /** Days a customer may return an item (consumer law sets the minimum; the owner may give more). */
    returnDays: z.number().int().min(0).max(365).default(14),
    minOrderMinor: z.number().int().min(0).default(0),
    /** Most card instalments (תשלומים) offered on the payment page; 1 = none. Must match the terminal's terms. */
    maxInstallments: z.number().int().min(1).max(36).default(1),
    /** Abandoned-cart reminder after this many hours (0 = off). Only to customers who opted in. */
    cartReminderHours: z.number().int().min(0).max(168).default(4),
  }),
  loyalty: z.object({
    enabled: z.boolean().default(true),
    /** Points earned for each whole shekel paid. */
    pointsPerShekel: z.number().min(0).max(100).default(1),
    /** Value of one point when redeemed, in agorot. */
    pointValueMinor: z.number().int().min(0).max(1000).default(5),
    minRedeemPoints: z.number().int().min(0).default(200),
    /** Most of an order that points may pay, in percent. */
    maxRedeemPercent: z.number().int().min(0).max(100).default(30),
    expiryMonths: z.number().int().min(0).max(120).default(24),
  }),
  pos: z.object({
    /** Largest discount a cashier may give without the price-override permission, in percent. */
    maxDiscountPercent: z.number().int().min(0).max(100).default(10),
    /** Cash change rounded to 10 agorot (1 and 5 agorot coins are no longer in use). */
    cashRounding: z.boolean().default(true),
    /** Sales recorded offline are accepted this many hours after they were made. */
    offlineHours: z.number().int().min(1).max(168).default(72),
    receiptFooter: localizedText(300).default({
      en: "Keep this receipt for returns and warranty.",
      ar: "احتفظ بهذا الإيصال للإرجاع والكفالة.",
      he: "יש לשמור קבלה זו להחזרות ולאחריות.",
    }),
  }),
  theme: z.object({
    /** "system" follows each visitor's light or dark setting; visitors can still switch. */
    mode: z.enum(["dark", "light", "system"]).default("system"),
    /** The one accent: main buttons, focus rings and measurement markers. */
    accent: hex.default("#E9B714"),
    /** Links and information. */
    accent2: hex.default("#505BA6"),
    fontDisplay: z.enum(FONT_CHOICES.display).default("wide"),
    fontBody: z.enum(FONT_CHOICES.body).default("standard"),
    radius: z.enum(["sharp", "soft", "round"]).default("soft"),
    motion: z.enum(["full", "calm"]).default("full"),
  }),
  invoices: z.object({
    /** "none" keeps invoices in this system only; "morning" also issues them through Morning (Green Invoice). */
    provider: z.enum(["none", "morning"]).default("none"),
    /**
     * Invoices to businesses above this amount (before VAT) need an allocation number from the
     * Tax Authority. The threshold steps down over time: confirm the current figure with the accountant.
     */
    allocationThresholdMinor: z.number().int().min(0).default(500_000),
  }),
  repairs: z.object({
    diagnosisFeeMinor: z.number().int().min(0).default(0),
    quoteValidDays: z.number().int().min(1).max(90).default(14),
    /** Warranty on the work itself, in days. */
    repairWarrantyDays: z.number().int().min(0).max(730).default(90),
    /** Days a ready device is kept before reminders escalate. */
    storageDays: z.number().int().min(1).max(365).default(60),
  }),
  notifications: z.object({
    ownerEmail: z.string().max(120).default(""),
    lowStockAlerts: z.boolean().default(true),
    newOrderAlerts: z.boolean().default(true),
  }),
};

export type SettingKey = keyof typeof SETTING_SCHEMAS;
export type SettingValue<K extends SettingKey> = z.infer<(typeof SETTING_SCHEMAS)[K]>;
export const SETTING_KEYS = Object.keys(SETTING_SCHEMAS) as SettingKey[];

export function isSettingKey(v: unknown): v is SettingKey {
  return typeof v === "string" && v in SETTING_SCHEMAS;
}

export function settingDefaults<K extends SettingKey>(key: K): SettingValue<K> {
  return SETTING_SCHEMAS[key].parse({}) as SettingValue<K>;
}
