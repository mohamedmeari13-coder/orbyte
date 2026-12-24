import type { CategoryKind } from "./categories";
import type { Locale, LocalizedText } from "./locales";

/**
 * The specification dictionary. Every technical fact a product can carry is declared here once:
 * its type and unit, its name in three languages, whether a higher or lower value is better, how
 * the listing filters it, and (for the terms shoppers ask about) a plain-language explanation.
 * Products store values against these keys; comparison, filters, search and the PC builder all
 * read the same keys. The database keeps a copy (SpecDefinition) so the admin can edit wording.
 */
export type SpecType = "number" | "text" | "bool" | "enum" | "list";
export type SpecGroup =
  | "general"
  | "display"
  | "performance"
  | "graphics"
  | "memory"
  | "storage"
  | "battery"
  | "camera"
  | "connectivity"
  | "audio"
  | "build"
  | "compatibility"
  | "power";

export interface SpecDef {
  key: string;
  group: SpecGroup;
  type: SpecType;
  unit?: string;
  label: LocalizedText;
  /** Plain-language explanation shown next to the term. */
  help?: LocalizedText;
  better?: "higher" | "lower";
  /** How the listing filters this field. */
  filter?: "range" | "options" | "bool";
  options?: readonly string[];
  /** Decimal places when displayed. */
  digits?: number;
}

const L = (en: string, ar: string, he: string): LocalizedText => ({ en, ar, he });

function s(key: string, group: SpecGroup, type: SpecType, label: LocalizedText, extra: Partial<SpecDef> = {}): SpecDef {
  return { key, group, type, label, ...extra };
}

export const SPEC_GROUP_LABELS: Record<SpecGroup, LocalizedText> = {
  general: L("General", "عام", "כללי"),
  display: L("Display", "الشاشة", "מסך"),
  performance: L("Performance", "الأداء", "ביצועים"),
  graphics: L("Graphics", "الرسومات", "גרפיקה"),
  memory: L("Memory", "الذاكرة", "זיכרון"),
  storage: L("Storage", "التخزين", "אחסון"),
  battery: L("Battery & charging", "البطارية والشحن", "סוללה וטעינה"),
  camera: L("Cameras", "الكاميرات", "מצלמות"),
  connectivity: L("Connectivity", "الاتصال", "קישוריות"),
  audio: L("Sound", "الصوت", "סאונד"),
  build: L("Design & build", "التصميم والهيكل", "עיצוב ומבנה"),
  compatibility: L("Compatibility", "التوافق", "תאימות"),
  power: L("Power", "الطاقة", "חשמל"),
};

const SOCKETS = ["AM4", "AM5", "LGA1700", "LGA1851"] as const;
const FORM_FACTORS = ["E-ATX", "ATX", "Micro-ATX", "Mini-ITX"] as const;

