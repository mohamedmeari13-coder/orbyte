import type { CategoryKind, LocalizedText } from "@orbyte/shared";

/**
 * The demonstration catalogue. Every brand here is invented and marked as demo; the figures follow
 * real industry standards (sockets, memory generations, form factors, connectors) so the filters, the
 * comparison table and the PC builder behave as they will with real products, but they describe no
 * real product. Prices are in shekels including VAT. Replace all of it with the store's real
 * products, entered from the manufacturers' own specification sheets.
 */
export const t = (en: string, ar: string, he: string): LocalizedText => ({ en, ar, he });

export interface SeedBrand {
  slug: string;
  name: string;
  description: LocalizedText;
  featured?: boolean;
}

export const BRANDS: SeedBrand[] = [
  { slug: "aurion", name: "Aurion", featured: true, description: t("Phones, tablets and watches (demo brand).", "هواتف وأجهزة لوحية وساعات (علامة تجريبية).", "טלפונים, טאבלטים ושעונים (מותג הדגמה).") },
  { slug: "veyra", name: "Veyra", description: t("Long-battery phones (demo brand).", "هواتف ببطارية تدوم طويلاً (علامة تجريبية).", "טלפונים עם סוללה ארוכה (מותג הדגמה).") },
  { slug: "kestrel", name: "Kestrel", featured: true, description: t("Laptops and desktops (demo brand).", "حواسيب محمولة ومكتبية (علامة تجريبية).", "מחשבים ניידים ונייחים (מותג הדגמה).") },
  { slug: "zentra", name: "Zentra", featured: true, description: t("Processors for AM4 and AM5 boards (demo brand).", "معالجات للوحات AM4 وAM5 (علامة تجريبية).", "מעבדים ללוחות AM4 ו־AM5 (מותג הדגמה).") },
  { slug: "helix", name: "Helix", description: t("Processors for LGA1700 and LGA1851 boards (demo brand).", "معالجات للوحات LGA1700 وLGA1851 (علامة تجريبية).", "מעבדים ללוחות LGA1700 ו־LGA1851 (מותג הדגמה).") },
  { slug: "novix", name: "Novix", featured: true, description: t("Graphics cards (demo brand).", "بطاقات رسومات (علامة تجريبية).", "כרטיסי מסך (מותג הדגמה).") },
  { slug: "ferro", name: "Ferro", description: t("Motherboards (demo brand).", "لوحات أم (علامة تجريبية).", "לוחות אם (מותג הדגמה).") },
  { slug: "memora", name: "Memora", description: t("Memory (demo brand).", "ذواكر (علامة تجريبية).", "זיכרונות (מותג הדגמה).") },
  { slug: "strato", name: "Strato", description: t("SSDs and hard drives (demo brand).", "أقراص SSD وأقراص صلبة (علامة تجريبية).", "כונני SSD וכוננים קשיחים (מותג הדגמה).") },
  { slug: "vantor", name: "Vantor", featured: true, description: t("Power supplies, cooling, cases and gaming PCs (demo brand).", "مزوّدات طاقة وتبريد وصناديق وحواسيب ألعاب (علامة تجريبية).", "ספקי כוח, קירור, מארזים ומחשבי גיימינג (מותג הדגמה).") },
  { slug: "echoform", name: "Echoform", featured: true, description: t("Headphones and speakers (demo brand).", "سماعات ومكبّرات صوت (علامة تجريبية).", "אוזניות ורמקולים (מותג הדגמה).") },
  { slug: "prismo", name: "Prismo", description: t("Monitors and TVs (demo brand).", "شاشات وتلفزيونات (علامة تجريبية).", "מסכים וטלוויזיות (מותג הדגמה).") },
  { slug: "tactis", name: "Tactis", description: t("Keyboards and mice (demo brand).", "لوحات مفاتيح وفأرات (علامة تجريبية).", "מקלדות ועכברים (מותג הדגמה).") },
  { slug: "joulo", name: "Joulo", description: t("Chargers, cables and power banks (demo brand).", "شواحن وكوابل وبطاريات متنقلة (علامة تجريبية).", "מטענים, כבלים וסוללות ניידות (מותג הדגמה).") },
  { slug: "meshly", name: "Meshly", description: t("Networking and smart home (demo brand).", "شبكات ومنزل ذكي (علامة تجريبية).", "רשתות ובית חכם (מותג הדגמה).") },
  { slug: "playforge", name: "Playforge", description: t("Consoles and controllers (demo brand).", "أجهزة ألعاب ووحدات تحكم (علامة تجريبية).", "קונסולות ושלטים (מותג הדגמה).") },
  { slug: "shieldline", name: "Shieldline", description: t("Cases and screen protection (demo brand).", "أغطية وحماية شاشات (علامة تجريبية).", "כיסויים ומגני מסך (מותג הדגמה).") },
  { slug: "clearsoft", name: "Clearsoft", description: t("Software (demo brand).", "برمجيات (علامة تجريبية).", "תוכנה (מותג הדגמה).") },
  { slug: "orbyte", name: "Orbyte Services", description: t("The store's own services.", "خدمات المتجر.", "שירותי החנות.") },
];

export interface SeedCategory {
  slug: string;
  kind: CategoryKind;
  parent?: string;
  name: LocalizedText;
  tagline?: LocalizedText;
  featured?: boolean;
  hidden?: boolean;
  /** A calibration-chart patch for a group category, so every top-level category has its own colour. */
  accent?: string;
}

export const CATEGORIES: SeedCategory[] = [
  { slug: "phones", kind: "PHONE", featured: true, name: t("Phones", "هواتف", "טלפונים"), tagline: t("Cameras, batteries and screens, compared honestly.", "كاميرات وبطاريات وشاشات، بمقارنة صادقة.", "מצלמות, סוללות ומסכים, בהשוואה כנה.") },
  { slug: "tablets", kind: "TABLET", name: t("Tablets", "أجهزة لوحية", "טאבלטים"), tagline: t("For drawing, reading and study.", "للرسم والقراءة والدراسة.", "לציור, לקריאה וללימודים.") },
  { slug: "wearables", kind: "WATCH", name: t("Watches & wearables", "ساعات وأجهزة قابلة للارتداء", "שעונים ולבישים"), tagline: t("Health sensors and long battery life.", "مستشعرات صحية وبطارية طويلة.", "חיישני בריאות וסוללה ארוכה.") },
  { slug: "computers", kind: "GROUP", featured: true, name: t("Computers", "حواسيب", "מחשבים"), tagline: t("Laptops, desktops and gaming PCs.", "لابتوبات وحواسيب مكتبية وحواسيب ألعاب.", "ניידים, נייחים ומחשבי גיימינג.") },
  { slug: "laptops", kind: "LAPTOP", parent: "computers", featured: true, name: t("Laptops", "لابتوبات", "מחשבים ניידים"), tagline: t("Thin, powerful or both.", "نحيفة أو قوية أو الاثنان معاً.", "דקים, חזקים או שניהם.") },
  { slug: "desktops", kind: "DESKTOP", parent: "computers", name: t("Desktops", "حواسيب مكتبية", "מחשבים נייחים"), tagline: t("Quiet machines for home and office.", "أجهزة هادئة للمنزل والمكتب.", "מחשבים שקטים לבית ולמשרד.") },
  { slug: "gaming-pcs", kind: "GAMING_PC", parent: "computers", featured: true, name: t("Gaming PCs", "حواسيب ألعاب", "מחשבי גיימינג"), tagline: t("Assembled and tested in our lab.", "مجمّعة ومُختبرة في مختبرنا.", "מורכבים ונבדקים במעבדה שלנו.") },
  { slug: "components", kind: "GROUP", accent: "#469449", featured: true, name: t("PC components", "قطع الحاسوب", "רכיבי מחשב"), tagline: t("Every part checked for compatibility.", "كل قطعة مفحوصة للتوافق.", "כל רכיב נבדק לתאימות.") },
  { slug: "cpus", kind: "CPU", parent: "components", name: t("Processors", "معالجات", "מעבדים") },
  { slug: "gpus", kind: "GPU", parent: "components", featured: true, name: t("Graphics cards", "بطاقات رسومات", "כרטיסי מסך") },
  { slug: "memory", kind: "RAM", parent: "components", name: t("Memory (RAM)", "ذاكرة RAM", "זיכרון RAM") },
  { slug: "motherboards", kind: "MOTHERBOARD", parent: "components", name: t("Motherboards", "لوحات أم", "לוחות אם") },
  { slug: "power-supplies", kind: "PSU", parent: "components", name: t("Power supplies", "مزوّدات طاقة", "ספקי כוח") },
  { slug: "cooling", kind: "COOLER", parent: "components", name: t("CPU cooling", "تبريد المعالج", "קירור מעבד") },
  { slug: "pc-cases", kind: "PC_CASE", parent: "components", name: t("Cases", "صناديق الحاسوب", "מארזים") },
  { slug: "storage", kind: "STORAGE", parent: "components", name: t("Storage", "وحدات تخزين", "אחסון") },
  { slug: "audio", kind: "GROUP", accent: "#735244", featured: true, name: t("Audio", "صوتيات", "אודיו"), tagline: t("Hear the difference before you buy.", "اسمع الفرق قبل أن تشتري.", "לשמוע את ההבדל לפני שקונים.") },
  { slug: "headphones", kind: "HEADPHONES", parent: "audio", name: t("Headphones & earbuds", "سماعات رأس وأذن", "אוזניות") },
  { slug: "speakers", kind: "SPEAKER", parent: "audio", name: t("Speakers & soundbars", "مكبّرات صوت وساوندبار", "רמקולים ומקרני קול") },
  { slug: "displays", kind: "GROUP", accent: "#0885A1", name: t("Monitors & TVs", "شاشات وتلفزيونات", "מסכים וטלוויזיות") },
  { slug: "monitors", kind: "MONITOR", parent: "displays", name: t("Monitors", "شاشات حاسوب", "מסכי מחשב") },
  { slug: "tvs", kind: "TV", parent: "displays", name: t("TVs", "تلفزيونات", "טלוויזיות") },
  { slug: "gaming", kind: "GROUP", accent: "#5E3C6C", name: t("Gaming", "ألعاب", "גיימינג") },
  { slug: "consoles", kind: "CONSOLE", parent: "gaming", name: t("Consoles", "أجهزة ألعاب", "קונסולות") },
  { slug: "gaming-accessories", kind: "GAMING_ACCESSORY", parent: "gaming", name: t("Controllers & accessories", "وحدات تحكم وإكسسوارات", "שלטים ואביזרים") },
  { slug: "accessories", kind: "GROUP", accent: "#E0A32E", name: t("Accessories", "إكسسوارات", "אביזרים") },
  { slug: "keyboards", kind: "KEYBOARD", parent: "accessories", name: t("Keyboards", "لوحات مفاتيح", "מקלדות") },
  { slug: "mice", kind: "MOUSE", parent: "accessories", name: t("Mice", "فأرات", "עכברים") },
  { slug: "chargers", kind: "CHARGER", parent: "accessories", name: t("Chargers", "شواحن", "מטענים") },
  { slug: "cables", kind: "CABLE", parent: "accessories", name: t("Cables", "كوابل", "כבלים") },
  { slug: "power-banks", kind: "POWER_BANK", parent: "accessories", name: t("Power banks", "بطاريات متنقلة", "סוללות ניידות") },
  { slug: "phone-cases", kind: "PHONE_CASE", parent: "accessories", name: t("Phone cases", "أغطية هواتف", "כיסויים לטלפון") },
  { slug: "screen-protectors", kind: "SCREEN_PROTECTOR", parent: "accessories", name: t("Screen protectors", "واقيات شاشة", "מגני מסך") },
  { slug: "networking", kind: "NETWORK", name: t("Networking", "شبكات", "רשתות"), tagline: t("Wi-Fi that reaches every room.", "واي فاي يصل إلى كل غرفة.", "Wi-Fi שמגיע לכל חדר.") },
  { slug: "smart-home", kind: "SMART_HOME", name: t("Smart home", "المنزل الذكي", "בית חכם") },
  { slug: "software", kind: "SOFTWARE", name: t("Software", "برمجيات", "תוכנה") },
  { slug: "refurbished", kind: "REFURBISHED", accent: "#576C43", featured: true, name: t("Refurbished", "مُجدَّد", "מחודש"), tagline: t("Tested in our lab, graded honestly, with warranty.", "مفحوص في مختبرنا ومصنّف بصدق ومع كفالة.", "נבדק במעבדה, מדורג בכנות, עם אחריות.") },
  { slug: "spare-parts", kind: "SPARE_PART", hidden: true, name: t("Spare parts", "قطع غيار", "חלקי חילוף") },
  { slug: "services", kind: "GROUP", hidden: true, name: t("Services", "خدمات", "שירותים") },
];

