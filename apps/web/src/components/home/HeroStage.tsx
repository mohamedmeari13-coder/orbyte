"use client";

import Link from "next/link";
import { useState } from "react";
import { pickText, specDef, type Locale } from "@orbyte/shared";
import { href, money, num } from "@/lib/format";
import { t } from "@/lib/messages";
import type { HomeSection, StageProduct } from "@/lib/types";
import { familyFor, measuredSides } from "../drawing/DeviceDrawing";
import { ProductVisual } from "../product/ProductVisual";

type Hero = Extract<HomeSection, { type: "hero" }>;

/**
 * The measurement stage: the headline on the start side, the device on the bench at the end side,
 * drawn to scale between dimension lines, with three measured figures under it. The specimen tabs
 * put another product on the bench.
 */
export function HeroStage({ s, locale }: { s: Hero; locale: Locale }) {
  const stages = s.slides.map((sl) => ({ slide: sl, p: sl.product })).filter((x): x is { slide: Hero["slides"][number]; p: StageProduct } => Boolean(x.p));
  const [i, setI] = useState(0);
  const cur = stages[i];
  const mm = (n: number) => `${num(n, locale, 1)} mm`;
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="wrap hero-grid">
        <div className="hero-copy">
          {s.eyebrow ? <p className="hero-kicker">{s.eyebrow}</p> : null}
          <h1 id="hero-title" className="hero-title">
            {s.title}
          </h1>
          {s.subtitle ? <p className="hero-sub">{s.subtitle}</p> : null}
          <div className="hero-actions">
            {s.ctaHref ? (
              <Link className="btn btn-primary btn-lg" href={href(locale, s.ctaHref)}>
                {s.ctaLabel}
              </Link>
            ) : null}
            {s.secondaryHref ? (
              <Link className="btn btn-ghost btn-lg" href={href(locale, s.secondaryHref)}>
                {s.secondaryLabel}
              </Link>
            ) : null}
          </div>
        </div>
        {cur ? (
          <figure className="stage" style={{ "--cat": cur.p.category.theme.accent } as React.CSSProperties} aria-live="polite">
            <div className="stage-bench" key={cur.p.slug}>
              <ProductVisual
                className="stage-visual"
                name={cur.p.name}
                kind={cur.p.category.kind}
                model={cur.p.model}
                color={cur.p.colorHex}
                accent={cur.p.category.theme.accent}
                dims={cur.p.dims}
                image={cur.p.gallery[0] ?? null}
                measure={cur.p.dims ? { w: mm(cur.p.dims.w), h: mm(cur.p.dims.h) } : null}
                priority
                sizes="(max-width: 900px) 90vw, 560px"
              />
            </div>
            <figcaption className="stage-caption">
              <div className="stage-name">
                <Link href={href(locale, `/product/${cur.p.slug}`)}>{cur.p.name}</Link>
                <span className="fig">{money(cur.p.priceMinor, locale)}</span>
              </div>
              <dl className="readouts">
                {cur.p.highlights.slice(0, 3).map((h) => (
                  <div key={h.key}>
                    <dt>{h.label || pickText(specDef(h.key)?.label, locale)}</dt>
                    <dd>{h.text}</dd>
                  </div>
                ))}
              </dl>
              {cur.p.dims && measuredSides(familyFor(cur.p.category.kind, cur.p.model)) !== "none" ? <p className="stage-note">{t(locale, "drawnToScale")}</p> : null}
            </figcaption>
          </figure>
        ) : null}
      </div>
      {stages.length > 1 ? (
        <div className="wrap">
          <div className="specimens" role="tablist" aria-label={t(locale, "stageMeasured")}>
            {stages.map(({ slide, p }, k) => (
              <button key={p.slug + k} type="button" role="tab" aria-selected={k === i} className="specimen" onClick={() => setI(k)}>
                <span className="specimen-plate" aria-hidden="true">
                  <ProductVisual name="" kind={p.category.kind} model={p.model} color={p.colorHex} accent={p.category.theme.accent} dims={p.dims} image={p.gallery[0] ?? null} sizes="56px" />
                </span>
                <span className="specimen-text">
                  <span className="specimen-title">{slide.title}</span>
                  <span className="specimen-sub">{slide.subtitle}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
