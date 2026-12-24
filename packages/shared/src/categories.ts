import type { LocalizedText } from "./locales";

/**
 * What kind of goods a category holds. The kind decides the specification template (which fields a
 * product has, which filters the listing shows, which columns the comparison uses), the product
 * page layout and the category's default look.
 */
export const CATEGORY_KINDS = [
  "PHONE",
  "TABLET",
  "LAPTOP",
  "DESKTOP",
  "GAMING_PC",
  "CPU",
  "GPU",
  "RAM",
  "MOTHERBOARD",
  "PSU",
  "COOLER",
  "PC_CASE",
  "STORAGE",
  "HEADPHONES",
  "SPEAKER",
  "WATCH",
  "CONSOLE",
  "GAMING_ACCESSORY",
  "MONITOR",
  "TV",
  "KEYBOARD",
  "MOUSE",
  "CHARGER",
  "CABLE",
  "POWER_BANK",
  "NETWORK",
  "SMART_HOME",
  "PHONE_CASE",
  "SCREEN_PROTECTOR",
  "SOFTWARE",
  "SPARE_PART",
  "GROUP",
  "REFURBISHED",
] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];

export function isCategoryKind(v: unknown): v is CategoryKind {
  return typeof v === "string" && (CATEGORY_KINDS as readonly string[]).includes(v);
}

/** Product page layouts. Each one is designed for how people judge that kind of product. */
export type PageLayout = "handheld" | "computer" | "audio" | "display" | "component" | "accessory";

export const LAYOUT_OF: Record<CategoryKind, PageLayout> = {
  PHONE: "handheld",
  TABLET: "handheld",
  WATCH: "handheld",
  LAPTOP: "computer",
  DESKTOP: "computer",
  GAMING_PC: "computer",
  CONSOLE: "computer",
  CPU: "component",
  GPU: "component",
  RAM: "component",
  MOTHERBOARD: "component",
  PSU: "component",
  COOLER: "component",
  PC_CASE: "component",
  STORAGE: "component",
  HEADPHONES: "audio",
  SPEAKER: "audio",
  MONITOR: "display",
  TV: "display",
  GAMING_ACCESSORY: "accessory",
  KEYBOARD: "accessory",
  MOUSE: "accessory",
  CHARGER: "accessory",
  CABLE: "accessory",
  POWER_BANK: "accessory",
  NETWORK: "accessory",
  SMART_HOME: "accessory",
  PHONE_CASE: "accessory",
  SCREEN_PROTECTOR: "accessory",
  SOFTWARE: "accessory",
  SPARE_PART: "accessory",
  GROUP: "accessory",
  REFURBISHED: "accessory",
};

/** The 3D model family drawn for a kind, when the product has no model of its own. */
export type ModelFamily = "phone" | "tablet" | "laptop" | "tower" | "gpu" | "headphones" | "earbuds" | "speaker" | "watch" | "monitor" | "console" | "chip" | "generic";

export const MODEL_OF: Partial<Record<CategoryKind, ModelFamily>> = {
  PHONE: "phone",
  TABLET: "tablet",
  WATCH: "watch",
  LAPTOP: "laptop",
  DESKTOP: "tower",
  GAMING_PC: "tower",
  PC_CASE: "tower",
  GPU: "gpu",
  CPU: "chip",
  HEADPHONES: "headphones",
  SPEAKER: "speaker",
  MONITOR: "monitor",
  TV: "monitor",
  CONSOLE: "console",
};

/** Materials the visual system can draw a category in. */
export const MATERIALS = ["titanium", "aluminium", "carbon", "copper", "glass", "circuit", "ceramic", "graphite"] as const;
export type Material = (typeof MATERIALS)[number];

/** A category's look: accent colour, the material its surfaces imitate, and the hero composition. */
export interface CategoryTheme {
  accent: string;
  /** The accent lightened, for text and lines on dark grounds. */
  glow: string;
  material: Material;
  /** Hero composition of the category page. */
  hero: "orbit" | "blueprint" | "stack" | "wave" | "grid" | "spotlight";
}

/**
 * Category colours are patches of the 24-patch colour-calibration chart used to test cameras and
 * screens (sRGB values); glow is the same patch lightened, for text on dark grounds.
 */