type Spec = Record<string, unknown>;
export interface SeedVariant {
  sku: string;
  options?: Record<string, string>;
  color?: string;
  price: number;
  compareAt?: number;
  cost: number;
  /** Units in stock in total (spread over the warehouse and the stores). */
  stock?: number;
  specs?: Spec;
}
export interface SeedProduct {
  slug: string;
  brand: string;
  category: string;
  name: string;
  tagline?: LocalizedText;
  condition?: "NEW" | "OPEN_BOX" | "REFURBISHED_A" | "REFURBISHED_B" | "REFURBISHED_C";
  serial?: "SERIAL" | "IMEI";
  warranty?: number;
  featured?: boolean;
  finish?: "titanium" | "aluminium" | "carbon" | "copper" | "glass" | "circuit" | "ceramic" | "graphite";
  specs: Spec;
  variants: SeedVariant[];
  stock?: number;
  accessories?: string[];
  internal?: boolean;
  service?: boolean;
  /** Days since the product was added (for "new" badges and sorting). */
  age?: number;
  faqs?: { q: LocalizedText; a: LocalizedText }[];
}

const colors = { graphite: "#2B2D31", glacier: "#D9E1E8", ember: "#B5562F", sage: "#8FA58B", midnight: "#1B2233", sand: "#D8CBB3", white: "#F2F2EF", black: "#111214", blue: "#3A5BA8", silver: "#C9CDD2", lime: "#C6FF3D" };
const ALL_SOCKETS = ["AM4", "AM5", "LGA1700", "LGA1851"];

/** Variants for each combination of the given axes. */
function grid(base: string, axes: { key: string; values: { label: string; code: string; color?: string; add?: number; specs?: Spec }[] }[], price: number, costRatio: number, stock: number): SeedVariant[] {
  let out: SeedVariant[] = [{ sku: base, options: {}, price, cost: 0, specs: {} }];
  for (const axis of axes) {
    out = out.flatMap((v) =>
      axis.values.map((val) => ({
        sku: `${v.sku}-${val.code}`,
        options: { ...v.options, [axis.key]: val.label },
        color: val.color ?? v.color,
        price: v.price + (val.add ?? 0),
        cost: 0,
        specs: { ...v.specs, ...val.specs },
      })),
    );
  }
  return out.map((v) => ({ ...v, cost: Math.round(v.price * costRatio), stock }));
}

const phoneFaq = [
  { q: t("Does it come with a charger?", "هل يأتي مع شاحن؟", "האם מגיע עם מטען?"), a: t("A USB-C cable is in the box; the charger is sold separately.", "يأتي كابل USB-C في العلبة، والشاحن يُباع منفصلاً.", "בקופסה יש כבל USB-C; המטען נמכר בנפרד.") },
  { q: t("Can I trade in my old phone?", "هل يمكنني استبدال هاتفي القديم؟", "אפשר להחליף את הטלפון הישן?"), a: t("Yes, in any of our stores: we check it and give you credit toward the new one.", "نعم، في أي من فروعنا: نفحصه ونعطيك رصيداً للجهاز الجديد.", "כן, בכל אחד מהסניפים: נבדוק אותו ונזכה אתכם על חשבון החדש.") },
];