export const SPECS: readonly SpecDef[] = [
  // ── General ──
  s("release.year", "general", "number", L("Release year", "سنة الإصدار", "שנת השקה"), { better: "higher" }),
  s("os.name", "general", "text", L("Operating system", "نظام التشغيل", "מערכת הפעלה"), { filter: "options" }),
  s("chip.name", "performance", "text", L("Processor", "المعالج", "מעבד"), {
    help: L(
      "The main chip that runs the device. Newer generations are usually faster and use less power.",
      "الشريحة الرئيسية التي تشغّل الجهاز. الأجيال الأحدث عادةً أسرع وأقل استهلاكًا للطاقة.",
      "השבב הראשי שמפעיל את המכשיר. דורות חדשים יותר בדרך כלל מהירים וחסכוניים יותר.",
    ),
  }),

  // ── Display ──
  s("display.size_in", "display", "number", L("Screen size", "حجم الشاشة", "גודל מסך"), { unit: "in", filter: "range", digits: 1 }),
  s("display.res_w", "display", "number", L("Horizontal resolution", "الدقة الأفقية", "רזולוציה אופקית"), { unit: "px", better: "higher" }),
  s("display.res_h", "display", "number", L("Vertical resolution", "الدقة العمودية", "רזולוציה אנכית"), { unit: "px", better: "higher" }),
  s("display.refresh_hz", "display", "number", L("Refresh rate", "معدل التحديث", "קצב רענון"), {
    unit: "Hz",
    better: "higher",
    filter: "options",
    help: L(
      "How many times per second the picture is redrawn. 120 Hz and above makes scrolling and games look smoother than 60 Hz.",
      "عدد مرات إعادة رسم الصورة في الثانية. 120 هرتز فأكثر يجعل التمرير والألعاب أنعم من 60 هرتز.",
      "כמה פעמים בשנייה התמונה מתרעננת. ‏120 הרץ ומעלה נותנים גלילה ומשחקים חלקים יותר מ־60 הרץ.",
    ),
  }),
  s("display.panel", "display", "enum", L("Panel type", "نوع اللوحة", "סוג פאנל"), {
    filter: "options",
    options: ["OLED", "Mini-LED", "IPS", "VA", "TN", "LCD"],
    help: L(
      "OLED lights each pixel on its own for true blacks and strong contrast. IPS gives accurate colour from any angle. VA has deeper blacks than IPS. Mini-LED backlights get very bright.",
      "OLED يضيء كل بكسل وحده فيعطي أسودًا حقيقيًا وتباينًا قويًا. IPS يعطي ألوانًا دقيقة من أي زاوية. VA أسوده أعمق من IPS. إضاءة Mini-LED شديدة السطوع.",
      "ב־OLED כל פיקסל מאיר בעצמו – שחור אמיתי וניגודיות חזקה. IPS נותן צבעים מדויקים מכל זווית. ל־VA שחור עמוק יותר מ־IPS. תאורת Mini-LED בהירה מאוד.",
    ),
  }),
  s("display.brightness_nits", "display", "number", L("Peak brightness", "أقصى سطوع", "בהירות שיא"), {
    unit: "nits",
    better: "higher",
    help: L(
      "Brightness in nits (candelas per square metre). Above about 1,000 nits stays readable in direct sun.",
      "السطوع بوحدة النِّت. ما يزيد عن نحو 1000 نِت يبقى مقروءًا تحت الشمس المباشرة.",
      "בהירות ביחידות ניט. מעל כ־1,000 ניט המסך קריא גם בשמש ישירה.",
    ),
  }),
  s("display.hdr", "display", "text", L("HDR", "HDR", "HDR"), {
    help: L(
      "High Dynamic Range: brighter highlights and more detail in shadows when the content supports it.",
      "النطاق الديناميكي العالي: إضاءات أسطع وتفاصيل أكثر في الظلال عندما يدعم المحتوى ذلك.",
      "טווח דינמי גבוה: הדגשות בהירות יותר ויותר פרטים בצללים כשהתוכן תומך בכך.",
    ),
  }),
  s("display.response_ms", "display", "number", L("Response time", "زمن الاستجابة", "זמן תגובה"), {
    unit: "ms",
    better: "lower",
    digits: 1,
    help: L(
      "How fast a pixel changes colour. Lower means less blur in fast games.",
      "سرعة تغيّر لون البكسل. الأقل يعني تشويشًا أقل في الألعاب السريعة.",
      "כמה מהר פיקסל מחליף צבע. נמוך יותר = פחות מריחה במשחקים מהירים.",
    ),
  }),
  s("display.adaptive_sync", "display", "text", L("Adaptive sync", "المزامنة التكيفية", "סנכרון אדפטיבי"), {
    help: L(
      "The screen follows the graphics card's frame rate, which removes tearing and stutter.",
      "تتبع الشاشة معدل إطارات بطاقة الرسومات، فيختفي التمزق والتقطّع.",
      "המסך מתאים את עצמו לקצב הפריימים של כרטיס המסך ומעלים קריעה וגמגום.",
    ),
  }),
  s("display.curved", "display", "bool", L("Curved", "منحنية", "קעור"), { filter: "bool" }),

  // ── Performance: CPU ──
  s("cpu.cores", "performance", "number", L("CPU cores", "أنوية المعالج", "ליבות מעבד"), {
    better: "higher",
    filter: "range",
    help: L(
      "Independent processing units. More cores help with video editing, compiling code and multitasking.",
      "وحدات معالجة مستقلة. الأنوية الأكثر تفيد في تحرير الفيديو وبناء الشيفرة وتعدد المهام.",
      "יחידות עיבוד עצמאיות. יותר ליבות עוזרות בעריכת וידאו, הידור קוד וריבוי משימות.",
    ),
  }),
  s("cpu.threads", "performance", "number", L("Threads", "المسارات", "תהליכונים"), { better: "higher" }),
  s("cpu.base_ghz", "performance", "number", L("Base clock", "التردد الأساسي", "תדר בסיס"), { unit: "GHz", better: "higher", digits: 1 }),
  s("cpu.boost_ghz", "performance", "number", L("Boost clock", "تردد التعزيز", "תדר טורבו"), {
    unit: "GHz",
    better: "higher",
    digits: 1,
    help: L(
      "The highest speed a core reaches for short bursts. It matters most for games and single-threaded apps.",
      "أعلى سرعة تبلغها النواة لفترات قصيرة. تهم أكثر في الألعاب والتطبيقات أحادية المسار.",
      "המהירות הגבוהה ביותר שליבה מגיעה אליה לפרקי זמן קצרים. חשובה בעיקר למשחקים.",
    ),
  }),
  s("cpu.cache_mb", "performance", "number", L("Cache", "الذاكرة المخبئية", "זיכרון מטמון"), { unit: "MB", better: "higher" }),
  s("cpu.socket", "compatibility", "enum", L("Socket", "المقبس", "תושבת"), {
    filter: "options",
    options: SOCKETS,
    help: L(
      "The physical connector between processor and motherboard. Both must have the same socket.",
      "الموصل الفعلي بين المعالج واللوحة الأم. يجب أن يكون المقبس نفسه في الاثنين.",
      "המחבר הפיזי בין המעבד ללוח האם. שניהם חייבים באותה תושבת.",
    ),
  }),
  s("cpu.tdp_w", "power", "number", L("TDP", "TDP", "TDP"), {
    unit: "W",
    better: "lower",
    help: L(
      "Thermal Design Power: the heat the cooler must remove at sustained load. It is a guide to power draw, not an exact figure.",
      "القدرة الحرارية التصميمية: الحرارة التي على المبرّد إزالتها تحت الحمل المستمر. هي دليل على استهلاك الطاقة لا رقم دقيق.",
      "הספק תכנון תרמי: החום שהקירור צריך לפנות בעומס מתמשך. מדד לצריכת חשמל, לא מספר מדויק.",
    ),
  }),
  s("cpu.igpu", "graphics", "bool", L("Integrated graphics", "رسومات مدمجة", "גרפיקה מובנית"), {
    filter: "bool",
    help: L(
      "The processor can drive a screen without a separate graphics card.",
      "يستطيع المعالج تشغيل شاشة دون بطاقة رسومات منفصلة.",
      "המעבד יכול להפעיל מסך בלי כרטיס מסך נפרד.",
    ),
  }),
  s("cpu.memory_types", "compatibility", "list", L("Supported memory", "الذاكرة المدعومة", "זיכרון נתמך")),
  s("cpu.unlocked", "performance", "bool", L("Unlocked for overclocking", "قابل لكسر السرعة", "פתוח להאצה")),
  s("cpu.cooler_included", "general", "bool", L("Cooler in the box", "مبرّد ضمن العلبة", "קירור באריזה")),
  s("cpu.generation", "compatibility", "text", L("Generation", "الجيل", "דור")),

  // ── Graphics ──
  s("gpu.name", "graphics", "text", L("Graphics", "الرسومات", "גרפיקה")),
  s("gpu.vram_gb", "graphics", "number", L("Video memory", "ذاكرة الفيديو", "זיכרון וידאו"), {
    unit: "GB",
    better: "higher",
    filter: "options",
    help: L(
      "VRAM: the graphics card's own memory for textures. High resolutions and new games need more.",
      "VRAM: ذاكرة بطاقة الرسومات الخاصة بالخامات. الدقة العالية والألعاب الجديدة تحتاج أكثر.",
      "VRAM: הזיכרון של כרטיס המסך עבור טקסטורות. רזולוציות גבוהות ומשחקים חדשים צריכים יותר.",
    ),
  }),
  s("gpu.memory_type", "graphics", "text", L("Memory type", "نوع الذاكرة", "סוג זיכרון")),
  s("gpu.bus_bit", "graphics", "number", L("Memory bus", "ناقل الذاكرة", "רוחב פס זיכרון"), { unit: "bit", better: "higher" }),
  s("gpu.boost_mhz", "graphics", "number", L("Boost clock", "تردد التعزيز", "תדר טורבו"), { unit: "MHz", better: "higher" }),
  s("gpu.tgp_w", "power", "number", L("Board power", "قدرة البطاقة", "הספק כרטיס"), {
    unit: "W",
    help: L(
      "The most power the graphics card is designed to draw. The power supply must cover it.",
      "أقصى طاقة صُممت البطاقة لسحبها. يجب أن يغطيها مزوّد الطاقة.",
      "ההספק המרבי שכרטיס המסך מתוכנן למשוך. ספק הכוח חייב לכסות אותו.",
    ),
  }),
  s("gpu.length_mm", "compatibility", "number", L("Card length", "طول البطاقة", "אורך כרטיס"), { unit: "mm" }),
  s("gpu.slots", "compatibility", "number", L("Slot width", "عرض الفتحات", "רוחב חריצים"), { unit: "slots", digits: 1 }),
  s("gpu.power_connector", "compatibility", "text", L("Power connector", "موصل الطاقة", "מחבר חשמל")),
  s("gpu.pcie_8pin", "compatibility", "number", L("8-pin connectors needed", "موصلات 8-pin المطلوبة", "מחברי 8-pin נדרשים")),
  s("gpu.recommended_psu_w", "power", "number", L("Recommended power supply", "مزوّد الطاقة الموصى به", "ספק מומלץ"), { unit: "W" }),

  // ── Memory ──
  s("memory.ram_gb", "memory", "number", L("RAM", "الذاكرة العشوائية", "זיכרון RAM"), {
    unit: "GB",
    better: "higher",
    filter: "options",
    help: L(
      "Working memory for open apps and tabs. 16 GB suits most people; 32 GB helps with editing and development.",
      "ذاكرة العمل للتطبيقات والألسنة المفتوحة. 16 جيجابايت تكفي أغلب الناس؛ 32 تفيد في التحرير والبرمجة.",
      "זיכרון עבודה לאפליקציות ולשוניות פתוחות. ‏16GB מתאים לרוב; ‏32GB עוזר בעריכה ופיתוח.",
    ),
  }),
  s("memory.type", "memory", "text", L("Memory type", "نوع الذاكرة", "סוג זיכרון")),
  s("ram.type", "compatibility", "enum", L("Memory generation", "جيل الذاكرة", "דור זיכרון"), {
    filter: "options",
    options: ["DDR4", "DDR5"],
    help: L(
      "DDR4 and DDR5 are not interchangeable: the motherboard accepts one of them only.",
      "DDR4 وDDR5 غير قابلين للتبادل: اللوحة الأم تقبل واحدًا منهما فقط.",
      "DDR4 ו־DDR5 אינם חלופיים: לוח האם מקבל רק אחד מהם.",
    ),
  }),
  s("ram.capacity_gb", "memory", "number", L("Kit capacity", "سعة الطقم", "נפח ערכה"), { unit: "GB", better: "higher", filter: "options" }),
  s("ram.modules", "memory", "number", L("Modules in kit", "عدد الشرائح", "מספר מודולים")),
  s("ram.speed_mts", "memory", "number", L("Speed", "السرعة", "מהירות"), { unit: "MT/s", better: "higher", filter: "options" }),
  s("ram.cas", "memory", "number", L("CAS latency", "زمن CAS", "השהיית CAS"), {
    better: "lower",
    help: L(
      "Clock cycles the memory waits before answering. Lower is quicker at the same speed.",
      "دورات الساعة التي تنتظرها الذاكرة قبل الاستجابة. الأقل أسرع عند السرعة نفسها.",
      "מחזורי שעון שהזיכרון ממתין לפני תגובה. נמוך יותר מהיר יותר באותה מהירות.",
    ),
  }),
  s("ram.height_mm", "compatibility", "number", L("Module height", "ارتفاع الشريحة", "גובה מודול"), { unit: "mm" }),

  // ── Storage ──
  s("storage.capacity_gb", "storage", "number", L("Storage", "سعة التخزين", "נפח אחסון"), {
    unit: "GB",
    better: "higher",
    filter: "options",
  }),
  s("storage.type", "storage", "enum", L("Drive type", "نوع القرص", "סוג כונן"), {
    filter: "options",
    options: ["NVMe SSD", "SATA SSD", "HDD", "UFS", "Portable SSD"],
    help: L(
      "NVMe SSDs are several times faster than SATA SSDs; hard disks (HDD) are slowest but cheapest per terabyte.",
      "أقراص NVMe أسرع بعدة أضعاف من SATA SSD؛ الأقراص الصلبة HDD الأبطأ لكنها الأرخص لكل تيرابايت.",
      "כונני NVMe מהירים פי כמה מ־SATA SSD; דיסק קשיח (HDD) איטי אך זול לכל טרה.",
    ),
  }),
  s("storage.interface", "compatibility", "enum", L("Interface", "الواجهة", "ממשק"), {
    filter: "options",
    options: ["M.2 NVMe", "SATA", "USB-C", "Thunderbolt"],
  }),
  s("storage.form_factor", "compatibility", "enum", L("Form factor", "الحجم", "גורם צורה"), { options: ["M.2 2280", "2.5\"", "3.5\"", "External"] }),
  s("storage.read_mbs", "storage", "number", L("Sequential read", "القراءة المتتابعة", "קריאה רציפה"), { unit: "MB/s", better: "higher" }),
  s("storage.write_mbs", "storage", "number", L("Sequential write", "الكتابة المتتابعة", "כתיבה רציפה"), { unit: "MB/s", better: "higher" }),
  s("storage.pcie_gen", "storage", "number", L("PCIe generation", "جيل PCIe", "דור PCIe"), {
    better: "higher",
    help: L(
      "PCI Express links the drive or card to the motherboard. Each generation doubles the bandwidth; newer parts still work in older slots at the slower speed.",
      "PCI Express يصل القرص أو البطاقة باللوحة الأم. كل جيل يضاعف عرض النطاق؛ والقطع الأحدث تعمل في الفتحات الأقدم بالسرعة الأبطأ.",
      "PCI Express מחבר כונן או כרטיס ללוח האם. כל דור מכפיל רוחב פס; רכיב חדש עובד בחריץ ישן במהירות הנמוכה.",
    ),
  }),
  s("storage.expandable", "storage", "bool", L("Memory card slot", "منفذ بطاقة ذاكرة", "חריץ כרטיס זיכרון"), { filter: "bool" }),

  // ── Battery & charging ──
  s("battery.mah", "battery", "number", L("Battery capacity", "سعة البطارية", "קיבולת סוללה"), {
    unit: "mAh",
    better: "higher",
    filter: "range",
    help: L(
      "Charge the battery holds, in milliamp-hours. Compare it between similar devices only: screen and chip efficiency change real battery life.",
      "الشحنة التي تحملها البطارية بالملي أمبير ساعة. قارن بين أجهزة متشابهة فقط: كفاءة الشاشة والمعالج تغيّر العمر الفعلي.",
      "המטען שהסוללה מחזיקה במיליאמפר-שעה. השוו רק בין מכשירים דומים: יעילות המסך והשבב משנה את זמן הסוללה בפועל.",
    ),
  }),
  s("battery.wh", "battery", "number", L("Battery", "البطارية", "סוללה"), {
    unit: "Wh",
    better: "higher",
    help: L(
      "Energy stored, in watt-hours: the fair way to compare laptop batteries.",
      "الطاقة المخزنة بالواط ساعة: الطريقة العادلة لمقارنة بطاريات الحواسيب المحمولة.",
      "האנרגיה האגורה בוואט-שעה: הדרך ההוגנת להשוות סוללות של מחשבים ניידים.",
    ),
  }),
  s("battery.life_h", "battery", "number", L("Battery life (manufacturer's figure)", "عمر البطارية (حسب الشركة المصنعة)", "חיי סוללה (לפי היצרן)"), {
    unit: "h",
    better: "higher",
  }),
  s("charging.wired_w", "battery", "number", L("Wired charging", "الشحن السلكي", "טעינה חוטית"), { unit: "W", better: "higher", filter: "range" }),
  s("charging.wireless_w", "battery", "number", L("Wireless charging", "الشحن اللاسلكي", "טעינה אלחוטית"), { unit: "W", better: "higher" }),

  // ── Cameras ──
  s("camera.main_mp", "camera", "number", L("Main camera", "الكاميرا الرئيسية", "מצלמה ראשית"), {
    unit: "MP",
    better: "higher",
    help: L(
      "Megapixels count detail, not quality on their own: sensor size and processing matter as much.",
      "الميغابكسل تقيس التفاصيل، لا الجودة وحدها: حجم المستشعر والمعالجة يهمّان بالقدر نفسه.",
      "מגה-פיקסלים מודדים פרטים, לא איכות לבדם: גודל החיישן והעיבוד חשובים באותה מידה.",
    ),
  }),
  s("camera.ultrawide_mp", "camera", "number", L("Ultra-wide camera", "كاميرا واسعة جدًا", "מצלמה רחבה במיוחד"), { unit: "MP", better: "higher" }),
  s("camera.tele_mp", "camera", "number", L("Telephoto camera", "كاميرا مقرّبة", "מצלמת טלה"), { unit: "MP", better: "higher" }),
  s("camera.optical_zoom_x", "camera", "number", L("Optical zoom", "التقريب البصري", "זום אופטי"), { unit: "×", better: "higher", digits: 1 }),
  s("camera.front_mp", "camera", "number", L("Front camera", "الكاميرا الأمامية", "מצלמה קדמית"), { unit: "MP", better: "higher" }),
  s("camera.video", "camera", "text", L("Video recording", "تسجيل الفيديو", "צילום וידאו")),

  // ── Connectivity ──
  s("conn.5g", "connectivity", "bool", L("5G", "5G", "5G"), { filter: "bool" }),
  s("conn.wifi", "connectivity", "enum", L("Wi-Fi", "Wi-Fi", "Wi-Fi"), {
    filter: "options",
    options: ["Wi-Fi 5", "Wi-Fi 6", "Wi-Fi 6E", "Wi-Fi 7"],
    help: L(
      "Wi-Fi 6E adds the 6 GHz band; Wi-Fi 7 combines bands for more speed and steadier links. The router must support it too.",
      "Wi-Fi 6E يضيف نطاق 6 جيجاهرتز؛ Wi-Fi 7 يجمع النطاقات لسرعة أعلى واتصال أثبت. يجب أن يدعمه الراوتر أيضًا.",
      "Wi-Fi 6E מוסיף את תחום 6GHz; ‏Wi-Fi 7 משלב תחומים למהירות ויציבות. גם הנתב צריך לתמוך.",
    ),
  }),
  s("conn.bluetooth", "connectivity", "text", L("Bluetooth", "بلوتوث", "בלוטות'")),
  s("conn.nfc", "connectivity", "bool", L("NFC (contactless pay)", "NFC (الدفع اللاتلامسي)", "NFC (תשלום ללא מגע)"), { filter: "bool" }),
  s("conn.esim", "connectivity", "bool", L("eSIM", "eSIM", "eSIM"), {
    filter: "bool",
    help: L(
      "A built-in digital SIM: the carrier activates your line without a plastic card.",
      "شريحة رقمية مدمجة: يفعّل المشغّل خطك دون بطاقة بلاستيكية.",
      "סים דיגיטלי מובנה: הספק מפעיל את הקו בלי כרטיס פלסטיק.",
    ),
  }),
  s("conn.ports", "connectivity", "text", L("Ports", "المنافذ", "חיבורים")),
  s("conn.usb", "connectivity", "text", L("USB", "USB", "USB")),
  s("conn.wireless", "connectivity", "bool", L("Wireless", "لاسلكي", "אלחוטי"), { filter: "bool" }),

  // ── Sound ──
  s("audio.form", "audio", "enum", L("Style", "الشكل", "סגנון"), { filter: "options", options: ["Over-ear", "On-ear", "In-ear", "Portable speaker", "Soundbar", "Smart speaker"] }),
  s("audio.anc", "audio", "bool", L("Active noise cancelling", "إلغاء الضوضاء النشط", "סינון רעשים אקטיבי"), {
    filter: "bool",
    help: L(
      "Microphones listen to outside noise and play the opposite wave to cancel it: ideal for flights and buses.",
      "ميكروفونات تلتقط الضجيج الخارجي وتبث موجة معاكسة لإلغائه: مثالي للطيران والحافلات.",
      "מיקרופונים קולטים רעש חיצוני ומשמיעים גל הפוך שמבטל אותו: מושלם לטיסות ולאוטובוסים.",
    ),
  }),
  s("audio.driver_mm", "audio", "number", L("Driver size", "حجم السماعة الداخلية", "גודל דרייבר"), { unit: "mm" }),
  s("audio.battery_h", "audio", "number", L("Listening time (manufacturer's figure)", "مدة الاستماع (حسب المصنّع)", "זמן האזנה (לפי היצרן)"), { unit: "h", better: "higher", filter: "range" }),
  s("audio.codecs", "audio", "text", L("Bluetooth codecs", "ترميزات البلوتوث", "קודקים"), {
    help: L(
      "How sound is compressed over Bluetooth. LDAC and aptX Adaptive carry more detail than the basic SBC and AAC, if the phone supports them.",
      "طريقة ضغط الصوت عبر البلوتوث. LDAC وaptX Adaptive تنقل تفاصيل أكثر من SBC وAAC إن دعمها الهاتف.",
      "איך הצליל נדחס בבלוטות'. LDAC ו־aptX Adaptive מעבירים יותר פרטים מ־SBC ו־AAC, אם הטלפון תומך.",
    ),
  }),
  s("audio.power_w", "audio", "number", L("Output power", "قدرة الإخراج", "הספק יציאה"), { unit: "W", better: "higher" }),
  s("audio.multipoint", "audio", "bool", L("Multipoint", "اتصال متعدد", "חיבור לשני מכשירים")),

  // ── Build ──
  s("build.ip_rating", "build", "text", L("Water & dust rating", "مقاومة الماء والغبار", "עמידות למים ואבק"), {
    help: L(
      "IP ratings: the first digit is dust (6 = sealed), the second water (7 = 1 m dip for 30 min, 8 = deeper as the maker states).",
      "تصنيف IP: الرقم الأول للغبار (6 = محكم)، والثاني للماء (7 = غمر متر لمدة 30 دقيقة، 8 = أعمق حسب المصنّع).",
      "דירוג IP: הספרה הראשונה לאבק (6 = אטום), השנייה למים (7 = טבילה למטר ל־30 דקות, 8 = עמוק יותר לפי היצרן).",
    ),
  }),
  s("build.material", "build", "text", L("Materials", "المواد", "חומרים")),
  s("build.height_mm", "build", "number", L("Height", "الارتفاع", "גובה"), { unit: "mm", digits: 1 }),
  s("build.width_mm", "build", "number", L("Width", "العرض", "רוחב"), { unit: "mm", digits: 1 }),
  s("build.depth_mm", "build", "number", L("Depth", "السماكة", "עובי"), { unit: "mm", digits: 1, better: "lower" }),
  s("build.weight_g", "build", "number", L("Weight", "الوزن", "משקל"), { unit: "g", better: "lower", filter: "range" }),

  // ── Motherboards ──
  s("mb.socket", "compatibility", "enum", L("CPU socket", "مقبس المعالج", "תושבת מעבד"), { filter: "options", options: SOCKETS }),
  s("mb.chipset", "compatibility", "text", L("Chipset", "الشريحة الرئيسية", "שבבים"), {
    filter: "options",
    help: L(
      "The board's controller chip. It decides overclocking, how many fast ports and drives the board offers.",
      "شريحة التحكم في اللوحة. تحدد كسر السرعة وعدد المنافذ والأقراص السريعة.",
      "שבב הבקר של הלוח. קובע האצה וכמה חיבורים וכוננים מהירים יש.",
    ),
  }),
  s("mb.form_factor", "compatibility", "enum", L("Form factor", "الحجم", "גורם צורה"), {
    filter: "options",
    options: FORM_FACTORS,
    help: L(
      "Board size standard. ATX is full size, Micro-ATX smaller, Mini-ITX the smallest. The case lists the sizes it fits.",
      "معيار حجم اللوحة. ATX كاملة، Micro-ATX أصغر، Mini-ITX الأصغر. يذكر الصندوق الأحجام التي يتسع لها.",
      "תקן גודל הלוח. ATX מלא, Micro-ATX קטן יותר, Mini-ITX הקטן ביותר. המארז מציין אילו גדלים נכנסים.",
    ),
  }),
  s("mb.memory_type", "compatibility", "enum", L("Memory type", "نوع الذاكرة", "סוג זיכרון"), { filter: "options", options: ["DDR4", "DDR5"] }),
  s("mb.memory_slots", "compatibility", "number", L("Memory slots", "فتحات الذاكرة", "חריצי זיכרון")),
  s("mb.max_memory_gb", "compatibility", "number", L("Maximum memory", "الحد الأقصى للذاكرة", "זיכרון מרבי"), { unit: "GB" }),
  s("mb.max_memory_mts", "compatibility", "number", L("Fastest memory supported", "أسرع ذاكرة مدعومة", "זיכרון מהיר ביותר נתמך"), { unit: "MT/s" }),
  s("mb.m2_slots", "compatibility", "number", L("M.2 slots", "فتحات M.2", "חריצי M.2"), { better: "higher" }),
  s("mb.sata_ports", "compatibility", "number", L("SATA ports", "منافذ SATA", "חיבורי SATA")),
  s("mb.overclocking", "compatibility", "bool", L("CPU overclocking", "كسر سرعة المعالج", "האצת מעבד")),
  s("mb.max_cpu_tdp_w", "compatibility", "number", L("Highest CPU TDP supported", "أعلى TDP مدعوم", "TDP מרבי נתמך"), { unit: "W" }),
  s("mb.bios_ready", "compatibility", "list", L("Ready out of the box for", "جاهزة مباشرة لـ", "מוכן מהקופסה עבור"), {
    help: L(
      "Processor generations the board's factory BIOS already supports. Newer chips may need a BIOS update first.",
      "أجيال المعالجات التي يدعمها BIOS المصنع. قد تحتاج الشرائح الأحدث إلى تحديث BIOS أولًا.",
      "דורות מעבדים שה־BIOS המקורי כבר תומך בהם. שבבים חדשים יותר עשויים לדרוש עדכון BIOS.",
    ),
  }),
  s("mb.bios_flashback", "compatibility", "bool", L("BIOS Flashback", "تحديث BIOS بلا معالج", "עדכון BIOS ללא מעבד"), {
    help: L(
      "Lets you update the BIOS from a USB stick with no processor fitted.",
      "يسمح بتحديث BIOS من ذاكرة USB دون تركيب معالج.",
      "מאפשר לעדכן BIOS מדיסק און קי בלי מעבד מותקן.",
    ),
  }),
  s("mb.wifi", "connectivity", "bool", L("Built-in Wi-Fi", "Wi-Fi مدمج", "Wi-Fi מובנה"), { filter: "bool" }),

  // ── Power supplies ──
  s("psu.wattage", "power", "number", L("Wattage", "القدرة", "הספק"), { unit: "W", better: "higher", filter: "options" }),
  s("psu.efficiency", "power", "enum", L("Efficiency rating", "تصنيف الكفاءة", "דירוג יעילות"), {
    filter: "options",
    options: ["80 PLUS", "80 PLUS Bronze", "80 PLUS Gold", "80 PLUS Platinum", "80 PLUS Titanium"],
    help: L(
      "80 PLUS levels certify how little power is lost as heat. Gold wastes noticeably less than Bronze.",
      "مستويات 80 PLUS تشهد بمقدار الطاقة المهدورة كحرارة. Gold يهدر أقل بوضوح من Bronze.",
      "דרגות 80 PLUS מאשרות כמה מעט חשמל הולך לאיבוד כחום. Gold מבזבז פחות במידה ניכרת מ־Bronze.",
    ),
  }),
  s("psu.form_factor", "compatibility", "enum", L("Form factor", "الحجم", "גורם צורה"), { options: ["ATX", "SFX"] }),
  s("psu.modular", "power", "enum", L("Cables", "الكابلات", "כבלים"), { options: ["Fully modular", "Semi-modular", "Fixed"] }),
  s("psu.pcie_16pin", "compatibility", "number", L("12V-2x6 (16-pin) connectors", "موصلات 12V-2x6 ‏(16-pin)", "מחברי 12V-2x6 ‏(16-pin)")),
  s("psu.pcie_8pin", "compatibility", "number", L("PCIe 8-pin connectors", "موصلات PCIe 8-pin", "מחברי PCIe 8-pin")),

  // ── Coolers ──
  s("cooler.type", "compatibility", "enum", L("Cooler type", "نوع المبرد", "סוג קירור"), {
    filter: "options",
    options: ["Air", "Liquid (AIO)"],
    help: L(
      "Air coolers are simple and quiet; all-in-one liquid coolers (AIO) move heat to a radiator, which the case must have room for.",
      "المبردات الهوائية بسيطة وهادئة؛ المبردات المائية المتكاملة (AIO) تنقل الحرارة إلى مشعاع يجب أن يتسع له الصندوق.",
      "קירור אוויר פשוט ושקט; קירור נוזלי סגור (AIO) מעביר חום לרדיאטור שצריך מקום במארז.",
    ),
  }),
  s("cooler.sockets", "compatibility", "list", L("Fits sockets", "يناسب المقابس", "מתאים לתושבות")),
  s("cooler.height_mm", "compatibility", "number", L("Cooler height", "ارتفاع المبرد", "גובה קירור"), { unit: "mm" }),
  s("cooler.radiator_mm", "compatibility", "number", L("Radiator size", "حجم المشعاع", "גודל רדיאטור"), { unit: "mm", filter: "options" }),
  s("cooler.tdp_rating_w", "compatibility", "number", L("Rated for CPUs up to", "مخصص لمعالجات حتى", "מתאים למעבדים עד"), { unit: "W", better: "higher" }),
  s("cooler.ram_clearance_mm", "compatibility", "number", L("Memory clearance", "خلوص الذاكرة", "מרווח לזיכרון"), { unit: "mm" }),

  // ── Cases ──
  s("case.form_factors", "compatibility", "list", L("Motherboards that fit", "اللوحات المناسبة", "לוחות שנכנסים")),
  s("case.max_gpu_mm", "compatibility", "number", L("Longest graphics card", "أطول بطاقة رسومات", "כרטיס מסך ארוך ביותר"), { unit: "mm", better: "higher" }),
  s("case.max_cooler_mm", "compatibility", "number", L("Tallest CPU cooler", "أطول مبرد معالج", "קירור מעבד גבוה ביותר"), { unit: "mm", better: "higher" }),
  s("case.radiators", "compatibility", "list", L("Radiator sizes supported", "أحجام المشعاع المدعومة", "גדלי רדיאטור נתמכים")),
  s("case.psu_form", "compatibility", "enum", L("Power supply size", "حجم مزوّد الطاقة", "גודל ספק"), { options: ["ATX", "SFX"] }),
  s("case.bays_25", "compatibility", "number", L("2.5\" drive bays", "حجرات أقراص 2.5\"", "מפרצי 2.5\"")),
  s("case.bays_35", "compatibility", "number", L("3.5\" drive bays", "حجرات أقراص 3.5\"", "מפרצי 3.5\"")),
  s("case.type", "build", "enum", L("Case size", "حجم الصندوق", "גודל מארז"), { filter: "options", options: ["Full tower", "Mid tower", "Mini tower", "Small form factor"] }),

  // ── Peripherals ──
  s("kb.switch", "general", "text", L("Switches", "المفاتيح", "מתגים")),
  s("kb.layout", "general", "text", L("Key legends", "لغات الأحرف", "שפות על המקשים"), { filter: "options" }),
  s("mouse.dpi", "general", "number", L("Sensor resolution", "دقة المستشعر", "רזולוציית חיישן"), { unit: "DPI", better: "higher" }),
  s("peripheral.battery_h", "battery", "number", L("Battery life (manufacturer's figure)", "عمر البطارية (حسب المصنّع)", "חיי סוללה (לפי היצרן)"), { unit: "h", better: "higher" }),

  // ── Power accessories ──
  s("power.output_w", "power", "number", L("Maximum output", "أقصى قدرة خرج", "הספק מרבי"), { unit: "W", better: "higher", filter: "range" }),
  s("power.capacity_mah", "power", "number", L("Capacity", "السعة", "קיבולת"), { unit: "mAh", better: "higher", filter: "range" }),
  s("power.ports", "connectivity", "text", L("Ports", "المنافذ", "חיבורים")),
  s("power.pd", "power", "bool", L("USB Power Delivery", "USB Power Delivery", "USB Power Delivery"), {
    filter: "bool",
    help: L(
      "The USB-C fast-charging standard: charger and device agree on the highest safe power both support.",
      "معيار الشحن السريع عبر USB-C: يتفق الشاحن والجهاز على أعلى قدرة آمنة يدعمانها.",
      "תקן הטעינה המהירה ב־USB-C: המטען והמכשיר מסכימים על ההספק הבטוח הגבוה ששניהם תומכים בו.",
    ),
  }),
  s("cable.length_m", "general", "number", L("Length", "الطول", "אורך"), { unit: "m", digits: 1, filter: "options" }),
  s("cable.connectors", "connectivity", "text", L("Connectors", "الموصلات", "מחברים"), { filter: "options" }),
  s("cable.data_gbps", "connectivity", "number", L("Data speed", "سرعة البيانات", "מהירות נתונים"), { unit: "Gb/s", better: "higher", digits: 1 }),
  s("cable.max_w", "power", "number", L("Charging power", "قدرة الشحن", "הספק טעינה"), { unit: "W", better: "higher" }),

  // ── Networking ──
  s("net.standard", "connectivity", "enum", L("Wi-Fi standard", "معيار Wi-Fi", "תקן Wi-Fi"), { filter: "options", options: ["Wi-Fi 6", "Wi-Fi 6E", "Wi-Fi 7"] }),
  s("net.max_mbps", "connectivity", "number", L("Combined Wi-Fi speed", "سرعة Wi-Fi المجمعة", "מהירות Wi-Fi משולבת"), { unit: "Mb/s", better: "higher" }),
  s("net.mesh", "connectivity", "bool", L("Mesh", "شبكة Mesh", "רשת Mesh"), {
    filter: "bool",
    help: L(
      "Several units work as one network so the signal reaches every room under one name.",
      "عدة وحدات تعمل كشبكة واحدة ليصل الإرسال كل الغرف باسم واحد.",
      "כמה יחידות פועלות כרשת אחת, והקליטה מגיעה לכל חדר תחת שם אחד.",
    ),
  }),
  s("net.lan_ports", "connectivity", "text", L("Wired ports", "المنافذ السلكية", "חיבורים קוויים")),
  s("net.coverage_m2", "connectivity", "number", L("Coverage (manufacturer's figure)", "التغطية (حسب المصنّع)", "כיסוי (לפי היצרן)"), { unit: "m²", better: "higher" }),

  // ── Smart home ──
  s("smart.protocols", "connectivity", "list", L("Works with", "يعمل مع", "עובד עם"), {
    filter: "options",
    help: L(
      "Matter is the shared smart-home standard: a Matter device works with any Matter controller, whatever the brand.",
      "Matter هو المعيار المشترك للمنزل الذكي: جهاز Matter يعمل مع أي وحدة تحكم Matter مهما كانت العلامة.",
      "Matter הוא התקן המשותף לבית חכם: מכשיר Matter עובד עם כל בקר Matter, ללא תלות ביצרן.",
    ),
  }),
  s("smart.hub_required", "compatibility", "bool", L("Needs a hub", "يحتاج إلى محطة تحكم", "דורש רכזת")),

  // ── Consoles & watches ──
  s("console.max_res", "display", "text", L("Maximum output", "أقصى دقة إخراج", "רזולוציה מרבית")),
  s("console.disc", "general", "bool", L("Disc drive", "مشغّل أقراص", "כונן דיסקים"), { filter: "bool" }),
  s("watch.case_mm", "build", "number", L("Case size", "حجم الإطار", "גודל שעון"), { unit: "mm", filter: "options" }),
  s("watch.gps", "connectivity", "bool", L("GPS", "GPS", "GPS"), { filter: "bool" }),
  s("watch.sensors", "general", "text", L("Health sensors", "مستشعرات الصحة", "חיישני בריאות")),

  // ── Accessories ──
  s("fit.models", "compatibility", "list", L("Fits", "يناسب", "מתאים ל")),
  s("fit.magnetic", "compatibility", "bool", L("Magnetic charging ring", "حلقة شحن مغناطيسية", "טבעת טעינה מגנטית"), { filter: "bool" }),
  s("refurb.battery_pct", "battery", "number", L("Battery health", "صحة البطارية", "בריאות סוללה"), { unit: "%", better: "higher" }),
];