export const DEFAULT_THEMES: Record<CategoryKind, CategoryTheme> = {
  PHONE: { accent: "#505BA6", glow: "#9FA5CE", material: "titanium", hero: "orbit" },
  TABLET: { accent: "#627A9D", glow: "#A9B6C9", material: "aluminium", hero: "orbit" },
  WATCH: { accent: "#C15A63", glow: "#DDA4A9", material: "ceramic", hero: "orbit" },
  LAPTOP: { accent: "#7A7A79", glow: "#B6B6B5", material: "aluminium", hero: "blueprint" },
  DESKTOP: { accent: "#555555", glow: "#A2A2A2", material: "aluminium", hero: "stack" },
  GAMING_PC: { accent: "#5E3C6C", glow: "#A694AE", material: "carbon", hero: "stack" },
  CONSOLE: { accent: "#383D96", glow: "#9294C5", material: "graphite", hero: "spotlight" },
  GAMING_ACCESSORY: { accent: "#BB5695", glow: "#DAA2C5", material: "carbon", hero: "grid" },
  CPU: { accent: "#E0A32E", glow: "#EECC8C", material: "circuit", hero: "blueprint" },
  GPU: { accent: "#469449", glow: "#99C49B", material: "circuit", hero: "blueprint" },
  RAM: { accent: "#67BDAA", glow: "#ABDBD0", material: "circuit", hero: "blueprint" },
  MOTHERBOARD: { accent: "#576C43", glow: "#A3AE98", material: "circuit", hero: "blueprint" },
  PSU: { accent: "#D67E2C", glow: "#E8B88B", material: "graphite", hero: "blueprint" },
  COOLER: { accent: "#8580B1", glow: "#BCB9D4", material: "aluminium", hero: "blueprint" },
  PC_CASE: { accent: "#343434", glow: "#8F8F8F", material: "glass", hero: "stack" },
  STORAGE: { accent: "#AF363C", glow: "#D39094", material: "graphite", hero: "blueprint" },
  HEADPHONES: { accent: "#735244", glow: "#B2A098", material: "copper", hero: "wave" },
  SPEAKER: { accent: "#C29682", glow: "#DDC5BA", material: "copper", hero: "wave" },
  MONITOR: { accent: "#0885A1", glow: "#77BCCB", material: "glass", hero: "spotlight" },
  TV: { accent: "#0885A1", glow: "#77BCCB", material: "glass", hero: "spotlight" },
  KEYBOARD: { accent: "#A0A0A0", glow: "#CBCBCB", material: "graphite", hero: "grid" },
  MOUSE: { accent: "#A0A0A0", glow: "#CBCBCB", material: "graphite", hero: "grid" },
  CHARGER: { accent: "#E7C71F", glow: "#F2E084", material: "ceramic", hero: "grid" },
  CABLE: { accent: "#E7C71F", glow: "#F2E084", material: "ceramic", hero: "grid" },
  POWER_BANK: { accent: "#E7C71F", glow: "#F2E084", material: "ceramic", hero: "grid" },
  NETWORK: { accent: "#9DBC40", glow: "#C9DA96", material: "ceramic", hero: "wave" },
  SMART_HOME: { accent: "#C29682", glow: "#DDC5BA", material: "ceramic", hero: "wave" },
  PHONE_CASE: { accent: "#8580B1", glow: "#BCB9D4", material: "glass", hero: "grid" },
  SCREEN_PROTECTOR: { accent: "#8580B1", glow: "#BCB9D4", material: "glass", hero: "grid" },
  SOFTWARE: { accent: "#C8C8C8", glow: "#E1E1E1", material: "glass", hero: "grid" },
  SPARE_PART: { accent: "#555555", glow: "#A2A2A2", material: "circuit", hero: "grid" },
  GROUP: { accent: "#7A7A79", glow: "#B6B6B5", material: "titanium", hero: "orbit" },
  REFURBISHED: { accent: "#469449", glow: "#99C49B", material: "aluminium", hero: "grid" },
};

/** Kinds whose products can be placed in a PC build, and the builder slot each one fills. */
export const BUILD_SLOTS = ["cpu", "motherboard", "gpu", "ram", "storage", "psu", "cooler", "case", "os", "accessory"] as const;
export type BuildSlot = (typeof BUILD_SLOTS)[number];

