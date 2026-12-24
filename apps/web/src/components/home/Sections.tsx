import Link from "next/link";
import type { Locale } from "@orbyte/shared";
import { href, inkOn, num } from "@/lib/format";
import { hoursToday } from "@/lib/hours";
import { t } from "@/lib/messages";
import type { HomeSection, ProductCard as Card, SectionBase } from "@/lib/types";
import { DeviceDrawing, familyFor } from "../drawing/DeviceDrawing";
import { CheckIcon, PhoneIcon, PinIcon, WrenchIcon } from "../Icons";
import { Price } from "../product/Price";
import { ProductCard } from "../product/ProductCard";
import { ProductVisual } from "../product/ProductVisual";
import { Stars } from "../product/Stars";
import { AskPrompts, Countdown, NewsletterForm, RepairLookup } from "./SectionsClient";

type Of<K extends HomeSection["type"]> = Extract<HomeSection, { type: K }>;

function Head({ s, locale, more }: { s: SectionBase; locale: Locale; more?: string | null }) {
  return (
    <div className="sec-head">
      <div>
        <h2 className="sec-title">{s.title}</h2>
        {s.subtitle ? <p className="sec-sub">{s.subtitle}</p> : null}
      </div>
      {more ? (
        <Link className="sec-more" href={href(locale, more)}>
          {s.ctaLabel || t(locale, "homeShopAll")}
        </Link>
      ) : null}
    </div>
  );
}