export const PRODUCTS: SeedProduct[] = [
  // ── Phones ──
  {
    slug: "aurion-nova-x-pro",
    brand: "aurion",
    category: "phones",
    name: "Aurion Nova X Pro",
    tagline: t("Titanium, a 5× telephoto and a full day and a half of battery.", "تيتانيوم وعدسة تقريب 5× وبطارية تكفي يوماً ونصف.", "טיטניום, טלפוטו פי 5 וסוללה ליום וחצי."),
    serial: "IMEI",
    featured: true,
    finish: "titanium",
    age: 20,
    specs: { "chip.name": "Aurion A9 Pro", "display.size_in": 6.7, "display.res_w": 1290, "display.res_h": 2796, "display.refresh_hz": 120, "display.panel": "OLED", "display.brightness_nits": 2600, "memory.ram_gb": 12, "storage.expandable": false, "battery.mah": 5000, "charging.wired_w": 45, "charging.wireless_w": 25, "camera.main_mp": 50, "camera.ultrawide_mp": 48, "camera.tele_mp": 48, "camera.optical_zoom_x": 5, "camera.front_mp": 12, "camera.video": "8K 30 fps, 4K 120 fps", "conn.5g": true, "conn.wifi": "Wi-Fi 7", "conn.bluetooth": "5.4", "conn.nfc": true, "conn.esim": true, "conn.usb": "USB-C (USB 3.2)", "build.ip_rating": "IP68", "build.material": "Titanium frame, glass back", "os.name": "Aurion OS 5", "build.height_mm": 163, "build.width_mm": 77.6, "build.depth_mm": 8.3, "build.weight_g": 221, "release.year": 2026 },
    variants: grid("AUR-NXP", [
      { key: "color", values: [{ label: "Graphite", code: "GR", color: colors.graphite }, { label: "Glacier", code: "GL", color: colors.glacier }, { label: "Ember", code: "EM", color: colors.ember }] },
      { key: "storage", values: [{ label: "256 GB", code: "256", specs: { "storage.capacity_gb": 256 } }, { label: "512 GB", code: "512", add: 700, specs: { "storage.capacity_gb": 512 } }, { label: "1 TB", code: "1T", add: 1700, specs: { "storage.capacity_gb": 1024 } }] },
    ], 5299, 0.78, 6),
    accessories: ["shieldline-clear-mag-nova-x-pro", "shieldline-glass-nova-x-pro", "joulo-gan-65", "joulo-mag-10k", "echoform-pods-pro"],
    faqs: phoneFaq,
  },
  {
    slug: "aurion-nova-x",
    brand: "aurion",
    category: "phones",
    name: "Aurion Nova X",
    tagline: t("The everyday flagship: bright, fast and compact.", "الرائد اليومي: ساطع وسريع وصغير.", "ספינת הדגל היומיומית: בהיר, מהיר וקומפקטי."),
    serial: "IMEI",
    finish: "aluminium",
    age: 60,
    specs: { "chip.name": "Aurion A9", "display.size_in": 6.3, "display.res_w": 1179, "display.res_h": 2556, "display.refresh_hz": 120, "display.panel": "OLED", "display.brightness_nits": 2000, "memory.ram_gb": 8, "storage.expandable": false, "battery.mah": 4500, "charging.wired_w": 30, "charging.wireless_w": 15, "camera.main_mp": 50, "camera.ultrawide_mp": 12, "camera.front_mp": 12, "camera.video": "4K 60 fps", "conn.5g": true, "conn.wifi": "Wi-Fi 6E", "conn.bluetooth": "5.3", "conn.nfc": true, "conn.esim": true, "conn.usb": "USB-C (USB 2.0)", "build.ip_rating": "IP68", "build.material": "Aluminium frame, glass back", "os.name": "Aurion OS 5", "build.height_mm": 149.6, "build.width_mm": 71.5, "build.depth_mm": 7.8, "build.weight_g": 172, "release.year": 2025 },
    variants: grid("AUR-NX", [
      { key: "color", values: [{ label: "Midnight", code: "MN", color: colors.midnight }, { label: "Sage", code: "SG", color: colors.sage }] },
      { key: "storage", values: [{ label: "128 GB", code: "128", specs: { "storage.capacity_gb": 128 } }, { label: "256 GB", code: "256", add: 500, specs: { "storage.capacity_gb": 256 } }] },
    ], 3799, 0.77, 5),
    accessories: ["shieldline-armor-nova-x", "joulo-gan-65"],
    faqs: phoneFaq,
  },
  {
    slug: "aurion-lite-5g",
    brand: "aurion",
    category: "phones",
    name: "Aurion Lite 5G",
    tagline: t("5G and a two-day battery at an easy price.", "شبكة 5G وبطارية ليومين بسعر مريح.", "5G וסוללה ליומיים במחיר נוח."),
    serial: "IMEI",
    finish: "glass",
    age: 200,
    specs: { "chip.name": "Aurion A6", "display.size_in": 6.6, "display.res_w": 1080, "display.res_h": 2408, "display.refresh_hz": 90, "display.panel": "LCD", "display.brightness_nits": 600, "memory.ram_gb": 6, "storage.capacity_gb": 128, "storage.expandable": true, "battery.mah": 5000, "charging.wired_w": 25, "camera.main_mp": 50, "camera.front_mp": 8, "camera.video": "1080p 30 fps", "conn.5g": true, "conn.wifi": "Wi-Fi 5", "conn.bluetooth": "5.1", "conn.nfc": true, "conn.esim": false, "conn.usb": "USB-C (USB 2.0)", "build.ip_rating": "IP54", "build.material": "Plastic", "os.name": "Aurion OS 5", "build.height_mm": 165, "build.width_mm": 76, "build.depth_mm": 8.9, "build.weight_g": 192, "release.year": 2025 },
    variants: [
      { sku: "AUR-LITE-BK", options: { color: "Black" }, color: colors.black, price: 1199, cost: 860, stock: 14 },
      { sku: "AUR-LITE-BL", options: { color: "Blue" }, color: colors.blue, price: 1199, cost: 860, stock: 9 },
    ],
    accessories: ["joulo-gan-65"],
  },
  {
    slug: "veyra-flow-7",
    brand: "veyra",
    category: "phones",
    name: "Veyra Flow 7",
    tagline: t("6,000 mAh: charge every other day.", "بطارية 6000 مللي أمبير: اشحن مرة كل يومين.", "6,000 מיליאמפר: טעינה פעם ביומיים."),
    serial: "IMEI",
    finish: "aluminium",
    age: 40,
    specs: { "chip.name": "Veyra V8", "display.size_in": 6.7, "display.res_w": 1220, "display.res_h": 2712, "display.refresh_hz": 120, "display.panel": "OLED", "display.brightness_nits": 1600, "memory.ram_gb": 8, "storage.capacity_gb": 256, "storage.expandable": false, "battery.mah": 6000, "charging.wired_w": 67, "camera.main_mp": 50, "camera.ultrawide_mp": 8, "camera.front_mp": 16, "camera.video": "4K 30 fps", "conn.5g": true, "conn.wifi": "Wi-Fi 6", "conn.bluetooth": "5.3", "conn.nfc": true, "conn.esim": false, "conn.usb": "USB-C (USB 2.0)", "build.ip_rating": "IP65", "build.material": "Aluminium frame", "os.name": "Veyra UI 3", "build.height_mm": 162.5, "build.width_mm": 75.2, "build.depth_mm": 8.2, "build.weight_g": 199, "release.year": 2026 },
    variants: [
      { sku: "VEY-F7-256-GR", options: { color: "Graphite", storage: "256 GB" }, color: colors.graphite, price: 2199, cost: 1680, stock: 10 },
      { sku: "VEY-F7-256-SA", options: { color: "Sand", storage: "256 GB" }, color: colors.sand, price: 2199, cost: 1680, stock: 7 },
    ],
    accessories: ["shieldline-sleeve-flow-7", "joulo-gan-65"],
  },
  {
    slug: "veyra-flow-7-max",
    brand: "veyra",
    category: "phones",
    name: "Veyra Flow 7 Max",
    tagline: t("A 6.9-inch screen and a 6,500 mAh battery.", "شاشة 6.9 إنش وبطارية 6500 مللي أمبير.", "מסך 6.9 אינץ' וסוללת 6,500 מיליאמפר."),
    serial: "IMEI",
    finish: "aluminium",
    age: 40,
    specs: { "chip.name": "Veyra V8", "display.size_in": 6.9, "display.res_w": 1260, "display.res_h": 2800, "display.refresh_hz": 120, "display.panel": "OLED", "display.brightness_nits": 1800, "memory.ram_gb": 12, "storage.expandable": false, "battery.mah": 6500, "charging.wired_w": 90, "charging.wireless_w": 30, "camera.main_mp": 200, "camera.ultrawide_mp": 12, "camera.tele_mp": 50, "camera.optical_zoom_x": 3, "camera.front_mp": 32, "camera.video": "4K 60 fps", "conn.5g": true, "conn.wifi": "Wi-Fi 7", "conn.bluetooth": "5.4", "conn.nfc": true, "conn.esim": true, "conn.usb": "USB-C (USB 3.2)", "build.ip_rating": "IP68", "build.material": "Aluminium frame, glass back", "os.name": "Veyra UI 3", "build.height_mm": 166, "build.width_mm": 77, "build.depth_mm": 8.6, "build.weight_g": 226, "release.year": 2026 },
    variants: grid("VEY-F7M", [{ key: "storage", values: [{ label: "256 GB", code: "256", specs: { "storage.capacity_gb": 256 } }, { label: "512 GB", code: "512", add: 400, specs: { "storage.capacity_gb": 512 } }] }], 2799, 0.77, 6).map((v) => ({ ...v, color: colors.midnight, options: { ...v.options, color: "Midnight" } })),
    accessories: ["shieldline-sleeve-flow-7", "joulo-gan-140"],
  },
  {
    slug: "aurion-nova-x-refurbished",
    brand: "aurion",
    category: "phones",
    name: "Aurion Nova X (refurbished, grade A)",
    tagline: t("Lab-tested, new battery health above 90%, 12-month warranty.", "مفحوص في المختبر، صحة البطارية فوق 90%، كفالة 12 شهراً.", "נבדק במעבדה, בריאות סוללה מעל 90%, אחריות 12 חודשים."),
    condition: "REFURBISHED_A",
    serial: "IMEI",
    finish: "aluminium",
    age: 15,
    specs: { "chip.name": "Aurion A9", "display.size_in": 6.3, "display.panel": "OLED", "display.refresh_hz": 120, "memory.ram_gb": 8, "storage.capacity_gb": 128, "battery.mah": 4500, "refurb.battery_pct": 92, "camera.main_mp": 50, "conn.5g": true, "conn.esim": true, "build.ip_rating": "IP68", "os.name": "Aurion OS 5", "build.weight_g": 172, "release.year": 2025 },
    variants: [{ sku: "AUR-NX-R-128-MN", options: { color: "Midnight", storage: "128 GB" }, color: colors.midnight, price: 2799, compareAt: 3799, cost: 1900, stock: 3 }],
  },

  // ── Tablets & watches ──
  {
    slug: "aurion-slate-11",
    brand: "aurion",
    category: "tablets",
    name: "Aurion Slate 11",
    tagline: t("Notes, films and homework on an 11-inch, 120 Hz screen.", "ملاحظات وأفلام وواجبات على شاشة 11 إنش بتردد 120 هرتز.", "פתקים, סרטים ושיעורי בית על מסך 11 אינץ' ב־120 הרץ."),
    serial: "SERIAL",
    finish: "aluminium",
    age: 90,
    specs: { "chip.name": "Aurion A8", "display.size_in": 11, "display.res_w": 2560, "display.res_h": 1600, "display.refresh_hz": 120, "display.panel": "IPS", "memory.ram_gb": 8, "battery.mah": 8800, "charging.wired_w": 45, "camera.main_mp": 13, "camera.front_mp": 12, "conn.5g": false, "conn.wifi": "Wi-Fi 6E", "conn.usb": "USB-C (USB 3.2)", "os.name": "Aurion OS 5", "build.height_mm": 254, "build.width_mm": 166, "build.depth_mm": 6.1, "build.weight_g": 480, "release.year": 2025 },
    variants: grid("AUR-SL11", [{ key: "storage", values: [{ label: "128 GB", code: "128", specs: { "storage.capacity_gb": 128 } }, { label: "256 GB", code: "256", add: 400, specs: { "storage.capacity_gb": 256 } }] }], 2299, 0.76, 5).map((v) => ({ ...v, color: colors.silver, options: { ...v.options, color: "Silver" } })),
    accessories: ["shieldline-glass-slate-11", "tactis-slim-keys"],
  },
  {
    slug: "aurion-slate-13-pro",
    brand: "aurion",
    category: "tablets",
    name: "Aurion Slate 13 Pro",
    tagline: t("A 13-inch OLED canvas with optional 5G.", "لوحة OLED بحجم 13 إنش مع 5G اختياري.", "קנבס OLED של 13 אינץ' עם 5G לבחירה."),
    serial: "SERIAL",
    finish: "aluminium",
    featured: true,
    age: 30,
    specs: { "chip.name": "Aurion A9 Pro", "display.size_in": 13, "display.res_w": 2752, "display.res_h": 2064, "display.refresh_hz": 120, "display.panel": "OLED", "memory.ram_gb": 12, "storage.capacity_gb": 512, "battery.mah": 10200, "charging.wired_w": 45, "camera.main_mp": 12, "camera.front_mp": 12, "conn.wifi": "Wi-Fi 7", "conn.usb": "USB-C (USB4)", "os.name": "Aurion OS 5", "build.height_mm": 281, "build.width_mm": 215, "build.depth_mm": 5.4, "build.weight_g": 579, "release.year": 2026 },
    variants: grid("AUR-SL13P", [{ key: "connectivity", values: [{ label: "Wi-Fi", code: "WF", specs: { "conn.5g": false } }, { label: "Wi-Fi + 5G", code: "5G", add: 700, specs: { "conn.5g": true } }] }], 4499, 0.78, 3).map((v) => ({ ...v, color: colors.graphite, options: { ...v.options, color: "Graphite" } })),
  },
  {
    slug: "aurion-pulse-watch-3",
    brand: "aurion",
    category: "wearables",
    name: "Aurion Pulse Watch 3",
    tagline: t("ECG, temperature and GPS on your wrist for 36 hours.", "تخطيط قلب وحرارة وGPS على معصمك لمدة 36 ساعة.", "אק\"ג, טמפרטורה ו־GPS על פרק היד ל־36 שעות."),
    serial: "SERIAL",
    finish: "ceramic",
    age: 50,
    specs: { "display.panel": "OLED", "display.brightness_nits": 2000, "watch.sensors": "Heart rate, SpO2, ECG, skin temperature", "watch.gps": true, "conn.nfc": true, "battery.life_h": 36, "build.ip_rating": "IP68, 5 ATM", "build.material": "Aluminium", "os.name": "Aurion Wear 3", "build.weight_g": 38 },
    variants: grid("AUR-PW3", [
      { key: "size", values: [{ label: "41 mm", code: "41", specs: { "watch.case_mm": 41, "conn.esim": false } }, { label: "45 mm", code: "45", add: 200, specs: { "watch.case_mm": 45, "conn.esim": true } }] },
      { key: "color", values: [{ label: "Ember", code: "EM", color: colors.ember }, { label: "Midnight", code: "MN", color: colors.midnight }] },
    ], 1399, 0.74, 4),
  },

  // ── Laptops & desktops ──
  {
    slug: "kestrel-air-14",
    brand: "kestrel",
    category: "laptops",
    name: "Kestrel Air 14",
    tagline: t("1.29 kg, an OLED screen and 18 hours away from the charger.", "1.29 كغ وشاشة OLED و18 ساعة بعيداً عن الشاحن.", "1.29 ק\"ג, מסך OLED ו־18 שעות בלי מטען."),
    serial: "SERIAL",
    featured: true,
    finish: "aluminium",
    age: 25,
    specs: { "chip.name": "Kestrel K3 (10-core)", "cpu.cores": 10, "cpu.threads": 12, "cpu.boost_ghz": 4.8, "gpu.name": "Integrated graphics", "memory.type": "LPDDR5X", "storage.type": "NVMe SSD", "display.size_in": 14, "display.res_w": 2880, "display.res_h": 1800, "display.refresh_hz": 120, "display.panel": "OLED", "display.brightness_nits": 500, "battery.wh": 70, "battery.life_h": 18, "charging.wired_w": 65, "conn.wifi": "Wi-Fi 7", "conn.ports": "2× USB4, 1× USB-A, HDMI 2.1, 3.5 mm audio", "kb.layout": "Hebrew/English, backlit", "os.name": "Clearsoft OS Home", "build.height_mm": 221, "build.width_mm": 312, "build.depth_mm": 14.9, "build.weight_g": 1290, "release.year": 2026 },
    variants: [
      { sku: "KES-AIR14-16-512", options: { memory: "16 GB", storage: "512 GB" }, color: colors.silver, price: 3999, cost: 3050, stock: 6, specs: { "memory.ram_gb": 16, "storage.capacity_gb": 512 } },
      { sku: "KES-AIR14-32-1T", options: { memory: "32 GB", storage: "1 TB" }, color: colors.silver, price: 4999, cost: 3800, stock: 4, specs: { "memory.ram_gb": 32, "storage.capacity_gb": 1024 } },
    ],
    accessories: ["joulo-gan-65", "tactis-office-glide", "strato-go-portable-2tb", "joulo-usb4-1m"],
  },
  {
    slug: "kestrel-strike-15",
    brand: "kestrel",
    category: "laptops",
    name: "Kestrel Strike 15",
    tagline: t("A gaming laptop with 8 GB of graphics memory under ₪4,000.", "لابتوب ألعاب بذاكرة رسومات 8 جيجا بأقل من 4,000 ₪.", "מחשב גיימינג עם 8GB זיכרון גרפי מתחת ל־4,000 ₪."),
    serial: "SERIAL",
    finish: "carbon",
    age: 70,
    specs: { "chip.name": "Zentra R7 Mobile (8-core)", "cpu.cores": 8, "cpu.threads": 16, "cpu.boost_ghz": 5.1, "gpu.name": "Novix RX 5050 Laptop", "gpu.vram_gb": 8, "memory.ram_gb": 16, "memory.type": "DDR5", "storage.capacity_gb": 512, "storage.type": "NVMe SSD", "display.size_in": 15.6, "display.res_w": 1920, "display.res_h": 1080, "display.refresh_hz": 144, "display.panel": "IPS", "display.brightness_nits": 300, "battery.wh": 60, "battery.life_h": 6, "charging.wired_w": 180, "conn.wifi": "Wi-Fi 6", "conn.ports": "1× USB-C, 3× USB-A, HDMI 2.1, Ethernet", "kb.layout": "Hebrew/English, RGB backlit", "os.name": "Clearsoft OS Home", "build.height_mm": 256, "build.width_mm": 359, "build.depth_mm": 23.9, "build.weight_g": 2300, "release.year": 2025 },
    variants: [{ sku: "KES-STR15-16-512", options: { color: "Graphite" }, color: colors.graphite, price: 3799, compareAt: 4299, cost: 2950, stock: 7 }],
    accessories: ["tactis-viper-air", "tactis-k75-mech", "echoform-halo-max"],
  },
  {
    slug: "kestrel-strike-16",
    brand: "kestrel",
    category: "laptops",
    name: "Kestrel Strike 16",
    tagline: t("240 Hz and a 12 GB graphics card for 1440p gaming.", "240 هرتز وبطاقة رسومات 12 جيجا للألعاب بدقة 1440p.", "240 הרץ וכרטיס מסך 12GB לגיימינג ב־1440p."),
    serial: "SERIAL",
    featured: true,
    finish: "carbon",
    age: 35,
    specs: { "chip.name": "Zentra R9 Mobile (16-core)", "cpu.cores": 16, "cpu.threads": 32, "cpu.boost_ghz": 5.4, "gpu.name": "Novix RX 5070 Laptop", "gpu.vram_gb": 12, "memory.ram_gb": 32, "memory.type": "DDR5", "storage.capacity_gb": 1024, "storage.type": "NVMe SSD", "display.size_in": 16, "display.res_w": 2560, "display.res_h": 1600, "display.refresh_hz": 240, "display.panel": "IPS", "display.brightness_nits": 500, "battery.wh": 90, "battery.life_h": 7, "charging.wired_w": 280, "conn.wifi": "Wi-Fi 7", "conn.ports": "1× USB4, 1× USB-C, 2× USB-A, HDMI 2.1, Ethernet", "kb.layout": "Hebrew/English, per-key RGB", "os.name": "Clearsoft OS Home", "build.height_mm": 270, "build.width_mm": 356, "build.depth_mm": 22.5, "build.weight_g": 2500, "release.year": 2026 },
    variants: [{ sku: "KES-STR16-32-1T", options: { color: "Graphite" }, color: colors.graphite, price: 6499, cost: 5100, stock: 4 }],
    accessories: ["tactis-viper-air", "tactis-k75-mech", "prismo-vision-27-qhd"],
  },
  {
    slug: "kestrel-strike-18-ultra",
    brand: "kestrel",
    category: "laptops",
    name: "Kestrel Strike 18 Ultra",
    tagline: t("Desktop-class graphics with 24 GB of memory, in a laptop.", "رسوميات بمستوى الحاسوب المكتبي بذاكرة 24 جيجا في لابتوب.", "גרפיקה ברמת מחשב שולחני עם 24GB זיכרון, בנייד."),
    serial: "SERIAL",
    finish: "carbon",
    age: 12,
    specs: { "chip.name": "Zentra R9 Mobile X3D (16-core)", "cpu.cores": 16, "cpu.threads": 32, "cpu.boost_ghz": 5.4, "gpu.name": "Novix RX 5090 Laptop", "gpu.vram_gb": 24, "memory.ram_gb": 64, "memory.type": "DDR5", "storage.capacity_gb": 2048, "storage.type": "NVMe SSD", "display.size_in": 18, "display.res_w": 2560, "display.res_h": 1600, "display.refresh_hz": 240, "display.panel": "Mini-LED", "display.brightness_nits": 1200, "battery.wh": 99, "battery.life_h": 5, "charging.wired_w": 400, "conn.wifi": "Wi-Fi 7", "conn.ports": "2× Thunderbolt 5, 2× USB-A, HDMI 2.1, Ethernet 5 GbE", "kb.layout": "Hebrew/English, mechanical", "os.name": "Clearsoft OS Pro", "build.height_mm": 300, "build.width_mm": 399, "build.depth_mm": 31, "build.weight_g": 3600, "release.year": 2026 },
    variants: [{ sku: "KES-STR18U-64-2T", options: { color: "Graphite" }, color: colors.graphite, price: 11999, cost: 9600, stock: 2 }],
  },
  {
    slug: "kestrel-book-15",
    brand: "kestrel",
    category: "laptops",
    name: "Kestrel Book 15",
    tagline: t("A full-size keyboard with a number pad, for work and study.", "لوحة مفاتيح كاملة مع لوحة أرقام، للعمل والدراسة.", "מקלדת מלאה עם מקשי מספרים, לעבודה וללימודים."),
    serial: "SERIAL",
    finish: "aluminium",
    age: 150,
    specs: { "chip.name": "Helix C5 Mobile (12-core)", "cpu.cores": 12, "cpu.threads": 16, "cpu.boost_ghz": 4.6, "gpu.name": "Integrated graphics", "memory.ram_gb": 16, "memory.type": "DDR5", "storage.capacity_gb": 512, "storage.type": "NVMe SSD", "display.size_in": 15.6, "display.res_w": 1920, "display.res_h": 1200, "display.refresh_hz": 60, "display.panel": "IPS", "display.brightness_nits": 300, "battery.wh": 54, "battery.life_h": 10, "charging.wired_w": 65, "conn.wifi": "Wi-Fi 6", "conn.ports": "2× USB-C, 2× USB-A, HDMI, card reader", "kb.layout": "Arabic/English, number pad", "os.name": "Clearsoft OS Home", "build.height_mm": 235, "build.width_mm": 358, "build.depth_mm": 18.9, "build.weight_g": 1700, "release.year": 2025 },
    variants: [
      { sku: "KES-BK15-AR", options: { keyboard: "Arabic/English" }, color: colors.silver, price: 2899, cost: 2200, stock: 6, specs: { "kb.layout": "Arabic/English, number pad" } },
      { sku: "KES-BK15-HE", options: { keyboard: "Hebrew/English" }, color: colors.silver, price: 2899, cost: 2200, stock: 6, specs: { "kb.layout": "Hebrew/English, number pad" } },
    ],
    accessories: ["tactis-office-glide", "joulo-gan-65"],
  },
  {
    slug: "kestrel-creator-16-pro",
    brand: "kestrel",
    category: "laptops",
    name: "Kestrel Creator 16 Pro",
    tagline: t("A colour-accurate 3.2K OLED for photo and video work.", "شاشة OLED بدقة 3.2K وألوان دقيقة لتحرير الصور والفيديو.", "OLED ‏3.2K עם צבעים מדויקים לעריכת תמונות ווידאו."),
    serial: "SERIAL",
    finish: "aluminium",
    age: 45,
    specs: { "chip.name": "Zentra R9 Mobile (12-core)", "cpu.cores": 12, "cpu.threads": 24, "cpu.boost_ghz": 5.1, "gpu.name": "Novix RX 5060 Laptop", "gpu.vram_gb": 8, "memory.ram_gb": 32, "memory.type": "LPDDR5X", "storage.capacity_gb": 2048, "storage.type": "NVMe SSD", "display.size_in": 16, "display.res_w": 3200, "display.res_h": 2000, "display.refresh_hz": 120, "display.panel": "OLED", "display.brightness_nits": 600, "battery.wh": 84, "battery.life_h": 12, "charging.wired_w": 140, "conn.wifi": "Wi-Fi 7", "conn.ports": "2× Thunderbolt 4, 1× USB-A, HDMI 2.1, SD card", "kb.layout": "Hebrew/English, backlit", "os.name": "Clearsoft OS Pro", "build.height_mm": 248, "build.width_mm": 354, "build.depth_mm": 16.9, "build.weight_g": 2000, "release.year": 2026 },
    variants: [{ sku: "KES-CR16P-32-2T", options: { color: "Silver" }, color: colors.silver, price: 8999, cost: 7200, stock: 3 }],
  },
  {
    slug: "kestrel-air-14-refurbished",
    brand: "kestrel",
    category: "laptops",
    name: "Kestrel Air 14 (refurbished, grade B)",
    tagline: t("Light marks on the lid, everything else like new. 12-month warranty.", "خدوش خفيفة على الغطاء والباقي كالجديد. كفالة 12 شهراً.", "סימנים קלים על המכסה, כל השאר כמו חדש. אחריות 12 חודשים."),
    condition: "REFURBISHED_B",
    serial: "SERIAL",
    finish: "aluminium",
    age: 10,
    specs: { "chip.name": "Kestrel K3 (10-core)", "cpu.cores": 10, "memory.ram_gb": 16, "storage.capacity_gb": 512, "storage.type": "NVMe SSD", "display.size_in": 14, "display.panel": "OLED", "display.refresh_hz": 120, "battery.wh": 70, "refurb.battery_pct": 88, "os.name": "Clearsoft OS Home", "build.weight_g": 1290, "release.year": 2026 },
    variants: [{ sku: "KES-AIR14-R-16-512", options: { color: "Silver" }, color: colors.silver, price: 2999, compareAt: 3999, cost: 2100, stock: 2 }],
  },
  {
    slug: "kestrel-tower-mini",
    brand: "kestrel",
    category: "desktops",
    name: "Kestrel Tower Mini",
    tagline: t("A quiet office computer that fits under the monitor.", "حاسوب مكتبي هادئ يتّسع تحت الشاشة.", "מחשב משרדי שקט שנכנס מתחת למסך."),
    serial: "SERIAL",
    finish: "aluminium",
    age: 120,
    specs: { "chip.name": "Zentra R5 (6-core, integrated graphics)", "cpu.cores": 6, "cpu.threads": 12, "cpu.boost_ghz": 5.0, "gpu.name": "Integrated graphics", "memory.ram_gb": 16, "memory.type": "DDR5", "storage.capacity_gb": 512, "storage.type": "NVMe SSD", "psu.wattage": 300, "conn.wifi": "Wi-Fi 6E", "conn.ports": "6× USB, 2× DisplayPort, HDMI, Ethernet", "os.name": "Clearsoft OS Pro", "build.height_mm": 190, "build.width_mm": 190, "build.depth_mm": 60, "build.weight_g": 1500 },
    variants: [{ sku: "KES-TMINI-16-512", options: {}, color: colors.black, price: 2799, cost: 2150, stock: 5 }],
    accessories: ["prismo-office-24", "tactis-slim-keys", "tactis-office-glide"],
  },
  {
    slug: "kestrel-studio-tower",
    brand: "kestrel",
    category: "desktops",
    name: "Kestrel Studio Tower",
    tagline: t("A creative workstation with room to grow.", "محطة عمل إبداعية قابلة للتوسعة.", "תחנת עבודה יצירתית עם מקום לשדרוג."),
    serial: "SERIAL",
    finish: "aluminium",
    age: 80,
    specs: { "chip.name": "Zentra R7 9700X (8-core)", "cpu.cores": 8, "cpu.threads": 16, "cpu.boost_ghz": 5.5, "gpu.name": "Novix RX 5060", "gpu.vram_gb": 8, "memory.ram_gb": 32, "memory.type": "DDR5", "storage.capacity_gb": 2048, "storage.type": "NVMe SSD", "psu.wattage": 650, "conn.wifi": "Wi-Fi 7", "conn.ports": "8× USB, USB-C front, 3× DisplayPort, HDMI, Ethernet 2.5 GbE", "os.name": "Clearsoft OS Pro", "build.height_mm": 450, "build.width_mm": 210, "build.depth_mm": 420, "build.weight_g": 9000 },
    variants: [{ sku: "KES-STUDIO-32-2T", options: {}, color: colors.silver, price: 4999, cost: 3900, stock: 3 }],
  },

  // ── Gaming PCs ──
  {
    slug: "vantor-forge-g5",
    brand: "vantor",
    category: "gaming-pcs",
    name: "Vantor Forge G5",
    tagline: t("1080p at high settings, assembled and stress-tested by us.", "ألعاب 1080p بإعدادات عالية، مجمّع ومختبر لدينا.", "1080p בהגדרות גבוהות, מורכב ונבדק אצלנו."),
    serial: "SERIAL",
    finish: "carbon",
    age: 55,
    specs: { "chip.name": "Zentra R5 9600X", "cpu.cores": 6, "cpu.threads": 12, "cpu.boost_ghz": 5.4, "gpu.name": "Novix RX 5060", "gpu.vram_gb": 8, "memory.ram_gb": 32, "memory.type": "DDR5", "storage.capacity_gb": 1024, "storage.type": "NVMe SSD", "psu.wattage": 750, "conn.wifi": "Wi-Fi 6E", "conn.ports": "6× USB-A, 2× USB-C, HDMI, 3× DisplayPort", "os.name": "Clearsoft OS Home", "build.height_mm": 480, "build.width_mm": 230, "build.depth_mm": 465, "build.weight_g": 10500 },
    variants: [{ sku: "VAN-FG5", options: {}, color: colors.black, price: 5499, cost: 4400, stock: 3 }],
    accessories: ["prismo-vision-27-qhd", "tactis-k75-mech", "tactis-viper-air"],
  },
  {
    slug: "vantor-forge-g7",
    brand: "vantor",
    category: "gaming-pcs",
    name: "Vantor Forge G7",
    tagline: t("1440p at high refresh rates with a 16 GB card.", "ألعاب 1440p بتردد عالٍ مع بطاقة 16 جيجا.", "1440p בקצב רענון גבוה עם כרטיס 16GB."),
    serial: "SERIAL",
    featured: true,
    finish: "carbon",
    age: 30,
    specs: { "chip.name": "Zentra R7 9800X3D", "cpu.cores": 8, "cpu.threads": 16, "cpu.boost_ghz": 5.2, "gpu.name": "Novix RX 5070 Ti", "gpu.vram_gb": 16, "memory.ram_gb": 32, "memory.type": "DDR5", "storage.capacity_gb": 2048, "storage.type": "NVMe SSD", "psu.wattage": 850, "conn.wifi": "Wi-Fi 7", "conn.ports": "8× USB-A, 2× USB-C, HDMI, 3× DisplayPort", "os.name": "Clearsoft OS Home", "build.height_mm": 480, "build.width_mm": 230, "build.depth_mm": 465, "build.weight_g": 12000 },
    variants: [{ sku: "VAN-FG7", options: {}, color: colors.black, price: 8999, cost: 7300, stock: 2 }],
    accessories: ["prismo-vision-32-4k-oled", "echoform-halo-max"],
  },
  {
    slug: "vantor-forge-g9",
    brand: "vantor",
    category: "gaming-pcs",
    name: "Vantor Forge G9",
    tagline: t("4K at the highest settings, liquid-cooled.", "ألعاب 4K بأعلى الإعدادات مع تبريد مائي.", "4K בהגדרות הגבוהות ביותר, בקירור נוזלי."),
    serial: "SERIAL",
    finish: "carbon",
    age: 8,
    specs: { "chip.name": "Zentra R9 9950X", "cpu.cores": 16, "cpu.threads": 32, "cpu.boost_ghz": 5.7, "gpu.name": "Novix RX 5090", "gpu.vram_gb": 32, "memory.ram_gb": 64, "memory.type": "DDR5", "storage.capacity_gb": 4096, "storage.type": "NVMe SSD", "psu.wattage": 1200, "conn.wifi": "Wi-Fi 7", "conn.ports": "10× USB, 2× USB-C, HDMI 2.1, 3× DisplayPort 2.1", "os.name": "Clearsoft OS Pro", "build.height_mm": 500, "build.width_mm": 240, "build.depth_mm": 480, "build.weight_g": 15500 },
    variants: [{ sku: "VAN-FG9", options: {}, color: colors.black, price: 17999, cost: 14800, stock: 1 }],
  },

  // ── Processors ──
  { slug: "zentra-r5-9600x", brand: "zentra", category: "cpus", name: "Zentra R5 9600X", serial: "SERIAL", finish: "circuit", age: 300, tagline: t("Six fast cores for gaming builds on AM5.", "ستة أنوية سريعة لتجميعات الألعاب على AM5.", "שש ליבות מהירות למחשבי גיימינג על AM5."), specs: { "cpu.socket": "AM5", "cpu.generation": "Zentra 9000", "cpu.cores": 6, "cpu.threads": 12, "cpu.base_ghz": 3.9, "cpu.boost_ghz": 5.4, "cpu.cache_mb": 38, "cpu.tdp_w": 65, "cpu.igpu": true, "cpu.memory_types": ["DDR5"], "cpu.unlocked": true, "cpu.cooler_included": false, "release.year": 2024 }, variants: [{ sku: "ZEN-R5-9600X", price: 899, cost: 690, stock: 12 }], accessories: ["vantor-frost-120", "ferro-b850-wifi", "memora-velocity-ddr5-32"] },
  { slug: "zentra-r7-9800x3d", brand: "zentra", category: "cpus", name: "Zentra R7 9800X3D", serial: "SERIAL", featured: true, finish: "circuit", age: 200, tagline: t("Stacked cache for the highest frame rates.", "ذاكرة تخزين مكدّسة لأعلى معدّل إطارات.", "מטמון מוערם לקצב הפריימים הגבוה ביותר."), specs: { "cpu.socket": "AM5", "cpu.generation": "Zentra 9000", "cpu.cores": 8, "cpu.threads": 16, "cpu.base_ghz": 4.7, "cpu.boost_ghz": 5.2, "cpu.cache_mb": 104, "cpu.tdp_w": 120, "cpu.igpu": true, "cpu.memory_types": ["DDR5"], "cpu.unlocked": true, "cpu.cooler_included": false, "release.year": 2024 }, variants: [{ sku: "ZEN-R7-9800X3D", price: 1999, cost: 1620, stock: 6 }], accessories: ["vantor-glacier-240", "ferro-x870e-ultra"] },
  { slug: "zentra-r9-9950x", brand: "zentra", category: "cpus", name: "Zentra R9 9950X", serial: "SERIAL", finish: "circuit", age: 250, specs: { "cpu.socket": "AM5", "cpu.generation": "Zentra 9000", "cpu.cores": 16, "cpu.threads": 32, "cpu.base_ghz": 4.3, "cpu.boost_ghz": 5.7, "cpu.cache_mb": 80, "cpu.tdp_w": 170, "cpu.igpu": true, "cpu.memory_types": ["DDR5"], "cpu.unlocked": true, "cpu.cooler_included": false, "release.year": 2024 }, variants: [{ sku: "ZEN-R9-9950X", price: 2599, cost: 2100, stock: 4 }], accessories: ["vantor-glacier-360", "ferro-x870e-ultra"] },
  { slug: "zentra-r5-5600", brand: "zentra", category: "cpus", name: "Zentra R5 5600", serial: "SERIAL", finish: "circuit", age: 900, tagline: t("Still the value pick for AM4 upgrades, cooler in the box.", "ما زال الخيار الاقتصادي لترقيات AM4، مع مبرّد في العلبة.", "עדיין הבחירה המשתלמת לשדרוג AM4, עם קירור בקופסה."), specs: { "cpu.socket": "AM4", "cpu.generation": "Zentra 5000", "cpu.cores": 6, "cpu.threads": 12, "cpu.base_ghz": 3.5, "cpu.boost_ghz": 4.4, "cpu.cache_mb": 35, "cpu.tdp_w": 65, "cpu.igpu": false, "cpu.memory_types": ["DDR4"], "cpu.unlocked": true, "cpu.cooler_included": true, "release.year": 2022 }, variants: [{ sku: "ZEN-R5-5600", price: 449, cost: 330, stock: 15 }], accessories: ["ferro-b550", "memora-core-ddr4-16"] },
  { slug: "helix-c5-245k", brand: "helix", category: "cpus", name: "Helix C5 245K", serial: "SERIAL", finish: "circuit", age: 280, specs: { "cpu.socket": "LGA1851", "cpu.generation": "Helix Series 2", "cpu.cores": 14, "cpu.threads": 14, "cpu.base_ghz": 4.2, "cpu.boost_ghz": 5.2, "cpu.cache_mb": 24, "cpu.tdp_w": 125, "cpu.igpu": true, "cpu.memory_types": ["DDR5"], "cpu.unlocked": true, "cpu.cooler_included": false, "release.year": 2024 }, variants: [{ sku: "HLX-C5-245K", price: 1199, cost: 950, stock: 5 }], accessories: ["ferro-z890-itx"] },
  { slug: "helix-c7-14700f", brand: "helix", category: "cpus", name: "Helix C7 14700F", serial: "SERIAL", finish: "circuit", age: 500, specs: { "cpu.socket": "LGA1700", "cpu.generation": "Helix 14th gen", "cpu.cores": 20, "cpu.threads": 28, "cpu.base_ghz": 2.1, "cpu.boost_ghz": 5.4, "cpu.cache_mb": 33, "cpu.tdp_w": 65, "cpu.igpu": false, "cpu.memory_types": ["DDR4", "DDR5"], "cpu.unlocked": false, "cpu.cooler_included": true, "release.year": 2024 }, variants: [{ sku: "HLX-C7-14700F", price: 1399, cost: 1100, stock: 4 }], accessories: ["ferro-b760m"] },

  // ── Graphics cards ──
  { slug: "novix-rx-5060-8g", brand: "novix", category: "gpus", name: "Novix RX 5060 8G", serial: "SERIAL", finish: "graphite", age: 150, tagline: t("Smooth 1080p gaming in a short, two-slot card.", "ألعاب 1080p سلسة ببطاقة قصيرة بفتحتين.", "גיימינג חלק ב־1080p בכרטיס קצר של שני חריצים."), specs: { "gpu.name": "Novix RX 5060", "gpu.vram_gb": 8, "gpu.memory_type": "GDDR7", "gpu.bus_bit": 128, "gpu.boost_mhz": 2500, "gpu.tgp_w": 145, "gpu.recommended_psu_w": 550, "gpu.power_connector": "1× 8-pin", "gpu.pcie_8pin": 1, "gpu.length_mm": 240, "gpu.slots": 2, "storage.pcie_gen": 5, "release.year": 2025 }, variants: [{ sku: "NVX-5060-8G", price: 1349, cost: 1080, stock: 8 }] },
  { slug: "novix-rx-5070-12g", brand: "novix", category: "gpus", name: "Novix RX 5070 12G", serial: "SERIAL", featured: true, finish: "graphite", age: 120, specs: { "gpu.name": "Novix RX 5070", "gpu.vram_gb": 12, "gpu.memory_type": "GDDR7", "gpu.bus_bit": 192, "gpu.boost_mhz": 2510, "gpu.tgp_w": 250, "gpu.recommended_psu_w": 650, "gpu.power_connector": "16-pin (12V-2x6)", "gpu.pcie_8pin": 0, "gpu.length_mm": 300, "gpu.slots": 2.5, "storage.pcie_gen": 5, "release.year": 2025 }, variants: [{ sku: "NVX-5070-12G", price: 2599, compareAt: 2899, cost: 2150, stock: 5 }] },
  { slug: "novix-rx-5070ti-16g", brand: "novix", category: "gpus", name: "Novix RX 5070 Ti 16G", serial: "SERIAL", finish: "graphite", age: 110, specs: { "gpu.name": "Novix RX 5070 Ti", "gpu.vram_gb": 16, "gpu.memory_type": "GDDR7", "gpu.bus_bit": 256, "gpu.boost_mhz": 2450, "gpu.tgp_w": 300, "gpu.recommended_psu_w": 750, "gpu.power_connector": "16-pin (12V-2x6)", "gpu.pcie_8pin": 0, "gpu.length_mm": 330, "gpu.slots": 3, "storage.pcie_gen": 5, "release.year": 2025 }, variants: [{ sku: "NVX-5070TI-16G", price: 3699, cost: 3050, stock: 3 }] },
  { slug: "novix-rx-5090-32g", brand: "novix", category: "gpus", name: "Novix RX 5090 32G", serial: "SERIAL", finish: "graphite", age: 140, tagline: t("32 GB for 4K gaming, rendering and local AI models.", "32 جيجا لألعاب 4K والتصيير ونماذج الذكاء الاصطناعي المحلية.", "32GB לגיימינג 4K, רינדור ומודלי בינה מלאכותית מקומיים."), specs: { "gpu.name": "Novix RX 5090", "gpu.vram_gb": 32, "gpu.memory_type": "GDDR7", "gpu.bus_bit": 512, "gpu.boost_mhz": 2410, "gpu.tgp_w": 575, "gpu.recommended_psu_w": 1000, "gpu.power_connector": "16-pin (12V-2x6)", "gpu.pcie_8pin": 0, "gpu.length_mm": 357, "gpu.slots": 3.5, "storage.pcie_gen": 5, "release.year": 2025 }, variants: [{ sku: "NVX-5090-32G", price: 10999, cost: 9400, stock: 1 }] },

  // ── Memory ──
  { slug: "memora-velocity-ddr5-32", brand: "memora", category: "memory", name: "Memora Velocity DDR5 32 GB (2×16) 6000", finish: "circuit", age: 220, specs: { "ram.type": "DDR5", "ram.capacity_gb": 32, "ram.modules": 2, "ram.speed_mts": 6000, "ram.cas": 30, "ram.height_mm": 42 }, variants: [{ sku: "MEM-VEL-D5-32-6000", price: 449, cost: 330, stock: 20 }] },
  { slug: "memora-velocity-ddr5-64", brand: "memora", category: "memory", name: "Memora Velocity DDR5 64 GB (2×32) 6000", finish: "circuit", age: 220, specs: { "ram.type": "DDR5", "ram.capacity_gb": 64, "ram.modules": 2, "ram.speed_mts": 6000, "ram.cas": 30, "ram.height_mm": 42 }, variants: [{ sku: "MEM-VEL-D5-64-6000", price: 899, cost: 690, stock: 8 }] },
  { slug: "memora-titan-ddr5-48-rgb", brand: "memora", category: "memory", name: "Memora Titan RGB DDR5 48 GB (2×24) 7200", finish: "circuit", age: 100, specs: { "ram.type": "DDR5", "ram.capacity_gb": 48, "ram.modules": 2, "ram.speed_mts": 7200, "ram.cas": 34, "ram.height_mm": 56 }, variants: [{ sku: "MEM-TTN-D5-48-7200", price: 799, cost: 600, stock: 6 }] },
  { slug: "memora-core-ddr4-16", brand: "memora", category: "memory", name: "Memora Core DDR4 16 GB (2×8) 3200", finish: "circuit", age: 700, specs: { "ram.type": "DDR4", "ram.capacity_gb": 16, "ram.modules": 2, "ram.speed_mts": 3200, "ram.cas": 16, "ram.height_mm": 34 }, variants: [{ sku: "MEM-CORE-D4-16-3200", price: 199, cost: 140, stock: 18 }] },

  // ── Motherboards ──
  { slug: "ferro-b850-wifi", brand: "ferro", category: "motherboards", name: "Ferro B850 WiFi", finish: "circuit", age: 200, specs: { "mb.socket": "AM5", "mb.chipset": "B850", "mb.form_factor": "ATX", "mb.memory_type": "DDR5", "mb.memory_slots": 4, "mb.max_memory_gb": 192, "mb.max_memory_mts": 8000, "mb.m2_slots": 3, "mb.sata_ports": 4, "mb.overclocking": true, "mb.max_cpu_tdp_w": 170, "mb.bios_ready": ["Zentra 9000", "Zentra 7000"], "mb.bios_flashback": true, "mb.wifi": true }, variants: [{ sku: "FER-B850-WIFI", price: 899, cost: 690, stock: 7 }] },
  { slug: "ferro-a620m", brand: "ferro", category: "motherboards", name: "Ferro A620M", finish: "circuit", age: 400, tagline: t("An entry board for 65 W AM5 processors.", "لوحة أساسية لمعالجات AM5 بقدرة 65 واط.", "לוח בסיסי למעבדי AM5 של 65 וואט."), specs: { "mb.socket": "AM5", "mb.chipset": "A620", "mb.form_factor": "Micro-ATX", "mb.memory_type": "DDR5", "mb.memory_slots": 2, "mb.max_memory_gb": 96, "mb.max_memory_mts": 6400, "mb.m2_slots": 1, "mb.sata_ports": 4, "mb.overclocking": false, "mb.max_cpu_tdp_w": 88, "mb.bios_ready": ["Zentra 7000"], "mb.bios_flashback": false, "mb.wifi": false }, variants: [{ sku: "FER-A620M", price: 449, cost: 330, stock: 9 }] },
  { slug: "ferro-x870e-ultra", brand: "ferro", category: "motherboards", name: "Ferro X870E Ultra", finish: "circuit", age: 150, specs: { "mb.socket": "AM5", "mb.chipset": "X870E", "mb.form_factor": "ATX", "mb.memory_type": "DDR5", "mb.memory_slots": 4, "mb.max_memory_gb": 256, "mb.max_memory_mts": 8400, "mb.m2_slots": 4, "mb.sata_ports": 4, "mb.overclocking": true, "mb.max_cpu_tdp_w": 230, "mb.bios_ready": ["Zentra 9000"], "mb.bios_flashback": true, "mb.wifi": true }, variants: [{ sku: "FER-X870E-ULTRA", price: 1799, cost: 1420, stock: 3 }] },
  { slug: "ferro-b550", brand: "ferro", category: "motherboards", name: "Ferro B550", finish: "circuit", age: 800, specs: { "mb.socket": "AM4", "mb.chipset": "B550", "mb.form_factor": "ATX", "mb.memory_type": "DDR4", "mb.memory_slots": 4, "mb.max_memory_gb": 128, "mb.max_memory_mts": 4400, "mb.m2_slots": 2, "mb.sata_ports": 6, "mb.overclocking": true, "mb.max_cpu_tdp_w": 142, "mb.bios_ready": ["Zentra 5000"], "mb.bios_flashback": false, "mb.wifi": false }, variants: [{ sku: "FER-B550", price: 499, cost: 370, stock: 6 }] },
  { slug: "ferro-z890-itx", brand: "ferro", category: "motherboards", name: "Ferro Z890-I", finish: "circuit", age: 180, specs: { "mb.socket": "LGA1851", "mb.chipset": "Z890", "mb.form_factor": "Mini-ITX", "mb.memory_type": "DDR5", "mb.memory_slots": 2, "mb.max_memory_gb": 96, "mb.max_memory_mts": 8800, "mb.m2_slots": 2, "mb.sata_ports": 2, "mb.overclocking": true, "mb.max_cpu_tdp_w": 253, "mb.bios_ready": ["Helix Series 2"], "mb.bios_flashback": true, "mb.wifi": true }, variants: [{ sku: "FER-Z890-I", price: 1299, cost: 1020, stock: 3 }] },
  { slug: "ferro-b760m", brand: "ferro", category: "motherboards", name: "Ferro B760M", finish: "circuit", age: 600, specs: { "mb.socket": "LGA1700", "mb.chipset": "B760", "mb.form_factor": "Micro-ATX", "mb.memory_type": "DDR5", "mb.memory_slots": 4, "mb.max_memory_gb": 192, "mb.max_memory_mts": 7200, "mb.m2_slots": 2, "mb.sata_ports": 4, "mb.overclocking": false, "mb.max_cpu_tdp_w": 125, "mb.bios_ready": ["Helix 13th gen", "Helix 12th gen"], "mb.bios_flashback": false, "mb.wifi": true }, variants: [{ sku: "FER-B760M", price: 649, cost: 500, stock: 5 }] },

  // ── Power, cooling, cases ──
  { slug: "vantor-pulse-650-gold", brand: "vantor", category: "power-supplies", name: "Vantor Pulse 650 Gold", finish: "graphite", age: 400, specs: { "psu.wattage": 650, "psu.efficiency": "80 PLUS Gold", "psu.form_factor": "ATX", "psu.modular": "Semi-modular", "psu.pcie_16pin": 0, "psu.pcie_8pin": 2 }, variants: [{ sku: "VAN-PLS-650G", price: 349, cost: 250, stock: 10 }] },
  { slug: "vantor-pulse-850-gold", brand: "vantor", category: "power-supplies", name: "Vantor Pulse 850 Gold", finish: "graphite", age: 300, specs: { "psu.wattage": 850, "psu.efficiency": "80 PLUS Gold", "psu.form_factor": "ATX", "psu.modular": "Fully modular", "psu.pcie_16pin": 1, "psu.pcie_8pin": 3 }, variants: [{ sku: "VAN-PLS-850G", price: 549, cost: 400, stock: 8 }] },
  { slug: "vantor-titan-1200-platinum", brand: "vantor", category: "power-supplies", name: "Vantor Titan 1200 Platinum", finish: "graphite", age: 250, specs: { "psu.wattage": 1200, "psu.efficiency": "80 PLUS Platinum", "psu.form_factor": "ATX", "psu.modular": "Fully modular", "psu.pcie_16pin": 1, "psu.pcie_8pin": 4 }, variants: [{ sku: "VAN-TTN-1200P", price: 1149, cost: 880, stock: 3 }] },
  { slug: "vantor-mini-750-sfx", brand: "vantor", category: "power-supplies", name: "Vantor Mini 750 SFX", finish: "graphite", age: 260, specs: { "psu.wattage": 750, "psu.efficiency": "80 PLUS Gold", "psu.form_factor": "SFX", "psu.modular": "Fully modular", "psu.pcie_16pin": 1, "psu.pcie_8pin": 2 }, variants: [{ sku: "VAN-MINI-750SFX", price: 649, cost: 490, stock: 4 }] },
  { slug: "vantor-frost-120", brand: "vantor", category: "cooling", name: "Vantor Frost 120", finish: "copper", age: 500, specs: { "cooler.type": "Air", "cooler.sockets": ALL_SOCKETS, "cooler.height_mm": 155, "cooler.tdp_rating_w": 180, "cooler.ram_clearance_mm": 45 }, variants: [{ sku: "VAN-FRS-120", price: 149, cost: 95, stock: 16 }] },
  { slug: "vantor-frost-dual-140", brand: "vantor", category: "cooling", name: "Vantor Frost Dual 140", finish: "copper", age: 300, specs: { "cooler.type": "Air", "cooler.sockets": ALL_SOCKETS, "cooler.height_mm": 165, "cooler.tdp_rating_w": 250, "cooler.ram_clearance_mm": 38 }, variants: [{ sku: "VAN-FRS-D140", price: 349, cost: 250, stock: 6 }] },
  { slug: "vantor-glacier-240", brand: "vantor", category: "cooling", name: "Vantor Glacier 240", finish: "copper", age: 280, specs: { "cooler.type": "Liquid (AIO)", "cooler.sockets": ALL_SOCKETS, "cooler.radiator_mm": 240, "cooler.tdp_rating_w": 250 }, variants: [{ sku: "VAN-GLC-240", price: 399, cost: 290, stock: 7 }] },
  { slug: "vantor-glacier-360", brand: "vantor", category: "cooling", name: "Vantor Glacier 360", finish: "copper", age: 280, specs: { "cooler.type": "Liquid (AIO)", "cooler.sockets": ALL_SOCKETS, "cooler.radiator_mm": 360, "cooler.tdp_rating_w": 300 }, variants: [{ sku: "VAN-GLC-360", price: 599, cost: 440, stock: 5 }] },
  { slug: "vantor-shell-m", brand: "vantor", category: "pc-cases", name: "Vantor Shell M", finish: "glass", age: 350, specs: { "case.type": "Mid tower", "case.form_factors": ["ATX", "Micro-ATX", "Mini-ITX"], "case.max_gpu_mm": 380, "case.max_cooler_mm": 170, "case.radiators": ["240", "280", "360"], "case.psu_form": "ATX", "case.bays_25": 2, "case.bays_35": 2, "build.material": "Steel, tempered glass", "build.height_mm": 480, "build.width_mm": 230, "build.depth_mm": 465, "build.weight_g": 7800 }, variants: [{ sku: "VAN-SHL-M-BK", options: { color: "Black" }, color: colors.black, price: 399, cost: 280, stock: 8 }, { sku: "VAN-SHL-M-WH", options: { color: "White" }, color: colors.white, price: 419, cost: 295, stock: 5 }] },
  { slug: "vantor-shell-compact", brand: "vantor", category: "pc-cases", name: "Vantor Shell Compact", finish: "glass", age: 350, specs: { "case.type": "Mini tower", "case.form_factors": ["Micro-ATX", "Mini-ITX"], "case.max_gpu_mm": 320, "case.max_cooler_mm": 160, "case.radiators": ["240"], "case.psu_form": "ATX", "case.bays_25": 2, "case.bays_35": 1, "build.material": "Steel, mesh", "build.height_mm": 410, "build.width_mm": 210, "build.depth_mm": 400, "build.weight_g": 5600 }, variants: [{ sku: "VAN-SHL-C", price: 299, cost: 210, stock: 6 }] },
  { slug: "vantor-shell-sff", brand: "vantor", category: "pc-cases", name: "Vantor Shell SFF", finish: "aluminium", age: 200, specs: { "case.type": "Small form factor", "case.form_factors": ["Mini-ITX"], "case.max_gpu_mm": 330, "case.max_cooler_mm": 70, "case.radiators": ["240"], "case.psu_form": "SFX", "case.bays_25": 2, "case.bays_35": 0, "build.material": "Aluminium", "build.height_mm": 330, "build.width_mm": 175, "build.depth_mm": 370, "build.weight_g": 3900 }, variants: [{ sku: "VAN-SHL-SFF", price: 549, cost: 400, stock: 3 }] },

  // ── Storage ──
  { slug: "strato-nx5", brand: "strato", category: "storage", name: "Strato NX5 PCIe 5.0 SSD", finish: "graphite", age: 160, tagline: t("Up to 14,000 MB/s for games and large projects.", "حتى 14,000 ميغابايت/ث للألعاب والمشاريع الكبيرة.", "עד 14,000MB/s למשחקים ולפרויקטים גדולים."), specs: { "storage.type": "NVMe SSD", "storage.interface": "M.2 NVMe", "storage.form_factor": "M.2 2280", "storage.pcie_gen": 5, "storage.read_mbs": 14000, "storage.write_mbs": 12000 }, variants: grid("STR-NX5", [{ key: "capacity", values: [{ label: "1 TB", code: "1T", specs: { "storage.capacity_gb": 1024 } }, { label: "2 TB", code: "2T", add: 500, specs: { "storage.capacity_gb": 2048 } }, { label: "4 TB", code: "4T", add: 1600, specs: { "storage.capacity_gb": 4096 } }] }], 699, 0.74, 8) },
  { slug: "strato-nx4", brand: "strato", category: "storage", name: "Strato NX4 PCIe 4.0 SSD", finish: "graphite", age: 400, specs: { "storage.type": "NVMe SSD", "storage.interface": "M.2 NVMe", "storage.form_factor": "M.2 2280", "storage.pcie_gen": 4, "storage.read_mbs": 7000, "storage.write_mbs": 6500 }, variants: grid("STR-NX4", [{ key: "capacity", values: [{ label: "1 TB", code: "1T", specs: { "storage.capacity_gb": 1024 } }, { label: "2 TB", code: "2T", add: 250, specs: { "storage.capacity_gb": 2048 } }] }], 349, 0.72, 14) },
  { slug: "strato-sata-ssd-1tb", brand: "strato", category: "storage", name: "Strato S3 SATA SSD 1 TB", finish: "graphite", age: 800, specs: { "storage.capacity_gb": 1024, "storage.type": "SATA SSD", "storage.interface": "SATA", "storage.form_factor": '2.5"', "storage.read_mbs": 560, "storage.write_mbs": 530 }, variants: [{ sku: "STR-S3-1T", price: 279, cost: 200, stock: 12 }] },
  { slug: "strato-vault-hdd-8tb", brand: "strato", category: "storage", name: "Strato Vault HDD 8 TB", finish: "graphite", age: 600, specs: { "storage.capacity_gb": 8192, "storage.type": "HDD", "storage.interface": "SATA", "storage.form_factor": '3.5"', "storage.read_mbs": 260, "storage.write_mbs": 260 }, variants: [{ sku: "STR-VLT-8T", price: 899, cost: 680, stock: 4 }] },
  { slug: "strato-go-portable-2tb", brand: "strato", category: "storage", name: "Strato Go Portable SSD 2 TB", finish: "aluminium", age: 300, specs: { "storage.capacity_gb": 2048, "storage.type": "Portable SSD", "storage.interface": "USB-C", "storage.form_factor": "External", "storage.read_mbs": 2000, "storage.write_mbs": 2000 }, variants: [{ sku: "STR-GO-2T", price: 599, cost: 440, stock: 9 }] },

  // ── Audio ──
  { slug: "echoform-halo-max", brand: "echoform", category: "headphones", name: "Echoform Halo Max", featured: true, finish: "aluminium", age: 60, tagline: t("Strong noise cancelling and 30 hours per charge.", "عزل ضوضاء قوي و30 ساعة لكل شحنة.", "סינון רעשים חזק ו־30 שעות לטעינה."), specs: { "audio.form": "Over-ear", "audio.anc": true, "audio.driver_mm": 40, "audio.battery_h": 30, "audio.codecs": "AAC, LDAC", "audio.multipoint": true, "conn.bluetooth": "5.3", "charging.wired_w": 10, "build.weight_g": 254 }, variants: [{ sku: "ECH-HLM-BK", options: { color: "Black" }, color: colors.black, price: 1499, cost: 1080, stock: 8 }, { sku: "ECH-HLM-SA", options: { color: "Sand" }, color: colors.sand, price: 1499, cost: 1080, stock: 5 }] },
  { slug: "echoform-pods-pro", brand: "echoform", category: "headphones", name: "Echoform Pods Pro", finish: "ceramic", age: 90, specs: { "audio.form": "In-ear", "audio.anc": true, "audio.driver_mm": 11, "audio.battery_h": 8, "audio.codecs": "AAC, LC3", "audio.multipoint": true, "conn.bluetooth": "5.4", "build.ip_rating": "IP54", "build.weight_g": 5 }, variants: [{ sku: "ECH-PDP-WH", options: { color: "White" }, color: colors.white, price: 899, compareAt: 999, cost: 620, stock: 14 }] },
  { slug: "echoform-studio-on", brand: "echoform", category: "headphones", name: "Echoform Studio On", finish: "aluminium", age: 300, specs: { "audio.form": "On-ear", "audio.anc": false, "audio.driver_mm": 40, "audio.battery_h": 60, "audio.codecs": "SBC, AAC", "audio.multipoint": false, "conn.bluetooth": "5.3", "build.weight_g": 190 }, variants: [{ sku: "ECH-STO-BL", options: { color: "Blue" }, color: colors.blue, price: 299, cost: 200, stock: 11 }] },
  { slug: "echoform-boom-go", brand: "echoform", category: "speakers", name: "Echoform Boom Go", finish: "graphite", age: 200, specs: { "audio.form": "Portable speaker", "audio.power_w": 20, "audio.battery_h": 15, "conn.bluetooth": "5.3", "build.ip_rating": "IP67", "build.weight_g": 540 }, variants: [{ sku: "ECH-BGO-SG", options: { color: "Sage" }, color: colors.sage, price: 349, cost: 240, stock: 10 }, { sku: "ECH-BGO-EM", options: { color: "Ember" }, color: colors.ember, price: 349, cost: 240, stock: 7 }] },
  { slug: "echoform-arc-soundbar", brand: "echoform", category: "speakers", name: "Echoform Arc Soundbar", finish: "graphite", age: 150, specs: { "audio.form": "Soundbar", "audio.power_w": 250, "conn.wifi": "Wi-Fi 6", "conn.bluetooth": "5.3", "build.weight_g": 3200 }, variants: [{ sku: "ECH-ARC-SB", price: 1999, cost: 1480, stock: 4 }] },
  { slug: "echoform-home-mini", brand: "echoform", category: "speakers", name: "Echoform Home Mini", finish: "ceramic", age: 400, specs: { "audio.form": "Smart speaker", "audio.power_w": 15, "conn.wifi": "Wi-Fi 6", "conn.bluetooth": "5.0", "build.weight_g": 380 }, variants: [{ sku: "ECH-HMN", price: 249, cost: 170, stock: 9 }] },

  // ── Monitors & TVs ──
  { slug: "prismo-vision-27-qhd", brand: "prismo", category: "monitors", name: "Prismo Vision 27 QHD 180 Hz", serial: "SERIAL", featured: true, finish: "graphite", age: 140, specs: { "display.size_in": 27, "display.res_w": 2560, "display.res_h": 1440, "display.refresh_hz": 180, "display.panel": "IPS", "display.response_ms": 1, "display.brightness_nits": 400, "display.hdr": "HDR400", "display.adaptive_sync": "Adaptive sync (VRR)", "display.curved": false, "conn.ports": "DisplayPort 1.4, 2× HDMI 2.0, USB-C 65 W", "build.weight_g": 5200 }, variants: [{ sku: "PRS-V27Q-180", price: 1299, cost: 950, stock: 7 }] },
  { slug: "prismo-vision-32-4k-oled", brand: "prismo", category: "monitors", name: "Prismo Vision 32 4K OLED 240 Hz", serial: "SERIAL", finish: "graphite", age: 50, tagline: t("Perfect blacks at 4K and 240 Hz.", "أسود مثالي بدقة 4K و240 هرتز.", "שחור מושלם ב־4K ו־240 הרץ."), specs: { "display.size_in": 32, "display.res_w": 3840, "display.res_h": 2160, "display.refresh_hz": 240, "display.panel": "OLED", "display.response_ms": 0.03, "display.brightness_nits": 1000, "display.hdr": "HDR True Black 400", "display.adaptive_sync": "Adaptive sync", "display.curved": false, "conn.ports": "DisplayPort 2.1, 2× HDMI 2.1, USB-C 90 W", "build.weight_g": 6800 }, variants: [{ sku: "PRS-V32-4KO-240", price: 4999, cost: 3950, stock: 3 }] },
  { slug: "prismo-arc-34-uw", brand: "prismo", category: "monitors", name: "Prismo Arc 34 Ultrawide", serial: "SERIAL", finish: "graphite", age: 220, specs: { "display.size_in": 34, "display.res_w": 3440, "display.res_h": 1440, "display.refresh_hz": 165, "display.panel": "VA", "display.response_ms": 1, "display.brightness_nits": 350, "display.hdr": "HDR400", "display.adaptive_sync": "Adaptive sync", "display.curved": true, "conn.ports": "2× DisplayPort, 2× HDMI", "build.weight_g": 7400 }, variants: [{ sku: "PRS-ARC34-UW", price: 1899, cost: 1420, stock: 4 }] },
  { slug: "prismo-office-24", brand: "prismo", category: "monitors", name: "Prismo Office 24", serial: "SERIAL", finish: "graphite", age: 500, specs: { "display.size_in": 24, "display.res_w": 1920, "display.res_h": 1080, "display.refresh_hz": 100, "display.panel": "IPS", "display.response_ms": 5, "display.brightness_nits": 250, "display.curved": false, "conn.ports": "HDMI, VGA", "build.weight_g": 3100 }, variants: [{ sku: "PRS-OFF24", price: 499, cost: 350, stock: 15 }] },
  { slug: "prismo-cinema-oled", brand: "prismo", category: "tvs", name: "Prismo Cinema OLED", serial: "SERIAL", featured: true, finish: "graphite", age: 70, tagline: t("Dolby Vision OLED in 55, 65 and 77 inches.", "تلفاز OLED مع Dolby Vision بقياسات 55 و65 و77 إنش.", "OLED עם Dolby Vision ב־55, 65 ו־77 אינץ'."), specs: { "display.res_w": 3840, "display.res_h": 2160, "display.refresh_hz": 120, "display.panel": "OLED", "display.hdr": "Dolby Vision, HDR10+, HLG", "os.name": "Prismo TV OS", "conn.ports": "4× HDMI 2.1, 2× USB, Ethernet, optical", "conn.wifi": "Wi-Fi 6" }, variants: grid("PRS-CIN-OLED", [{ key: "size", values: [{ label: "55 inch", code: "55", specs: { "display.size_in": 55, "build.weight_g": 18900 } }, { label: "65 inch", code: "65", add: 2000, specs: { "display.size_in": 65, "build.weight_g": 22500 } }, { label: "77 inch", code: "77", add: 7000, specs: { "display.size_in": 77, "build.weight_g": 33000 } }] }], 5999, 0.8, 2) },
  { slug: "prismo-view-55-miniled", brand: "prismo", category: "tvs", name: "Prismo View 55 Mini-LED", serial: "SERIAL", finish: "graphite", age: 160, specs: { "display.size_in": 55, "display.res_w": 3840, "display.res_h": 2160, "display.refresh_hz": 144, "display.panel": "Mini-LED", "display.hdr": "HDR10+, HLG", "os.name": "Prismo TV OS", "conn.ports": "4× HDMI 2.1, 2× USB, Ethernet", "conn.wifi": "Wi-Fi 6", "build.weight_g": 17500 }, variants: [{ sku: "PRS-VIEW55-ML", price: 3999, compareAt: 4499, cost: 3100, stock: 4 }] },

  // ── Gaming ──
  { slug: "playforge-nexus-5", brand: "playforge", category: "consoles", name: "Playforge Nexus 5", serial: "SERIAL", featured: true, finish: "ceramic", age: 100, specs: { "storage.capacity_gb": 1024, "console.max_res": "4K at 120 Hz", "display.refresh_hz": 120, "conn.wifi": "Wi-Fi 6", "build.weight_g": 3900 }, variants: [{ sku: "PLF-NX5-DISC", options: { edition: "Disc" }, color: colors.white, price: 2299, cost: 1900, stock: 6, specs: { "console.disc": true } }, { sku: "PLF-NX5-DIG", options: { edition: "Digital" }, color: colors.white, price: 1999, cost: 1650, stock: 4, specs: { "console.disc": false } }], accessories: ["playforge-wave-controller", "playforge-charge-dock"] },
  { slug: "playforge-pocket", brand: "playforge", category: "consoles", name: "Playforge Pocket", serial: "SERIAL", finish: "ceramic", age: 60, specs: { "storage.capacity_gb": 512, "console.max_res": "1080p", "display.refresh_hz": 120, "console.disc": false, "conn.wifi": "Wi-Fi 6E", "build.weight_g": 640 }, variants: [{ sku: "PLF-POCKET-512", price: 2499, cost: 2050, stock: 3 }] },
  { slug: "playforge-wave-controller", brand: "playforge", category: "gaming-accessories", name: "Playforge Wave Controller", finish: "ceramic", age: 100, specs: { "conn.wireless": true, "peripheral.battery_h": 40, "fit.models": ["Playforge Nexus 5", "Windows PC"], "build.weight_g": 280 }, variants: [{ sku: "PLF-WAVE-WH", options: { color: "White" }, color: colors.white, price: 299, cost: 210, stock: 12 }, { sku: "PLF-WAVE-MN", options: { color: "Midnight" }, color: colors.midnight, price: 299, cost: 210, stock: 8 }] },
  { slug: "playforge-charge-dock", brand: "playforge", category: "gaming-accessories", name: "Playforge Charge Dock", finish: "ceramic", age: 100, specs: { "conn.wireless": false, "fit.models": ["Playforge Wave Controller"], "build.weight_g": 160 }, variants: [{ sku: "PLF-DOCK", price: 149, cost: 95, stock: 10 }] },

  // ── Accessories ──
  { slug: "tactis-k75-mech", brand: "tactis", category: "keyboards", name: "Tactis K75 Mechanical", finish: "aluminium", age: 120, specs: { "kb.switch": "Linear, hot-swappable", "conn.wireless": true, "conn.bluetooth": "5.1", "peripheral.battery_h": 200, "build.weight_g": 820 }, variants: [{ sku: "TAC-K75-HE", options: { layout: "Hebrew/English" }, price: 599, cost: 420, stock: 7, specs: { "kb.layout": "Hebrew/English" } }, { sku: "TAC-K75-AR", options: { layout: "Arabic/English" }, price: 599, cost: 420, stock: 6, specs: { "kb.layout": "Arabic/English" } }] },
  { slug: "tactis-slim-keys", brand: "tactis", category: "keyboards", name: "Tactis Slim Keys", finish: "aluminium", age: 300, specs: { "kb.switch": "Scissor", "conn.wireless": true, "conn.bluetooth": "5.0", "peripheral.battery_h": 180, "build.weight_g": 450 }, variants: [{ sku: "TAC-SLIM-HE", options: { layout: "Hebrew/English" }, price: 249, cost: 170, stock: 12, specs: { "kb.layout": "Hebrew/English" } }, { sku: "TAC-SLIM-AR", options: { layout: "Arabic/English" }, price: 249, cost: 170, stock: 10, specs: { "kb.layout": "Arabic/English" } }] },
  { slug: "tactis-viper-air", brand: "tactis", category: "mice", name: "Tactis Viper Air", finish: "carbon", age: 140, specs: { "mouse.dpi": 32000, "conn.wireless": true, "peripheral.battery_h": 90, "build.weight_g": 55 }, variants: [{ sku: "TAC-VPR-AIR", price: 399, cost: 280, stock: 9 }] },
  { slug: "tactis-office-glide", brand: "tactis", category: "mice", name: "Tactis Office Glide", finish: "aluminium", age: 600, specs: { "mouse.dpi": 4000, "conn.wireless": true, "peripheral.battery_h": 2000, "build.weight_g": 95 }, variants: [{ sku: "TAC-OFF-GLD", price: 99, cost: 60, stock: 25 }] },
  { slug: "joulo-gan-65", brand: "joulo", category: "chargers", name: "Joulo GaN 65 W", finish: "ceramic", age: 400, specs: { "power.output_w": 65, "power.ports": "2× USB-C, 1× USB-A", "power.pd": true, "build.weight_g": 110 }, variants: [{ sku: "JOU-GAN65", price: 179, cost: 110, stock: 30 }] },
  { slug: "joulo-gan-140", brand: "joulo", category: "chargers", name: "Joulo GaN 140 W", finish: "ceramic", age: 250, specs: { "power.output_w": 140, "power.ports": "3× USB-C, 1× USB-A", "power.pd": true, "build.weight_g": 290 }, variants: [{ sku: "JOU-GAN140", price: 349, cost: 230, stock: 12 }] },
  { slug: "joulo-usbc-240w-2m", brand: "joulo", category: "cables", name: "Joulo USB-C cable 240 W, 2 m", finish: "ceramic", age: 400, specs: { "cable.connectors": "USB-C to USB-C", "cable.length_m": 2, "cable.max_w": 240, "cable.data_gbps": 0.48 }, variants: [{ sku: "JOU-C2C-240-2M", price: 79, cost: 40, stock: 40 }] },
  { slug: "joulo-usb4-1m", brand: "joulo", category: "cables", name: "Joulo USB4 cable 40 Gb/s, 1 m", finish: "ceramic", age: 300, specs: { "cable.connectors": "USB-C to USB-C (USB4)", "cable.length_m": 1, "cable.max_w": 240, "cable.data_gbps": 40 }, variants: [{ sku: "JOU-USB4-1M", price: 149, cost: 90, stock: 18 }] },
  { slug: "joulo-volt-20k", brand: "joulo", category: "power-banks", name: "Joulo Volt 20,000 mAh", finish: "aluminium", age: 200, specs: { "power.capacity_mah": 20000, "power.output_w": 65, "power.ports": "2× USB-C, 1× USB-A", "power.pd": true, "build.weight_g": 420 }, variants: [{ sku: "JOU-VOLT-20K", price: 249, cost: 165, stock: 16 }] },
  { slug: "joulo-mag-10k", brand: "joulo", category: "power-banks", name: "Joulo Mag 10,000 mAh", finish: "aluminium", age: 200, specs: { "power.capacity_mah": 10000, "power.output_w": 20, "power.ports": "1× USB-C, magnetic wireless 15 W", "power.pd": true, "build.weight_g": 220 }, variants: [{ sku: "JOU-MAG-10K", price: 179, cost: 115, stock: 2 }] },
  { slug: "shieldline-clear-mag-nova-x-pro", brand: "shieldline", category: "phone-cases", name: "Shieldline Clear Mag case for Nova X Pro", finish: "glass", age: 20, specs: { "fit.models": ["Aurion Nova X Pro"], "fit.magnetic": true, "build.material": "Polycarbonate and TPU" }, variants: [{ sku: "SHL-CLRM-NXP", price: 149, cost: 60, stock: 25 }] },
  { slug: "shieldline-armor-nova-x", brand: "shieldline", category: "phone-cases", name: "Shieldline Armor case for Nova X", finish: "carbon", age: 60, specs: { "fit.models": ["Aurion Nova X"], "fit.magnetic": true, "build.material": "Aramid fibre" }, variants: [{ sku: "SHL-ARM-NX", price: 199, cost: 85, stock: 14 }] },
  { slug: "shieldline-sleeve-flow-7", brand: "shieldline", category: "phone-cases", name: "Shieldline Silicone case for Flow 7 / 7 Max", finish: "ceramic", age: 40, specs: { "fit.models": ["Veyra Flow 7", "Veyra Flow 7 Max"], "fit.magnetic": false, "build.material": "Silicone" }, variants: [{ sku: "SHL-SIL-F7", price: 79, cost: 30, stock: 20 }] },
  { slug: "shieldline-glass-nova-x-pro", brand: "shieldline", category: "screen-protectors", name: "Shieldline Glass for Nova X Pro", finish: "glass", age: 20, specs: { "fit.models": ["Aurion Nova X Pro"], "build.material": "Tempered glass 9H" }, variants: [{ sku: "SHL-GLS-NXP", price: 99, cost: 25, stock: 30 }] },
  { slug: "shieldline-glass-slate-11", brand: "shieldline", category: "screen-protectors", name: "Shieldline Paper-feel film for Slate 11", finish: "glass", age: 90, specs: { "fit.models": ["Aurion Slate 11"], "build.material": "Matte film" }, variants: [{ sku: "SHL-PPR-SL11", price: 129, cost: 40, stock: 12 }] },

  // ── Networking & smart home ──
  { slug: "meshly-orbit-be", brand: "meshly", category: "networking", name: "Meshly Orbit BE Mesh (Wi-Fi 7)", finish: "ceramic", age: 80, tagline: t("Fast Wi-Fi in every room of a large flat or house.", "واي فاي سريع في كل غرفة لشقة أو منزل كبير.", "Wi-Fi מהיר בכל חדר בדירה או בבית גדול."), specs: { "net.standard": "Wi-Fi 7", "net.max_mbps": 11500, "net.mesh": true, "net.lan_ports": "3× 2.5 GbE per unit" }, variants: [{ sku: "MSH-ORB-BE-2", options: { pack: "2 units" }, price: 1499, cost: 1100, stock: 5, specs: { "net.coverage_m2": 400 } }, { sku: "MSH-ORB-BE-3", options: { pack: "3 units" }, price: 2099, cost: 1550, stock: 3, specs: { "net.coverage_m2": 600 } }] },
  { slug: "meshly-axe-router", brand: "meshly", category: "networking", name: "Meshly AXE Router (Wi-Fi 6E)", finish: "ceramic", age: 300, specs: { "net.standard": "Wi-Fi 6E", "net.max_mbps": 5400, "net.mesh": false, "net.lan_ports": "4× 1 GbE", "net.coverage_m2": 150 }, variants: [{ sku: "MSH-AXE-RTR", price: 499, cost: 350, stock: 9 }] },
  { slug: "meshly-sense-camera", brand: "meshly", category: "smart-home", name: "Meshly Sense indoor camera", finish: "ceramic", age: 150, specs: { "smart.protocols": ["Wi-Fi", "Matter"], "smart.hub_required": false, "conn.wifi": "Wi-Fi 6" }, variants: [{ sku: "MSH-SNS-CAM", price: 249, cost: 160, stock: 10 }] },
  { slug: "meshly-smart-plug-2", brand: "meshly", category: "smart-home", name: "Meshly Smart Plug (2-pack)", finish: "ceramic", age: 150, specs: { "smart.protocols": ["Matter", "Thread"], "smart.hub_required": false, "conn.bluetooth": "5.0" }, variants: [{ sku: "MSH-PLUG-2", price: 149, cost: 90, stock: 15 }] },

  // ── Software ──
  { slug: "clearsoft-os-pro", brand: "clearsoft", category: "software", name: "Clearsoft OS Pro (licence)", finish: "glass", age: 500, specs: { "os.name": "Clearsoft OS Pro" }, variants: [{ sku: "CLR-OS-PRO", price: 549, cost: 400, stock: 30 }] },
  { slug: "clearsoft-office-1y", brand: "clearsoft", category: "software", name: "Clearsoft Office, 1 year", finish: "glass", age: 500, specs: {}, variants: [{ sku: "CLR-OFF-1Y", price: 299, cost: 210, stock: 30 }] },

  // ── Spare parts and services (sold at the till and used by the repair lab, not shown online) ──
  { slug: "part-nova-x-pro-screen", brand: "aurion", category: "spare-parts", name: "Screen assembly – Aurion Nova X Pro", internal: true, specs: { "fit.models": ["Aurion Nova X Pro"] }, variants: [{ sku: "PRT-SCR-NXP", price: 999, cost: 520, stock: 4 }] },
  { slug: "part-nova-x-battery", brand: "aurion", category: "spare-parts", name: "Battery – Aurion Nova X / X Pro", internal: true, specs: { "fit.models": ["Aurion Nova X", "Aurion Nova X Pro"] }, variants: [{ sku: "PRT-BAT-NX", price: 249, cost: 110, stock: 8 }] },
  { slug: "part-flow-7-usb-port", brand: "veyra", category: "spare-parts", name: "USB-C port board – Veyra Flow 7", internal: true, specs: { "fit.models": ["Veyra Flow 7"] }, variants: [{ sku: "PRT-USB-F7", price: 149, cost: 45, stock: 6 }] },
  { slug: "service-repair", brand: "orbyte", category: "services", name: "Repair (charged from the repair ticket)", internal: true, service: true, specs: {}, variants: [{ sku: "SRV-REPAIR", price: 0, cost: 0 }] },
  { slug: "service-data-transfer", brand: "orbyte", category: "services", name: "Data transfer to a new device", internal: true, service: true, specs: {}, variants: [{ sku: "SRV-DATA", price: 99, cost: 0 }] },
  { slug: "service-pc-assembly", brand: "orbyte", category: "services", name: "PC assembly, BIOS update and stress test", internal: true, service: true, specs: {}, variants: [{ sku: "SRV-PC-ASM", price: 249, cost: 0 }] },
];