export const SLOT_KIND: Record<Exclude<BuildSlot, "accessory">, CategoryKind> = {
  cpu: "CPU",
  motherboard: "MOTHERBOARD",
  gpu: "GPU",
  ram: "RAM",
  storage: "STORAGE",
  psu: "PSU",
  cooler: "COOLER",
  case: "PC_CASE",
  os: "SOFTWARE",
};

/** Slots that take several parts (two drives, accessories); the rest take one. */
export const MULTI_SLOTS: ReadonlySet<BuildSlot> = new Set<BuildSlot>(["storage", "accessory"]);

export const SLOT_LABELS: Record<BuildSlot, LocalizedText> = {
  cpu: { en: "Processor", ar: "المعالج", he: "מעבד" },
  motherboard: { en: "Motherboard", ar: "اللوحة الأم", he: "לוח אם" },
  gpu: { en: "Graphics card", ar: "بطاقة الرسومات", he: "כרטיס מסך" },
  ram: { en: "Memory (RAM)", ar: "الذاكرة (RAM)", he: "זיכרון (RAM)" },
  storage: { en: "Storage", ar: "التخزين", he: "אחסון" },
  psu: { en: "Power supply", ar: "مزوّد الطاقة", he: "ספק כוח" },
  cooler: { en: "CPU cooler", ar: "مبرّد المعالج", he: "קירור מעבד" },
  case: { en: "Case", ar: "الصندوق (الكيس)", he: "מארז" },
  os: { en: "Operating system", ar: "نظام التشغيل", he: "מערכת הפעלה" },
  accessory: { en: "Accessories", ar: "الإكسسوارات", he: "אביזרים" },
};

/** Conditions a unit can be sold in. Refurbished grades are explained on the product page. */
export const CONDITIONS = ["NEW", "OPEN_BOX", "REFURBISHED_A", "REFURBISHED_B", "REFURBISHED_C"] as const;
export type Condition = (typeof CONDITIONS)[number];

export const CONDITION_LABELS: Record<Condition, LocalizedText> = {
  NEW: { en: "New", ar: "جديد", he: "חדש" },
  OPEN_BOX: { en: "Open box", ar: "علبة مفتوحة", he: "אריזה פתוחה" },
  REFURBISHED_A: { en: "Refurbished, grade A", ar: "مجدَّد، درجة A", he: "מחודש, דרגה A" },
  REFURBISHED_B: { en: "Refurbished, grade B", ar: "مجدَّد، درجة B", he: "מחודש, דרגה B" },
  REFURBISHED_C: { en: "Refurbished, grade C", ar: "مجدَّد، درجة C", he: "מחודש, דרגה C" },
};

export const CONDITION_NOTES: Record<Condition, LocalizedText> = {
  NEW: { en: "Factory sealed.", ar: "مغلق من المصنع.", he: "באריזה מקורית סגורה." },
  OPEN_BOX: {
    en: "Opened and checked by our technicians; complete with all accessories.",
    ar: "فُتحت العلبة وفحصه فنيّونا؛ كامل مع جميع الملحقات.",
    he: "נפתח ונבדק על ידי הטכנאים שלנו; מגיע עם כל האביזרים.",
  },
  REFURBISHED_A: {
    en: "Like new: no visible marks at arm's length. Tested and reset.",
    ar: "كالجديد: لا علامات ظاهرة عن بُعد ذراع. مفحوص ومُعاد ضبطه.",
    he: "כמו חדש: ללא סימנים נראים ממרחק יד. נבדק ואופס.",
  },
  REFURBISHED_B: {
    en: "Light signs of use on the body; screen without scratches. Tested and reset.",
    ar: "آثار استخدام خفيفة على الهيكل؛ الشاشة بلا خدوش. مفحوص ومُعاد ضبطه.",
    he: "סימני שימוש קלים בגוף; מסך ללא שריטות. נבדק ואופס.",
  },
  REFURBISHED_C: {
    en: "Visible signs of use; fully working. Tested and reset.",
    ar: "آثار استخدام واضحة؛ يعمل بالكامل. مفحوص ومُعاد ضبطه.",
    he: "סימני שימוש נראים; תקין לחלוטין. נבדק ואופס.",
  },
};

export function isRefurbished(c: Condition): boolean {
  return c !== "NEW";
}