export const SPEC_BY_KEY: ReadonlyMap<string, SpecDef> = new Map(SPECS.map((d) => [d.key, d]));

export function specDef(key: string): SpecDef | undefined {
  return SPEC_BY_KEY.get(key);
}

/** A stored value: numbers, text, yes/no or a list of words. */
export type SpecValue = number | string | boolean | string[];

/**
 * Which specifications each kind of product shows, in order. The first `compare` keys are the
 * comparison table's rows; `filters` are the listing's filter panel.
 */
export interface SpecTemplate {
  keys: readonly string[];
  filters: readonly string[];
  /** Up to six facts shown on the product card. */
  highlights: readonly string[];
}

const DIM = ["build.height_mm", "build.width_mm", "build.depth_mm", "build.weight_g"];

export const TEMPLATES: Partial<Record<CategoryKind, SpecTemplate>> = {
  PHONE: {
    keys: [
      "chip.name", "display.size_in", "display.res_w", "display.res_h", "display.refresh_hz", "display.panel", "display.brightness_nits",
      "memory.ram_gb", "storage.capacity_gb", "storage.expandable", "battery.mah", "charging.wired_w", "charging.wireless_w",
      "camera.main_mp", "camera.ultrawide_mp", "camera.tele_mp", "camera.optical_zoom_x", "camera.front_mp", "camera.video",
      "conn.5g", "conn.wifi", "conn.bluetooth", "conn.nfc", "conn.esim", "conn.usb", "build.ip_rating", "build.material", "os.name", ...DIM, "release.year",
    ],
    filters: ["storage.capacity_gb", "memory.ram_gb", "display.size_in", "display.refresh_hz", "battery.mah", "charging.wired_w", "conn.5g", "conn.esim", "storage.expandable"],
    highlights: ["display.size_in", "storage.capacity_gb", "battery.mah", "camera.main_mp", "charging.wired_w", "display.refresh_hz"],
  },
  TABLET: {
    keys: [
      "chip.name", "display.size_in", "display.res_w", "display.res_h", "display.refresh_hz", "display.panel", "memory.ram_gb", "storage.capacity_gb",
      "battery.mah", "charging.wired_w", "camera.main_mp", "camera.front_mp", "conn.5g", "conn.wifi", "conn.usb", "os.name", ...DIM, "release.year",
    ],
    filters: ["storage.capacity_gb", "display.size_in", "display.refresh_hz", "conn.5g"],
    highlights: ["display.size_in", "storage.capacity_gb", "display.refresh_hz", "battery.mah"],
  },
  LAPTOP: {
    keys: [
      "chip.name", "cpu.cores", "cpu.threads", "cpu.boost_ghz", "gpu.name", "gpu.vram_gb", "memory.ram_gb", "memory.type", "storage.capacity_gb", "storage.type",
      "display.size_in", "display.res_w", "display.res_h", "display.refresh_hz", "display.panel", "display.brightness_nits",
      "battery.wh", "battery.life_h", "charging.wired_w", "conn.wifi", "conn.ports", "kb.layout", "os.name", ...DIM, "release.year",
    ],
    filters: ["memory.ram_gb", "storage.capacity_gb", "display.size_in", "display.refresh_hz", "gpu.vram_gb", "cpu.cores", "build.weight_g", "kb.layout"],
    highlights: ["chip.name", "memory.ram_gb", "storage.capacity_gb", "display.size_in", "gpu.name", "build.weight_g"],
  },
  DESKTOP: {
    keys: ["chip.name", "cpu.cores", "cpu.threads", "cpu.boost_ghz", "gpu.name", "gpu.vram_gb", "memory.ram_gb", "memory.type", "storage.capacity_gb", "storage.type", "psu.wattage", "conn.wifi", "conn.ports", "os.name", ...DIM],
    filters: ["memory.ram_gb", "storage.capacity_gb", "gpu.vram_gb", "cpu.cores"],
    highlights: ["chip.name", "gpu.name", "memory.ram_gb", "storage.capacity_gb"],
  },
  CPU: {
    keys: ["cpu.socket", "cpu.generation", "cpu.cores", "cpu.threads", "cpu.base_ghz", "cpu.boost_ghz", "cpu.cache_mb", "cpu.tdp_w", "cpu.igpu", "cpu.memory_types", "cpu.unlocked", "cpu.cooler_included", "release.year"],
    filters: ["cpu.socket", "cpu.cores", "cpu.igpu"],
    highlights: ["cpu.socket", "cpu.cores", "cpu.boost_ghz", "cpu.tdp_w"],
  },
  GPU: {
    keys: ["gpu.name", "gpu.vram_gb", "gpu.memory_type", "gpu.bus_bit", "gpu.boost_mhz", "gpu.tgp_w", "gpu.recommended_psu_w", "gpu.power_connector", "gpu.pcie_8pin", "gpu.length_mm", "gpu.slots", "storage.pcie_gen", "release.year"],
    filters: ["gpu.vram_gb", "gpu.length_mm"],
    highlights: ["gpu.vram_gb", "gpu.tgp_w", "gpu.length_mm", "gpu.recommended_psu_w"],
  },
  RAM: {
    keys: ["ram.type", "ram.capacity_gb", "ram.modules", "ram.speed_mts", "ram.cas", "ram.height_mm"],
    filters: ["ram.type", "ram.capacity_gb", "ram.speed_mts"],
    highlights: ["ram.type", "ram.capacity_gb", "ram.speed_mts", "ram.cas"],
  },
  MOTHERBOARD: {
    keys: ["mb.socket", "mb.chipset", "mb.form_factor", "mb.memory_type", "mb.memory_slots", "mb.max_memory_gb", "mb.max_memory_mts", "mb.m2_slots", "mb.sata_ports", "mb.overclocking", "mb.max_cpu_tdp_w", "mb.bios_ready", "mb.bios_flashback", "mb.wifi"],
    filters: ["mb.socket", "mb.form_factor", "mb.memory_type", "mb.chipset", "mb.wifi"],
    highlights: ["mb.socket", "mb.chipset", "mb.form_factor", "mb.memory_type"],
  },
  PSU: {
    keys: ["psu.wattage", "psu.efficiency", "psu.form_factor", "psu.modular", "psu.pcie_16pin", "psu.pcie_8pin"],
    filters: ["psu.wattage", "psu.efficiency"],
    highlights: ["psu.wattage", "psu.efficiency", "psu.modular"],
  },
  COOLER: {
    keys: ["cooler.type", "cooler.sockets", "cooler.height_mm", "cooler.radiator_mm", "cooler.tdp_rating_w", "cooler.ram_clearance_mm"],
    filters: ["cooler.type", "cooler.radiator_mm"],
    highlights: ["cooler.type", "cooler.tdp_rating_w", "cooler.height_mm"],
  },
  PC_CASE: {
    keys: ["case.type", "case.form_factors", "case.max_gpu_mm", "case.max_cooler_mm", "case.radiators", "case.psu_form", "case.bays_25", "case.bays_35", "build.material", ...DIM],
    filters: ["case.type"],
    highlights: ["case.type", "case.max_gpu_mm", "case.max_cooler_mm"],
  },
  STORAGE: {
    keys: ["storage.capacity_gb", "storage.type", "storage.interface", "storage.form_factor", "storage.pcie_gen", "storage.read_mbs", "storage.write_mbs"],
    filters: ["storage.capacity_gb", "storage.type", "storage.interface"],
    highlights: ["storage.capacity_gb", "storage.type", "storage.read_mbs"],
  },
  HEADPHONES: {
    keys: ["audio.form", "audio.anc", "audio.driver_mm", "audio.battery_h", "audio.codecs", "audio.multipoint", "conn.bluetooth", "charging.wired_w", "build.ip_rating", "build.weight_g"],
    filters: ["audio.form", "audio.anc", "audio.battery_h"],
    highlights: ["audio.form", "audio.anc", "audio.battery_h", "audio.codecs"],
  },
  SPEAKER: {
    keys: ["audio.form", "audio.power_w", "audio.battery_h", "conn.bluetooth", "conn.wifi", "build.ip_rating", "build.weight_g"],
    filters: ["audio.form", "audio.battery_h"],
    highlights: ["audio.form", "audio.power_w", "audio.battery_h", "build.ip_rating"],
  },
  WATCH: {
    keys: ["watch.case_mm", "display.panel", "display.brightness_nits", "watch.sensors", "watch.gps", "conn.nfc", "conn.esim", "battery.life_h", "build.ip_rating", "build.material", "os.name", "build.weight_g"],
    filters: ["watch.case_mm", "watch.gps", "conn.esim"],
    highlights: ["watch.case_mm", "battery.life_h", "watch.gps", "build.ip_rating"],
  },
  CONSOLE: {
    keys: ["storage.capacity_gb", "console.max_res", "display.refresh_hz", "console.disc", "conn.wifi", "build.weight_g"],
    filters: ["storage.capacity_gb", "console.disc"],
    highlights: ["storage.capacity_gb", "console.max_res", "console.disc"],
  },
  MONITOR: {
    keys: ["display.size_in", "display.res_w", "display.res_h", "display.refresh_hz", "display.panel", "display.response_ms", "display.brightness_nits", "display.hdr", "display.adaptive_sync", "display.curved", "conn.ports", "build.weight_g"],
    filters: ["display.size_in", "display.refresh_hz", "display.panel", "display.curved"],
    highlights: ["display.size_in", "display.refresh_hz", "display.panel", "display.response_ms"],
  },
  TV: {
    keys: ["display.size_in", "display.res_w", "display.res_h", "display.refresh_hz", "display.panel", "display.hdr", "os.name", "conn.ports", "conn.wifi", "build.weight_g"],
    filters: ["display.size_in", "display.panel", "display.refresh_hz"],
    highlights: ["display.size_in", "display.panel", "display.refresh_hz"],
  },
  KEYBOARD: {
    keys: ["kb.switch", "kb.layout", "conn.wireless", "conn.bluetooth", "peripheral.battery_h", "build.weight_g"],
    filters: ["kb.layout", "conn.wireless"],
    highlights: ["kb.switch", "kb.layout", "conn.wireless"],
  },
  MOUSE: {
    keys: ["mouse.dpi", "conn.wireless", "peripheral.battery_h", "build.weight_g"],
    filters: ["conn.wireless"],
    highlights: ["mouse.dpi", "conn.wireless", "build.weight_g"],
  },
  GAMING_ACCESSORY: {
    keys: ["conn.wireless", "peripheral.battery_h", "fit.models", "build.weight_g"],
    filters: ["conn.wireless"],
    highlights: ["conn.wireless", "fit.models"],
  },
  CHARGER: {
    keys: ["power.output_w", "power.ports", "power.pd", "build.weight_g"],
    filters: ["power.output_w", "power.pd"],
    highlights: ["power.output_w", "power.ports", "power.pd"],
  },
  CABLE: {
    keys: ["cable.connectors", "cable.length_m", "cable.max_w", "cable.data_gbps"],
    filters: ["cable.connectors", "cable.length_m"],
    highlights: ["cable.connectors", "cable.length_m", "cable.max_w"],
  },
  POWER_BANK: {
    keys: ["power.capacity_mah", "power.output_w", "power.ports", "power.pd", "build.weight_g"],
    filters: ["power.capacity_mah", "power.output_w"],
    highlights: ["power.capacity_mah", "power.output_w"],
  },
  NETWORK: {
    keys: ["net.standard", "net.max_mbps", "net.mesh", "net.lan_ports", "net.coverage_m2"],
    filters: ["net.standard", "net.mesh"],
    highlights: ["net.standard", "net.max_mbps", "net.mesh"],
  },
  SMART_HOME: {
    keys: ["smart.protocols", "smart.hub_required", "conn.wifi", "conn.bluetooth"],
    filters: ["smart.protocols"],
    highlights: ["smart.protocols", "smart.hub_required"],
  },
  PHONE_CASE: { keys: ["fit.models", "fit.magnetic", "build.material"], filters: ["fit.models", "fit.magnetic"], highlights: ["fit.models", "fit.magnetic"] },
  SCREEN_PROTECTOR: { keys: ["fit.models", "build.material"], filters: ["fit.models"], highlights: ["fit.models"] },
  SOFTWARE: { keys: ["os.name"], filters: [], highlights: ["os.name"] },
  SPARE_PART: { keys: ["fit.models"], filters: [], highlights: ["fit.models"] },
};
TEMPLATES.GAMING_PC = TEMPLATES.DESKTOP;