/** Categories as the colour-calibration chart: square patches, each in its category's colour. */
export function CategoryChart({ s, locale }: { s: Of<"categories">; locale: Locale }) {
  return (
    <section className="sec wrap" aria-labelledby={s.key}>
      <h2 id={s.key} className="sec-title">
        {s.title}
      </h2>
      <ul className="chart">
        {s.categories.map((c) => {
          const kind = c.kind === "GROUP" ? (c.slug === "computers" ? "LAPTOP" : c.slug === "components" ? "GPU" : c.slug === "audio" ? "HEADPHONES" : c.slug === "displays" ? "MONITOR" : c.slug === "gaming" ? "GAMING_ACCESSORY" : c.slug === "accessories" ? "CHARGER" : "SOFTWARE") : c.kind;
          return (
            <li key={c.slug} style={{ "--patch": c.theme.accent, "--patch-ink": inkOn(c.theme.accent) } as React.CSSProperties}>
              <Link href={href(locale, `/c/${c.slug}`)} className="patch">
                <span className="patch-name">{c.name}</span>
                <span className="patch-count">{c.productCount === 1 ? t(locale, "oneProduct") : t(locale, "products", { n: c.productCount })}</span>
                <span className="patch-drawing" aria-hidden="true">
                  <DeviceDrawing family={familyFor(kind)} line />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function ProductRow({ s, locale, products }: { s: SectionBase & { category?: string | null }; locale: Locale; products: Card[] }) {
  const more = s.ctaHref ?? (s.category ? `/c/${s.category}` : null);
  if (s.layout === "showcase" && products.length >= 3) {
    const [lead, ...rest] = products;
    return (
      <section className="sec wrap" aria-labelledby={s.key}>
        <div id={s.key}>
          <Head s={s} locale={locale} more={more} />
        </div>
        <div className="showcase">
          <div className="showcase-lead">
            <ProductCard p={lead!} locale={locale} readouts={4} />
          </div>
          <div className="grid grid-3">
            {rest.slice(0, 6).map((p) => (
              <ProductCard key={p.id} p={p} locale={locale} />
            ))}
          </div>
        </div>
      </section>
    );
  }
  return (
    <section className="sec wrap" aria-labelledby={s.key}>
      <div id={s.key}>
        <Head s={s} locale={locale} more={more} />
      </div>
      <div className={s.layout === "grid" ? "grid grid-4" : "rail"}>
        {products.map((p) => (
          <ProductCard key={p.id} p={p} locale={locale} />
        ))}
      </div>
    </section>
  );
}

export function FlashSale({ s, locale }: { s: Of<"flash_sale">; locale: Locale }) {
  return (
    <section className="sec wrap flash" aria-labelledby={s.key}>
      <div className="sec-head">
        <div>
          <h2 id={s.key} className="sec-title">
            {s.title}
          </h2>
          {s.subtitle ? <p className="sec-sub">{s.subtitle}</p> : null}
        </div>
        <Countdown endsAt={s.endsAt} />
      </div>
      <div className="rail">
        {s.products.map((p) => (
          <ProductCard key={p.id} p={p} locale={locale} />
        ))}
      </div>
    </section>
  );
}

/** One product on its own plate, with the story the store tells about it. */
export function Spotlight({ s, locale }: { s: Of<"spotlight">; locale: Locale }) {
  const p = s.product;
  const v = p.variants[0];
  const mm = (n: number) => `${num(n, locale, 1)} mm`;
  return (
    <section className="sec wrap spotlight" aria-labelledby={s.key} style={{ "--cat": s.accent ?? p.category.theme.accent } as React.CSSProperties}>
      <div className="spot-plate">
        <ProductVisual className="spot-visual" name={p.name} kind={p.category.kind} model={p.model} color={v?.colorHex} accent={p.category.theme.accent} dims={p.dims} image={p.gallery[0] ?? null} measure={p.dims ? { w: mm(p.dims.w), h: mm(p.dims.h) } : null} sizes="(max-width: 900px) 90vw, 520px" />
      </div>
      <div className="spot-copy">
        {s.eyebrow ? <p className="spot-kicker">{s.eyebrow}</p> : null}
        <h2 id={s.key} className="sec-title">
          {s.title}
        </h2>
        {s.body ? <p className="spot-body">{s.body}</p> : null}
        <p className="spot-name">
          <Link href={href(locale, `/product/${p.slug}`)}>{p.name}</Link>
        </p>
        <dl className="readouts readouts-4">
          {p.highlights.slice(0, 4).map((h) => (
            <div key={h.key}>
              <dt>{h.label}</dt>
              <dd>{h.text}</dd>
            </div>
          ))}
        </dl>
        {v ? <Price minor={v.priceMinor} compareAt={v.compareAtMinor} locale={locale} size="lg" /> : null}
      </div>
    </section>
  );
}

const BUILD_CHECKS = {
  en: ["Processor socket matches the motherboard", "Memory generation matches board and processor", "Graphics card fits the case", "Cooler fits under the side panel", "Power supply covers the load, with headroom"],
  ar: ["مقبس المعالج يطابق اللوحة الأم", "جيل الذاكرة يطابق اللوحة والمعالج", "كرت الشاشة يتسع في الصندوق", "المبرّد يتسع تحت الغطاء الجانبي", "مزوّد الطاقة يغطي الحِمل مع هامش"],
  he: ["שקע המעבד מתאים ללוח האם", "דור הזיכרון מתאים ללוח ולמעבד", "כרטיס המסך נכנס למארז", "הקירור נכנס מתחת לדופן", "ספק הכוח מכסה את העומס, עם מרווח"],
};

export function BuilderTeaser({ s, locale }: { s: SectionBase; locale: Locale }) {
  return (
    <section className="sec wrap teaser teaser-builder" aria-labelledby={s.key}>
      <div className="teaser-copy">
        {s.eyebrow ? <p className="spot-kicker">{s.eyebrow}</p> : null}
        <h2 id={s.key} className="sec-title">
          {s.title}
        </h2>
        {s.body ? <p className="spot-body">{s.body}</p> : null}
        {s.ctaHref ? (
          <Link className="btn btn-primary" href={href(locale, s.ctaHref)}>
            {s.ctaLabel}
          </Link>
        ) : null}
      </div>
      <ul className="checklist">
        {BUILD_CHECKS[locale].map((c) => (
          <li key={c}>
            <CheckIcon size={18} />
            {c}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Three products side by side at their true relative size, and only the rows where they differ. */
export function CompareTeaser({ s, locale }: { s: Of<"compare">; locale: Locale }) {
  const tallest = Math.max(...s.products.map((p) => p.dims?.h ?? 0));
  return (
    <section className="sec wrap" aria-labelledby={s.key}>
      <div id={s.key}>
        <Head s={s} locale={locale} more={s.ctaHref ? `${s.ctaHref}?ids=${s.products.map((p) => p.id).join(",")}` : null} />
      </div>
      <div className="cmp-teaser">
        <div className="cmp-row cmp-drawings" style={{ gridTemplateColumns: `minmax(8rem, 1fr) repeat(${s.products.length}, 1fr)` }}>
          <span />
          {s.products.map((p) => (
            <div key={p.id} className="cmp-cell">
              <div className="cmp-plate" style={{ blockSize: tallest && p.dims ? `${(p.dims.h / tallest) * 100}%` : "100%" }}>
                <ProductVisual name={p.name} kind={p.category.kind} model={p.model} color={p.colors[0]?.hex} accent={p.category.theme.accent} dims={p.dims} image={p.image} sizes="160px" />
              </div>
              <Link href={href(locale, `/product/${p.slug}`)} className="cmp-name">
                {p.name}
              </Link>
              <Price minor={p.priceMinor} from={p.priceVaries} locale={locale} size="sm" />
            </div>
          ))}
        </div>
        <table className="cmp-table">
          <tbody>
            {s.rows.map((r) => (
              <tr key={r.key}>
                <th scope="row">{r.label}</th>
                {r.cells.map((c, k) => (
                  <td key={k} className={r.best.includes(k) ? "best" : undefined}>
                    {c}
                    {r.best.includes(k) ? <span className="sr-only"> ({t(locale, "compareBetter")})</span> : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const REPAIR_STEPS = {
  en: ["Received at the desk", "Diagnosed by a technician", "Quote approved by you", "Repaired and tested", "Ready to collect"],
  ar: ["استلام في المكتب", "تشخيص على يد فني", "موافقتك على العرض", "تصليح وفحص", "جاهز للاستلام"],
  he: ["התקבל בעמדה", "אבחון על ידי טכנאי", "אישור ההצעה על ידך", "תיקון ובדיקה", "מוכן לאיסוף"],
};

export function RepairTeaser({ s, locale }: { s: SectionBase; locale: Locale }) {
  return (
    <section className="sec wrap teaser teaser-repair" aria-labelledby={s.key}>
      <div className="teaser-copy">
        {s.eyebrow ? <p className="spot-kicker">{s.eyebrow}</p> : null}
        <h2 id={s.key} className="sec-title">
          {s.title}
        </h2>
        {s.body ? <p className="spot-body">{s.body}</p> : null}
        <RepairLookup />
      </div>
      <ol className="timeline">
        {REPAIR_STEPS[locale].map((step, k) => (
          <li key={step}>
            <span className="timeline-n" aria-hidden="true">
              {k + 1}
            </span>
            {step}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function AssistantSection({ s }: { s: Of<"assistant"> }) {
  return (
    <section className="sec wrap ask-sec" aria-labelledby={s.key}>
      <div>
        <h2 id={s.key} className="sec-title">
          {s.title}
        </h2>
        {s.subtitle ? <p className="sec-sub">{s.subtitle}</p> : null}
      </div>
      <AskPrompts prompts={s.prompts} />
    </section>
  );
}

export function Brands({ s, locale }: { s: Of<"brands">; locale: Locale }) {
  return (
    <section className="sec wrap" aria-labelledby={s.key}>
      <h2 id={s.key} className="sec-title">
        {s.title}
      </h2>
      <ul className="brands">
        {s.brands.map((b) => (
          <li key={b.slug}>
            <Link href={href(locale, `/brand/${b.slug}`)}>{b.name}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Reviews({ s, locale }: { s: Of<"reviews">; locale: Locale }) {
  return (
    <section className="sec wrap" aria-labelledby={s.key}>
      <h2 id={s.key} className="sec-title">
        {s.title}
      </h2>
      <ul className="reviews">
        {s.reviews.map((r, k) => (
          <li key={k} className="review">
            <Stars rating={r.rating} locale={locale} />
            <p className="review-title">{r.title}</p>
            <p className="review-body">{r.body}</p>
            <p className="review-meta">
              <span>{r.author}</span>
              {r.verified ? <span className="review-verified">{t(locale, "verifiedBuyer")}</span> : null}
            </p>
            {r.product ? (
              <Link className="review-product" href={href(locale, `/product/${r.product.slug}`)}>
                {r.product.name}
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Branches({ s, locale }: { s: Of<"branches">; locale: Locale }) {
  return (
    <section className="sec wrap" aria-labelledby={s.key}>
      <div id={s.key}>
        <Head s={s} locale={locale} more="/stores" />
      </div>
      <ul className="branches">
        {s.branches.map((b) => {
          const today = hoursToday(b);
          return (
            <li key={b.id} className="branch">
              <h3>{b.name}</h3>
              <p className="branch-addr">
                <PinIcon size={16} />
                {[b.address?.street, b.address?.houseNumber].filter(Boolean).join(" ")}, {b.city}
              </p>
              <p className={today ? "branch-open" : "branch-closed"}>{today ? t(locale, "todayInBranch", { hours: today }) : t(locale, "closedToday")}</p>
              <ul className="branch-tags">
                {b.isPickupPoint ? <li>{t(locale, "pickupPoint")}</li> : null}
                {b.hasRepairDesk ? (
                  <li>
                    <WrenchIcon size={14} /> {t(locale, "repairDesk")}
                  </li>
                ) : null}
              </ul>
              {b.phone ? (
                <a className="branch-phone" href={`tel:${b.phone.replace(/[^\d+]/g, "")}`}>
                  <PhoneIcon size={16} /> {b.phone}
                </a>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Newsletter({ s }: { s: SectionBase }) {
  return (
    <section className="sec wrap newsletter" aria-labelledby={s.key}>
      <div>
        <h2 id={s.key} className="sec-title">
          {s.title}
        </h2>
        {s.subtitle ? <p className="sec-sub">{s.subtitle}</p> : null}
      </div>
      <NewsletterForm />
    </section>
  );
}
