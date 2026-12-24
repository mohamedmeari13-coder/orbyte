import type { LocalizedText } from "@orbyte/shared";

/**
 * Starting texts for the store's information pages. Formatting: paragraphs, "## " headings and
 * "- " lists. They are written to be accurate for an Israeli electronics retailer, but the owner
 * must read them, add the business's own details and have them checked before going live
 * (the launch checklist in docs/launch.md lists this).
 */
export interface SeedPage {
  slug: string;
  title: LocalizedText;
  body: { en: string; ar: string; he: string };
}

export const PAGES: SeedPage[] = [
  {
    slug: "returns",
    title: { en: "Returns and cancellations", ar: "الإرجاع وإلغاء الصفقة", he: "החזרות וביטול עסקה" },
    body: {
      en: `You can cancel an online purchase within 14 days of receiving the item, as Israeli consumer protection law provides.

## How to return an item
- Open your order from the confirmation email or "Track an order" and choose "Return an item", or bring it to any branch with the receipt.
- The item should be unused and in its original packaging.
- We refund to the original payment method within 14 days of receiving the item.

## Cancellation fee
The law allows a cancellation fee of up to 5% of the price or ₪100, whichever is lower. Delivery costs that were paid are not refunded once the item has been delivered.

## Items that cannot be returned
- Software and digital codes once revealed or activated.
- Items made or configured to your request, such as an assembled custom PC, once work has started.
- Faulty items are never "returns": they are covered by the warranty (see the warranty page).

## Senior citizens, people with disabilities and new immigrants
You may cancel within four months of the purchase, when the deal included a conversation with us (including by phone or chat).`,
      ar: `يمكنك إلغاء شراء عبر الإنترنت خلال 14 يوماً من استلام المنتج، كما ينصّ قانون حماية المستهلك في إسرائيل.

## كيف تُرجع منتجاً
- افتح طلبك من بريد التأكيد أو من "تتبّع الطلب" واختر "إرجاع منتج"، أو أحضره إلى أي فرع مع الإيصال.
- يجب أن يكون المنتج غير مستعمل وفي عبوته الأصلية.
- نعيد المبلغ إلى وسيلة الدفع الأصلية خلال 14 يوماً من استلامنا المنتج.

## رسوم الإلغاء
يسمح القانون برسوم إلغاء حتى 5% من السعر أو 100 ₪، أيهما أقل. لا تُعاد رسوم التوصيل بعد أن يصل المنتج.

## منتجات لا يمكن إرجاعها
- البرمجيات والرموز الرقمية بعد كشفها أو تفعيلها.
- المنتجات التي جُهّزت حسب طلبك، مثل حاسوب مُجمَّع خصيصاً، بعد بدء العمل عليها.
- المنتج المعطوب ليس "إرجاعاً": تغطيه الكفالة (انظر صفحة الكفالة).

## كبار السن والأشخاص ذوو الإعاقة والمهاجرون الجدد
يمكنكم الإلغاء خلال أربعة أشهر من الشراء إذا تضمّنت الصفقة محادثة معنا (بما في ذلك بالهاتف أو الدردشة).`,
      he: `ניתן לבטל רכישה מקוונת בתוך 14 יום מקבלת המוצר, כפי שקובע חוק הגנת הצרכן.

## איך מחזירים מוצר
- פתחו את ההזמנה ממייל האישור או מ"מעקב הזמנה" ובחרו "החזרת מוצר", או הביאו אותו לכל סניף עם הקבלה.
- המוצר צריך להיות לא משומש ובאריזתו המקורית.
- ההחזר יבוצע לאמצעי התשלום המקורי בתוך 14 יום מקבלת המוצר אצלנו.

## דמי ביטול
החוק מתיר דמי ביטול של עד 5% מהמחיר או 100 ₪, לפי הנמוך מביניהם. דמי משלוח ששולמו אינם מוחזרים לאחר שהמוצר נמסר.

## מוצרים שלא ניתן להחזיר
- תוכנה וקודים דיגיטליים לאחר שנחשפו או הופעלו.
- מוצרים שהותאמו לפי הזמנתכם, כמו מחשב שהורכב במיוחד, לאחר תחילת העבודה.
- מוצר תקול אינו "החזרה": הוא מכוסה באחריות (ראו דף האחריות).

## אזרחים ותיקים, אנשים עם מוגבלות ועולים חדשים
ניתן לבטל בתוך ארבעה חודשים מהרכישה, כאשר העסקה כללה שיחה איתנו (גם בטלפון או בצ'אט).`,
    },
  },
  {
    slug: "warranty",
    title: { en: "Warranty", ar: "الكفالة", he: "אחריות" },
    body: {
      en: `Every product page shows how long its warranty lasts and who provides it. Your warranty starts on the day of purchase and is linked to the device's serial number or IMEI, so you do not need to keep the box.

## Making a claim
- Bring the device to any branch with a repair desk, or open a repair request from your account.
- We check the warranty from the serial number and tell you before any paid work starts.
- Follow the repair online with the ticket number and the last four digits of your phone number.

## What the warranty does not cover
- Damage from drops, liquids or opening the device outside an authorised lab.
- Normal battery wear, unless the product page states otherwise.

## Refurbished products
Refurbished devices are tested in our lab, graded honestly (A, B or C) and carry the warranty shown on their page.`,
      ar: `تعرض كل صفحة منتج مدة كفالته ومن يقدّمها. تبدأ الكفالة يوم الشراء وترتبط بالرقم التسلسلي أو رقم IMEI، فلا حاجة للاحتفاظ بالعلبة.

## تقديم طلب كفالة
- أحضر الجهاز إلى أي فرع فيه قسم تصليح، أو افتح طلب تصليح من حسابك.
- نتحقّق من الكفالة عبر الرقم التسلسلي ونبلغك قبل بدء أي عمل مدفوع.
- تابع التصليح عبر الإنترنت برقم البطاقة وآخر أربعة أرقام من هاتفك.

## ما لا تشمله الكفالة
- الأضرار الناتجة عن السقوط أو السوائل أو فتح الجهاز خارج مختبر معتمد.
- التآكل الطبيعي للبطارية، إلا إذا ذكرت صفحة المنتج غير ذلك.

## المنتجات المُجدَّدة
تُفحص الأجهزة المجدَّدة في مختبرنا وتُصنَّف بصدق (A أو B أو C) وتحمل الكفالة المذكورة في صفحتها.`,
      he: `בכל דף מוצר מופיע משך האחריות ומי נותן אותה. האחריות מתחילה ביום הרכישה ומקושרת למספר הסידורי או ל־IMEI של המכשיר, כך שאין צורך לשמור את הקופסה.

## הגשת בקשה במסגרת האחריות
- הביאו את המכשיר לכל סניף עם דלפק מעבדה, או פתחו בקשת תיקון מהחשבון.
- נבדוק את האחריות לפי המספר הסידורי ונעדכן לפני כל עבודה בתשלום.
- עקבו אחר התיקון באתר עם מספר הכרטיס וארבע הספרות האחרונות של הטלפון.

## מה האחריות אינה מכסה
- נזק מנפילה, מנוזלים או מפתיחת המכשיר מחוץ למעבדה מורשית.
- שחיקה רגילה של הסוללה, אלא אם דף המוצר מציין אחרת.

## מוצרים מחודשים
מכשירים מחודשים נבדקים במעבדה שלנו, מדורגים בכנות (A,‏ B או C) ומגיעים עם האחריות המופיעה בדף שלהם.`,
    },
  },
  {
    slug: "shipping",
    title: { en: "Delivery and pickup", ar: "التوصيل والاستلام", he: "משלוחים ואיסוף" },
    body: {
      en: `## Pickup from a branch
Choose a branch at checkout. When everything is already in that branch, it is usually ready within a few hours; we send a message when it is ready. Bring the order number and an ID.

## Delivery
Delivery prices and times depend on the area and are shown in the cart before you pay. Times are counted in working days (Sunday to Thursday). Large items such as TVs are delivered to the door.

## Tracking
Every order has a tracking page: open it from the confirmation email, or enter the order number and your email address under "Track an order".`,
      ar: `## الاستلام من الفرع
اختر فرعاً عند الدفع. إذا كان كل شيء متوفراً في ذلك الفرع فعادةً يكون جاهزاً خلال ساعات؛ نرسل رسالة عندما يجهز. أحضر رقم الطلب وبطاقة الهوية.

## التوصيل
تعتمد أسعار التوصيل ومواعيده على المنطقة وتظهر في السلة قبل الدفع. تُحسب المواعيد بأيام العمل (الأحد إلى الخميس). تُوصَل المنتجات الكبيرة مثل التلفزيونات حتى الباب.

## التتبّع
لكل طلب صفحة تتبّع: افتحها من بريد التأكيد، أو أدخل رقم الطلب وبريدك الإلكتروني في "تتبّع الطلب".`,
      he: `## איסוף מסניף
בחרו סניף בתשלום. כשהכול כבר נמצא בסניף, ההזמנה מוכנה בדרך כלל בתוך כמה שעות; נשלח הודעה כשהיא מוכנה. הביאו את מספר ההזמנה ותעודה מזהה.

## משלוח
מחירי המשלוח וזמניו תלויים באזור ומוצגים בעגלה לפני התשלום. הזמנים נספרים בימי עבודה (ראשון עד חמישי). מוצרים גדולים כמו טלוויזיות נמסרים עד הדלת.

## מעקב
לכל הזמנה יש דף מעקב: פתחו אותו ממייל האישור, או הזינו את מספר ההזמנה והמייל ב"מעקב הזמנה".`,
    },
  },
  {
    slug: "privacy",
    title: { en: "Privacy policy", ar: "سياسة الخصوصية", he: "מדיניות פרטיות" },
    body: {
      en: `We collect only what we need to sell, deliver, repair and support your products.

## What we keep
- Your name, phone, email and delivery address, to fulfil orders and repairs.
- Your orders, warranties and repairs, so warranty claims work without receipts.
- We never see or store your full card number: payments are made on the payment company's secure page.

## Messages
We send order, delivery and repair updates. Marketing messages are sent only if you agreed to them, and every message has a way to stop them.

## Your rights
You may ask to see, correct or delete your information, as the Privacy Protection Law allows. Some records (invoices, warranty) must be kept by law for a period of time.

## Cookies
We use the cookies needed for the cart and for signing in. We do not use advertising trackers.`,
      ar: `نجمع فقط ما نحتاجه لبيع منتجاتك وتوصيلها وتصليحها ودعمها.

## ما نحتفظ به
- اسمك وهاتفك وبريدك الإلكتروني وعنوان التوصيل، لتنفيذ الطلبات والتصليحات.
- طلباتك وكفالاتك وتصليحاتك، كي تعمل الكفالة دون إيصالات.
- لا نرى رقم بطاقتك الكامل ولا نحفظه أبداً: يتم الدفع في الصفحة الآمنة لشركة الدفع.

## الرسائل
نرسل تحديثات الطلب والتوصيل والتصليح. لا نرسل رسائل تسويقية إلا إذا وافقت عليها، وكل رسالة تتضمن طريقة لإيقافها.

## حقوقك
يمكنك طلب الاطلاع على معلوماتك أو تصحيحها أو حذفها كما يسمح قانون حماية الخصوصية. بعض السجلات (الفواتير والكفالة) يجب الاحتفاظ بها قانونياً لفترة معيّنة.

## ملفات تعريف الارتباط
نستخدم ملفات تعريف الارتباط اللازمة للسلة وتسجيل الدخول فقط. لا نستخدم أدوات تتبّع إعلانية.`,
      he: `אנחנו אוספים רק את מה שנחוץ כדי למכור, לשלוח, לתקן ולתמוך במוצרים שלכם.

## מה נשמר
- שם, טלפון, מייל וכתובת למשלוח, לביצוע הזמנות ותיקונים.
- ההזמנות, האחריות והתיקונים שלכם, כדי שאחריות תעבוד גם בלי קבלה.
- אנחנו לעולם לא רואים ולא שומרים את מספר הכרטיס המלא: התשלום מתבצע בדף המאובטח של חברת הסליקה.

## הודעות
אנחנו שולחים עדכוני הזמנה, משלוח ותיקון. הודעות שיווקיות נשלחות רק אם הסכמתם, ובכל הודעה יש דרך להפסיק אותן.

## הזכויות שלכם
ניתן לבקש לעיין במידע, לתקן אותו או למחוק אותו, כפי שמתיר חוק הגנת הפרטיות. חלק מהרשומות (חשבוניות, אחריות) חייבות להישמר על פי חוק לתקופה מסוימת.

## עוגיות
אנחנו משתמשים בעוגיות הדרושות לעגלה ולהתחברות בלבד. איננו משתמשים בכלי מעקב פרסומיים.`,
    },
  },
  {
    slug: "terms",
    title: { en: "Terms of sale", ar: "شروط البيع", he: "תקנון" },
    body: {
      en: `## Prices
Prices are in shekels and include VAT. The price you pay is the one shown in the cart when you confirm the order; if a price changes while you are paying, we ask you to confirm again.

## Stock
Items are held for you while you pay. If an item becomes unavailable after payment, we tell you straight away and refund it in full.

## Specifications
We copy specifications from the manufacturers' official data. Products marked "demo" show sample data only.

## Invoices
A tax invoice/receipt is issued for every purchase and sent by email. Businesses can add their company number at checkout.`,
      ar: `## الأسعار
الأسعار بالشيكل وتشمل ضريبة القيمة المضافة. السعر الذي تدفعه هو الظاهر في السلة عند تأكيد الطلب؛ إذا تغيّر السعر أثناء الدفع نطلب منك التأكيد مجدداً.

## المخزون
تُحجز المنتجات لك أثناء الدفع. إذا أصبح منتج غير متوفر بعد الدفع نبلغك فوراً ونعيد المبلغ كاملاً.

## المواصفات
ننقل المواصفات من البيانات الرسمية للمصنّعين. المنتجات المعلّمة بـ"تجريبي" تعرض بيانات نموذجية فقط.

## الفواتير
تصدر فاتورة ضريبية/إيصال لكل عملية شراء وتُرسل بالبريد الإلكتروني. يمكن للشركات إضافة رقم الشركة عند الدفع.`,
      he: `## מחירים
המחירים בשקלים וכוללים מע"מ. המחיר לתשלום הוא המחיר שמוצג בעגלה בעת אישור ההזמנה; אם המחיר משתנה בזמן התשלום נבקש אישור מחדש.

## מלאי
המוצרים שמורים עבורכם בזמן התשלום. אם מוצר אינו זמין לאחר התשלום, נודיע מיד ונחזיר את מלוא הסכום.

## מפרטים
המפרטים מועתקים מהנתונים הרשמיים של היצרנים. מוצרים המסומנים "הדגמה" מציגים נתונים לדוגמה בלבד.

## חשבוניות
לכל רכישה מופקת חשבונית מס/קבלה שנשלחת במייל. עסקים יכולים להוסיף מספר ח.פ. בתשלום.`,
    },
  },
  {
    slug: "about",
    title: { en: "About us", ar: "من نحن", he: "אודות" },
    body: {
      en: `Orbyte is an electronics store with branches and its own repair lab. Every product online shows which branch has it today, and the same team that sells it repairs it.

## What we promise
- Specifications copied from the manufacturer, never invented, and differences explained in plain words.
- Computers assembled and tested in our lab before they leave.
- Repairs you can follow online, with a quote you approve before work starts.`,
      ar: `أوربايت متجر إلكترونيات له فروع ومختبر تصليح خاص. كل منتج على الموقع يُظهر الفرع الذي يتوفر فيه اليوم، والفريق الذي يبيعه هو من يصلحه.

## ما نعدك به
- مواصفات منقولة من المصنّع، لا نخترعها، والفروق مشروحة بكلمات بسيطة.
- حواسيب تُجمَّع وتُختبر في مختبرنا قبل خروجها.
- تصليحات تتابعها عبر الإنترنت، مع عرض سعر توافق عليه قبل بدء العمل.`,
      he: `אורבייט היא חנות אלקטרוניקה עם סניפים ומעבדת תיקונים משלה. כל מוצר באתר מראה באיזה סניף הוא זמין היום, ואותו צוות שמוכר אותו גם מתקן אותו.

## מה אנחנו מבטיחים
- מפרטים מהיצרן, אף פעם לא מומצאים, וההבדלים מוסברים במילים פשוטות.
- מחשבים שמורכבים ונבדקים במעבדה שלנו לפני שהם יוצאים.
- תיקונים שאפשר לעקוב אחריהם באתר, עם הצעת מחיר שאתם מאשרים לפני תחילת העבודה.`,
    },
  },
  {
    slug: "accessibility",
    title: { en: "Accessibility statement", ar: "بيان إمكانية الوصول", he: "הצהרת נגישות" },
    body: {
      en: `We want everyone to be able to shop with us. This website is built to meet the Israeli standard IS 5568, based on WCAG 2.0 level AA.

## What we did
- Works with a keyboard alone and with screen readers, in Arabic, Hebrew and English.
- Text contrast and sizes that meet the standard, in both the dark and the light theme.
- Animations and 3D views can be turned off and are reduced automatically when your device asks for less motion.
- Every 3D view has a still picture and a text description.

## Branches
Branch accessibility details appear on each branch's page. Staff will gladly help in person.

## Something not working?
Tell us by phone or email (see "Contact us") and we will fix it as quickly as we can.`,
      ar: `نريد أن يتمكّن الجميع من التسوّق معنا. بُني هذا الموقع ليستوفي المعيار الإسرائيلي IS 5568 المستند إلى WCAG 2.0 بمستوى AA.

## ما قمنا به
- يعمل بلوحة المفاتيح وحدها ومع قارئات الشاشة، بالعربية والعبرية والإنجليزية.
- تباين وأحجام نصوص تستوفي المعيار في الوضعين الداكن والفاتح.
- يمكن إيقاف الحركات والعروض ثلاثية الأبعاد، وتُخفَّف تلقائياً عندما يطلب جهازك حركة أقل.
- لكل عرض ثلاثي الأبعاد صورة ثابتة ووصف نصي.

## الفروع
تفاصيل إمكانية الوصول في كل فرع موجودة في صفحته. يسعد طاقمنا بالمساعدة شخصياً.

## هل هناك ما لا يعمل؟
أخبرنا بالهاتف أو البريد الإلكتروني (انظر "اتصل بنا") وسنصلحه بأسرع ما يمكن.`,
      he: `אנחנו רוצים שכל אחד יוכל לקנות אצלנו. האתר נבנה לעמוד בתקן הישראלי ת"י 5568, המבוסס על WCAG 2.0 ברמה AA.

## מה עשינו
- עובד עם מקלדת בלבד ועם קוראי מסך, בערבית, בעברית ובאנגלית.
- ניגודיות וגודל טקסט העומדים בתקן, בערכה הכהה ובבהירה.
- אפשר לכבות אנימציות ותצוגות תלת־ממד, והן מצטמצמות אוטומטית כשהמכשיר מבקש פחות תנועה.
- לכל תצוגת תלת־ממד יש תמונה סטטית ותיאור טקסטואלי.

## סניפים
פרטי הנגישות של כל סניף מופיעים בדף הסניף. הצוות ישמח לעזור באופן אישי.

## משהו לא עובד?
ספרו לנו בטלפון או במייל (ראו "צור קשר") ונתקן בהקדם האפשרי.`,
    },
  },
];