export function templateFor(kind: CategoryKind): SpecTemplate {
  return TEMPLATES[kind] ?? { keys: [], filters: [], highlights: [] };
}

/** Checks a value against its definition. Unknown keys are refused so typos cannot creep in. */
export function validSpecValue(key: string, value: unknown): value is SpecValue {
  const def = SPEC_BY_KEY.get(key);
  if (!def) return false;
  switch (def.type) {
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "bool":
      return typeof value === "boolean";
    case "list":
      return Array.isArray(value) && value.every((v) => typeof v === "string" && v.length <= 80) && value.length <= 40;
    case "enum":
      return typeof value === "string" && (!def.options || def.options.includes(value));
    default:
      return typeof value === "string" && value.length <= 400;
  }
}

const YES: LocalizedText = { en: "Yes", ar: "نعم", he: "כן" };
const NO: LocalizedText = { en: "No", ar: "لا", he: "לא" };

/** Human formatting of a value with its unit: 6.7 in, 120 Hz, 1 TB, Yes. */
export function formatSpec(key: string, value: SpecValue | undefined | null, locale: Locale): string {
  if (value === undefined || value === null) return "—";
  const def = SPEC_BY_KEY.get(key);
  if (typeof value === "boolean") return (value ? YES : NO)[locale] ?? (value ? "Yes" : "No");
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "number") {
    if (def?.unit === "GB" && value >= 1000 && value % 1000 === 0) return `${value / 1000} TB`;
    if (def?.unit === "GB" && value >= 1024 && value % 1024 === 0) return `${value / 1024} TB`;
    const digits = def?.digits ?? (Number.isInteger(value) ? 0 : 1);
    const n = new Intl.NumberFormat(locale === "ar" ? "ar-u-nu-latn" : locale === "he" ? "he-IL" : "en-GB", {
      maximumFractionDigits: digits,
      minimumFractionDigits: 0,
      // A year reads 2026, never 2,026.
      useGrouping: !key.endsWith(".year"),
    }).format(value);
    if (!def?.unit) return n;
    if (def.unit === "in") return `${n}″`;
    if (def.unit === "×") return `${n}×`;
    return `${n} ${def.unit}`;
  }
  return value;
}