/** A short description from the product's family, in each language. */
export function describe(kind: CategoryKind, name: string): LocalizedText {
  const family: Record<string, LocalizedText> = {
    handheld: t(`${name} is a demonstration product. Its figures show how the store presents a device: open the specifications to compare it with others, check which branch has it today, or reserve it for pickup.`, `${name} منتج تجريبي. أرقامه توضّح كيف يعرض المتجر الجهاز: افتح المواصفات لمقارنته بغيره، وتحقّق من الفرع الذي يتوفر فيه اليوم، أو احجزه للاستلام.`, `${name} הוא מוצר הדגמה. הנתונים שלו מראים איך החנות מציגה מכשיר: פתחו את המפרט כדי להשוות, בדקו באיזה סניף הוא זמין היום, או שריינו לאיסוף.`),
    computer: t(`${name} is a demonstration product. Every computer we sell is checked in our lab before it leaves; the specifications below are examples that show how the comparison and filters work.`, `${name} منتج تجريبي. كل حاسوب نبيعه يُفحص في مختبرنا قبل خروجه؛ المواصفات أدناه أمثلة توضّح كيف تعمل المقارنة والفلاتر.`, `${name} הוא מוצר הדגמה. כל מחשב שאנחנו מוכרים נבדק במעבדה לפני שהוא יוצא; המפרט שלהלן הוא דוגמה שמראה איך ההשוואה והמסננים עובדים.`),
    component: t(`${name} is a demonstration part. Add it to the PC builder to see the compatibility checks: socket, memory type, size and power are checked with the values on this page.`, `${name} قطعة تجريبية. أضفها إلى أداة تجميع الحاسوب لترى فحوص التوافق: المقبس ونوع الذاكرة والحجم والطاقة تُفحص بالقيم في هذه الصفحة.`, `${name} הוא רכיב הדגמה. הוסיפו אותו לבונה המחשבים כדי לראות את בדיקות התאימות: סוקט, סוג זיכרון, גודל והספק נבדקים לפי הערכים בדף הזה.`),
    audio: t(`${name} is a demonstration product. Come and listen in any branch: every audio product on display can be tried.`, `${name} منتج تجريبي. تعال واستمع في أي فرع: كل منتجات الصوت المعروضة قابلة للتجربة.`, `${name} הוא מוצר הדגמה. בואו להאזין בכל סניף: כל מוצרי האודיו בתצוגה זמינים לניסיון.`),
    display: t(`${name} is a demonstration product. Screen figures such as brightness and response time are examples, not measurements.`, `${name} منتج تجريبي. أرقام الشاشة مثل السطوع وزمن الاستجابة أمثلة وليست قياسات.`, `${name} הוא מוצר הדגמה. נתוני המסך כמו בהירות וזמן תגובה הם דוגמאות, לא מדידות.`),
    accessory: t(`${name} is a demonstration product.`, `${name} منتج تجريبي.`, `${name} הוא מוצר הדגמה.`),
  };
  const layout: Record<string, string> = { PHONE: "handheld", TABLET: "handheld", WATCH: "handheld", LAPTOP: "computer", DESKTOP: "computer", GAMING_PC: "computer", CONSOLE: "computer", CPU: "component", GPU: "component", RAM: "component", MOTHERBOARD: "component", PSU: "component", COOLER: "component", PC_CASE: "component", STORAGE: "component", HEADPHONES: "audio", SPEAKER: "audio", MONITOR: "display", TV: "display" };
  return family[layout[kind] ?? "accessory"]!;
}

export const REVIEW_TEXTS: { rating: number; locale: "ar" | "he" | "en"; author: string; title: string; body: string }[] = [
  { rating: 5, locale: "ar", author: "سامر", title: "ممتاز", body: "وصل في اليوم التالي، والموظف في الفرع شرح لي كل الإعدادات. (مراجعة تجريبية)" },
  { rating: 4, locale: "he", author: "נועה", title: "טוב מאוד", body: "עובד מצוין, רק הייתי שמחה לעוד צבעים. (ביקורת הדגמה)" },
  { rating: 5, locale: "en", author: "Daniel", title: "Exactly as described", body: "The specifications on the page matched what I got. Pickup took five minutes. (demo review)" },
  { rating: 3, locale: "ar", author: "ليان", title: "جيد", body: "المنتج جيد لكن العلبة كانت متضررة قليلاً، الفرع بدّلها فوراً. (مراجعة تجريبية)" },
  { rating: 5, locale: "he", author: "אורי", title: "שירות מעולה", body: "קניתי בחנות והעבירו לי את כל המידע מהטלפון הישן. (ביקורת הדגמה)" },
  { rating: 4, locale: "en", author: "Maya", title: "Good value", body: "Quiet and fast. The comparison table helped me choose. (demo review)" },
];
