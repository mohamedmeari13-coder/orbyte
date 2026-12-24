import Link from "next/link";
import type { Locale } from "@orbyte/shared";
import { date, href, money, num } from "@/lib/format";
import { t } from "@/lib/messages";
import type { Dims, ProductDetail } from "@/lib/types";
import { ProductCard } from "./ProductCard";
import { Stars } from "./Stars";

/** The four or five figures people judge this kind of product by, set large. */
export function KeyFigures({ p, locale }: { p: ProductDetail; locale: Locale }) {
  if (!p.highlights.length) return null;
  return (
    <section className="pdp-sec" aria-labelledby="key-figures">
      <h2 id="key-figures" className="sec-title">
        {t(locale, "keyFigures")}
      </h2>
      <dl className="readouts readouts-wide">
        {p.highlights.slice(0, 5).map((h) => (
          <div key={h.key}>
            <dt>{h.label}</dt>
            <dd>{h.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const CARD = { w: 85.6, h: 53.98, r: 3.18 };

/** A handheld device beside a bank card, both at the same scale, so its size is easy to picture. */
export function SizeFigure({ dims, color, locale }: { dims: NonNullable<Dims>; color: string | null; locale: Locale }) {
  const gap = 18;
  const pad = 14;
  const W = dims.w + gap + CARD.w + pad * 2;
  const H = Math.max(dims.h, CARD.h) + pad * 2 + 16;
  const base = H - pad - 12;
  const r = Math.min(dims.w, dims.h) * 0.12;
  const mm = (n: number) => num(n, locale, 1);
  return (
    <section className="pdp-sec size-fig" aria-labelledby="size-title">
      <h2 id="size-title" className="sec-title">
        {t(locale, "sizeTitle")}
      </h2>
      <div className="size-plate">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${mm(dims.w)} × ${mm(dims.h)} mm`}>
          <rect x={pad} y={base - dims.h} width={dims.w} height={dims.h} rx={r} fill={color ?? "var(--ink)"} stroke="var(--draw-line)" strokeWidth={0.6} />
          <rect x={pad + 2.2} y={base - dims.h + 2.2} width={dims.w - 4.4} height={dims.h - 4.4} rx={r * 0.8} fill="#111417" />
          <rect x={pad + dims.w + gap} y={base - CARD.h} width={CARD.w} height={CARD.h} rx={CARD.r} fill="none" stroke="var(--draw-line)" strokeWidth={0.6} strokeDasharray="2 1.4" />
          <rect x={pad + dims.w + gap + 9} y={base - CARD.h + 16} width={11} height={8.5} rx={1.4} fill="none" stroke="var(--draw-ext)" strokeWidth={0.5} />
          <line x1={pad - 6} x2={W - pad + 6} y1={base} y2={base} stroke="var(--draw-ext)" strokeWidth={0.4} />
          <text x={pad + dims.w / 2} y={base + 9} textAnchor="middle" className="dim-text" fontSize={5.4}>
            {mm(dims.w)} × {mm(dims.h)} mm
          </text>
          <text x={pad + dims.w + gap + CARD.w / 2} y={base + 9} textAnchor="middle" className="dim-text" fontSize={5.4}>
            {t(locale, "bankCard")}
          </text>
        </svg>
      </div>
      <p className="hint">{t(locale, "sizeNote")}</p>
    </section>
  );
}

/** A monitor or television's picture area drawn to scale, with its diagonal. */
export function ScreenFigure({ p, locale }: { p: ProductDetail; locale: Locale }) {
  const d = Number(p.rawSpecs["display.size_in"]);
  const rw = Number(p.rawSpecs["display.res_w"]) || 16;
  const rh = Number(p.rawSpecs["display.res_h"]) || 9;
  if (!d) return null;
  const diag = Math.hypot(rw, rh);
  const wCm = ((d * 2.54) * rw) / diag;
  const hCm = ((d * 2.54) * rh) / diag;
  const pad = 6;
  const W = wCm + pad * 2;
  const H = hCm + pad * 2;
  const one = (n: number) => num(n, locale, 1);
  return (
    <section className="pdp-sec" aria-labelledby="screen-title">
      <h2 id="screen-title" className="sec-title">
        {t(locale, "screenTitle")}
      </h2>
      <div className="size-plate screen-plate">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t(locale, "screenNote", { w: one(wCm), h: one(hCm), d })}>
          <rect x={pad} y={pad} width={wCm} height={hCm} rx={0.6} fill="#121518" stroke="var(--draw-line)" strokeWidth={0.25} />
          <line x1={pad} y1={pad + hCm} x2={pad + wCm} y2={pad} stroke="var(--probe)" strokeWidth={0.3} />
          <text x={pad + wCm / 2} y={pad + hCm / 2 - 1.2} textAnchor="middle" fontSize={Math.max(2.4, hCm / 9)} className="dim-text screen-label" transform={`rotate(${(-Math.atan2(hCm, wCm) * 180) / Math.PI} ${pad + wCm / 2} ${pad + hCm / 2})`}>
            {d}″
          </text>
        </svg>
      </div>
      <p className="hint">{t(locale, "screenNote", { w: one(wCm), h: one(hCm), d })}</p>
    </section>
  );
}

/** For parts: the specifications that decide what it fits, and the way into the PC builder. */
export function CompatPanel({ p, locale, slot }: { p: ProductDetail; locale: Locale; slot: string | null }) {
  const group = p.specs.find((g) => g.group === "compatibility") ?? p.specs.find((g) => g.group === "power");
  if (!group && !slot) return null;
  return (
    <section className="pdp-sec compat" aria-labelledby="compat-title">
      <div>
        <h2 id="compat-title" className="sec-title">
          {t(locale, "compatTitle")}
        </h2>
        <p className="sec-sub">{t(locale, "compatNote")}</p>
        {slot ? (
          <Link className="btn btn-ghost compat-cta" href={`${href(locale, "/builder")}?add=${p.defaultVariantId}&slot=${slot}`}>
            {t(locale, "addBuild")}
          </Link>
        ) : null}
      </div>
      {group ? (
        <dl className="compat-list">
          {group.rows.map((r) => (
            <div key={r.key}>
              <dt>{r.label}</dt>
              <dd className="spec-value">{r.text}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}

export function SpecTable({ p, locale }: { p: ProductDetail; locale: Locale }) {
  return (
    <section className="pdp-sec" aria-labelledby="specs-title" id="specs">
      <h2 id="specs-title" className="sec-title">
        {t(locale, "specs")}
      </h2>
      <p className={p.specsVerified ? "hint" : "notice"}>
        {p.specsVerified ? t(locale, "specsVerified") : t(locale, "specsUnverified")}
        {p.specSource ? ` ${t(locale, "source", { source: p.specSource })}` : ""}
      </p>
      <div className="spec-groups">
        {p.specs.map((g) => (
          <table key={g.group} className="spec-table">
            <caption>{g.label}</caption>
            <tbody>
              {g.rows.map((r) => (
                <tr key={r.key}>
                  <th scope="row">
                    {r.help ? (
                      <details className="spec-help">
                        <summary>{r.label}</summary>
                        <p>{r.help}</p>
                      </details>
                    ) : (
                      r.label
                    )}
                  </th>
                  <td className="spec-value">{r.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    </section>
  );
}

/** A stepped line of the selling price over the last 90 days, with the lowest point marked. */
export function PriceHistory({ points, locale }: { points: { at: string; priceMinor: number }[]; locale: Locale }) {
  if (!points.length) return null;
  const now = Date.now();
  const from = now - 90 * 86_400_000;
  const prices = points.map((x) => x.priceMinor);
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  const steady = lo === hi;
  const W = 600;
  const H = 120;
  const x = (at: string) => Math.max(0, Math.min(W, ((new Date(at).getTime() - from) / (now - from)) * W));
  const y = (pm: number) => (steady ? H / 2 : 12 + ((hi - pm) / (hi - lo)) * (H - 24));
  const sorted = [...points].sort((a, b) => a.at.localeCompare(b.at));
  let d = `M0 ${y(sorted[0]!.priceMinor)}`;
  for (const pt of sorted) d += ` H${x(pt.at)} V${y(pt.priceMinor)}`;
  d += ` H${W}`;
  const lowest = sorted.find((pt) => pt.priceMinor === lo)!;
  return (
    <section className="pdp-sec price-hist" aria-labelledby="ph-title">
      <h2 id="ph-title" className="sec-title">
        {t(locale, "priceHistory")}
      </h2>
      {steady ? (
        <p className="hint">{t(locale, "priceStable")}</p>
      ) : (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="ph-chart" role="img" aria-label={`${t(locale, "priceLowest", { price: money(lo, locale) })}. ${t(locale, "priceToday", { price: money(sorted.at(-1)!.priceMinor, locale) })}`}>
            <path d={d} fill="none" stroke="var(--ink)" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
            <circle cx={x(lowest.at)} cy={y(lo)} r={4} fill="var(--probe)" stroke="var(--ink)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          </svg>
          <p className="ph-legend">
            <span>{t(locale, "priceLowest", { price: money(lo, locale) })}</span>
            <span>{t(locale, "priceToday", { price: money(sorted.at(-1)!.priceMinor, locale) })}</span>
          </p>
        </>
      )}
    </section>
  );
}

export function Faqs({ faqs, locale }: { faqs: ProductDetail["faqs"]; locale: Locale }) {
  if (!faqs.length) return null;
  return (
    <section className="pdp-sec" aria-labelledby="faq-title">
      <h2 id="faq-title" className="sec-title">
        {t(locale, "faq")}
      </h2>
      <div className="faqs">
        {faqs.map((f, i) => (
          <details key={i} className="faq">
            <summary>{f.question}</summary>
            <p>{f.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function ReviewList({ p, locale, storeName }: { p: ProductDetail; locale: Locale; storeName: string }) {
  const r = p.rating?.count && p.rating.average !== null ? { ...p.rating, average: p.rating.average } : null;
  return (
    <div className={r ? "reviews-wrap" : undefined}>
      {r ? (
        <div className="rating-sum">
          <p className="rating-big fig">{num(r.average, locale, 1)}</p>
          <Stars rating={r.average} locale={locale} />
          <p className="hint">{t(locale, "reviewsCount", { n: r.count })}</p>
          <ul className="dist">
            {r.distribution.map((d) => (
              <li key={d.rating}>
                <span>{t(locale, "starsN", { n: d.rating })}</span>
                <span className="dist-bar">
                  <span style={{ inlineSize: `${r.count ? (d.count / r.count) * 100 : 0}%` }} />
                </span>
                <span className="fig">{d.count}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {p.reviews.length ? (
        <ul className="review-list">
          {p.reviews.map((rv) => (
            <li key={rv.id} className="review">
              <Stars rating={rv.rating} locale={locale} />
              {rv.title ? <p className="review-title">{rv.title}</p> : null}
              <p className="review-body">{rv.body}</p>
              <p className="review-meta">
                <span>{rv.author}</span>
                <span>{date(rv.at, locale)}</span>
                {rv.verified ? <span className="review-verified">{t(locale, "verifiedBuyer")}</span> : null}
              </p>
              {rv.reply ? (
                <div className="review-reply">
                  <p className="review-title">{t(locale, "storeReply", { store: storeName })}</p>
                  <p>{rv.reply}</p>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">{t(locale, "noReviews")}</p>
      )}
    </div>
  );
}

export function Rail({ id, title, products, locale }: { id: string; title: string; products: ProductDetail["related"]; locale: Locale }) {
  if (!products.length) return null;
  return (
    <section className="pdp-sec" aria-labelledby={id}>
      <h2 id={id} className="sec-title">
        {title}
      </h2>
      <div className="rail">
        {products.map((x) => (
          <ProductCard key={x.id} p={x} locale={locale} />
        ))}
      </div>
    </section>
  );
}