/** "2556 × 1179" from the two resolution keys, when both exist. */
export function resolutionOf(specs: Record<string, SpecValue>): string | null {
  const w = specs["display.res_w"];
  const h = specs["display.res_h"];
  return typeof w === "number" && typeof h === "number" ? `${w} × ${h}` : null;
}

/**
 * Compares numbers for one row of a comparison: which product indices hold the best value. Equal
 * values are all best; rows without a "better" direction (or fewer than two numbers) have none.
 */
export function bestIndices(key: string, values: (SpecValue | undefined)[]): number[] {
  const def = SPEC_BY_KEY.get(key);
  if (!def?.better) return [];
  const nums = values.map((v) => (typeof v === "number" ? v : typeof v === "boolean" ? (v ? 1 : 0) : null));
  const present = nums.filter((n): n is number => n !== null);
  if (present.length < 2 || new Set(present).size === 1) return [];
  const target = def.better === "higher" ? Math.max(...present) : Math.min(...present);
  return nums.flatMap((n, i) => (n === target ? [i] : []));
}

/** True when the row's values are not all the same (used by "show differences only"). */
export function valuesDiffer(values: (SpecValue | undefined)[]): boolean {
  const keys = values.map((v) => (v === undefined ? "∅" : JSON.stringify(v)));
  return new Set(keys).size > 1;
}
