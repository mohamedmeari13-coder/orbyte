"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { date, href, money, num } from "@/lib/format";
import { useStore } from "@/lib/store-context";
import type { Dims, ProductDetail, Variant } from "@/lib/types";
import { CartIcon, CompareIcon, HeartIcon, PinIcon, ReturnIcon, ShieldIcon, TruckIcon } from "../Icons";
import { Stepper } from "../store/CartDrawer";
import { Price } from "./Price";
import { ProductVisual } from "./ProductVisual";
import { Stars } from "./Stars";

const COLOR_AXES = new Set(["color", "colour", "finish"]);

/** Picks the variant for a set of options; if that combination is not sold, the closest one that keeps the option just changed. */
function variantFor(variants: Variant[], options: Record<string, string>, changed?: string): Variant {
  const exact = variants.find((v) => Object.entries(options).every(([k, val]) => v.options[k] === val));
  if (exact) return exact;
  const keep = changed ? variants.filter((v) => v.options[changed] === options[changed]) : variants;
  const score = (v: Variant) => Object.entries(options).filter(([k, val]) => v.options[k] === val).length;
  return [...keep].sort((a, b) => score(b) - score(a))[0] ?? variants[0]!;
}

export function ProductHero({ p, dims, storeName, returnDays }: { p: ProductDetail; dims: Dims; storeName: string; returnDays: number }) {
  const { t, locale, addToCart, compare, toggleCompare, saved, toggleSaved, boot } = useStore();
  const [variant, setVariant] = useState<Variant>(() => p.variants.find((v) => v.id === p.defaultVariantId) ?? p.variants[0]!);
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"drawing" | number>(p.gallery.length ? 0 : "drawing");
  const isSaved = saved.has(p.id);
  const inCompare = compare.includes(p.id);
  const flashPrice = variant.flash?.priceMinor ?? null;
  const price = flashPrice ?? variant.priceMinor;
  const compareAt = flashPrice ? variant.priceMinor : variant.compareAtMinor;
  const maxQty = Math.max(1, Math.min(10, variant.available));
  const mm = (n: number) => `${num(n, locale, 1)} mm`;
  const resW = Number(p.rawSpecs["display.res_w"]);
  const resH = Number(p.rawSpecs["display.res_h"]);
  const aspect = resW > 0 && resH > 0 ? resW / resH : undefined;
  const branchName = useMemo(() => new Map(boot.branches.map((b) => [b.id, b.name])), [boot.branches]);

  // Variant photos first, when the variant has its own.
  const gallery = useMemo(() => {
    const own = p.gallery.filter((g) => variant.mediaIds.includes(g.id));
    return own.length ? [...own, ...p.gallery.filter((g) => !variant.mediaIds.includes(g.id))] : p.gallery;
  }, [p.gallery, variant.mediaIds]);

  const choose = (axis: string, value: string) => {
    const next = variantFor(p.variants, { ...variant.options, [axis]: value }, axis);
    setVariant(next);
    setQty((q) => Math.min(q, Math.max(1, Math.min(10, next.available))));
    const url = new URL(window.location.href);
    url.searchParams.set("v", next.sku);
    window.history.replaceState(null, "", url);
  };

  const add = async () => {
    setBusy(true);
    await addToCart(variant.id, qty);
    setBusy(false);
  };

  return (
    <div className="pdp-hero">
      <figure className="pdp-stage stage">
        <div className="stage-bench pdp-bench">
          {view === "drawing" ? (
            <ProductVisual
              className="stage-visual"
              name={p.name}
              kind={p.category.kind}
              model={p.model}
              color={variant.colorHex}
              accent={p.category.theme.accent}
              dims={dims}
              image={null}
              measure={dims ? { w: mm(dims.w), h: mm(dims.h) } : null}
              aspect={p.layout === "display" ? aspect : undefined}
              priority
            />
          ) : (
            <ProductVisual className="stage-visual" name={gallery[view]?.alt || p.name} kind={p.category.kind} model={p.model} color={variant.colorHex} accent={p.category.theme.accent} dims={dims} image={gallery[view] ?? null} priority sizes="(max-width: 900px) 92vw, 620px" />
          )}
        </div>
        {gallery.length ? (
          <div className="thumbs" role="group" aria-label={t("photos")}>
            {gallery.slice(0, 8).map((g, i) => (
              <button key={g.id} type="button" className="thumb" aria-pressed={view === i} onClick={() => setView(i)}>
                <ProductVisual name={g.alt || `${p.name} ${i + 1}`} kind={p.category.kind} image={g} sizes="72px" />
              </button>
            ))}
            <button type="button" className="thumb thumb-drawing" aria-pressed={view === "drawing"} onClick={() => setView("drawing")}>
              {t("viewDrawing")}
            </button>
          </div>
        ) : dims ? (
          <figcaption className="stage-note">{t("drawnToScale")}</figcaption>
        ) : null}
      </figure>

      <div className="buy">
        <div className="buy-head">
          <Link className="buy-brand" href={href(locale, `/brand/${p.brand.slug}`)}>
            {p.brand.name}
          </Link>
          <h1 className="buy-name">{p.name}</h1>
          {p.tagline ? <p className="buy-tagline">{p.tagline}</p> : null}
          <div className="buy-meta">
            {p.rating?.count && p.rating.average !== null ? (
              <a href="#reviews" className="buy-rating">
                <Stars rating={p.rating.average} count={p.rating.count} locale={locale} />
              </a>
            ) : null}
            {p.condition !== "NEW" ? <span className="tag">{p.conditionLabel}</span> : null}
            {p.isDemo ? <span className="tag tag-demo">{t("demoBadge")}</span> : null}
          </div>
          {p.conditionNote ? <p className="hint">{p.conditionNote}</p> : null}
        </div>

        {p.axes.map((axis) => {
          const label = axisLabel(axis.key, locale);
          const isColor = COLOR_AXES.has(axis.key);
          return (
            <fieldset key={axis.key} className="axis">
              <legend>
                {label}
                <span className="axis-current">{variant.options[axis.key]}</span>
              </legend>
              <div className={isColor ? "swatches" : "options"}>
                {axis.values.map((value) => {
                  const match = p.variants.find((v) => v.options[axis.key] === value && Object.entries(variant.options).every(([k, val]) => k === axis.key || v.options[k] === val));
                  const any = p.variants.find((v) => v.options[axis.key] === value);
                  const hex = (match ?? any)?.colorHex;
                  const out = (match ?? any)?.stock === "out";
                  const current = variant.options[axis.key] === value;
                  return (
                    <label key={value} className={isColor ? "swatch-opt" : "opt"} data-off={!match || undefined} data-out={out || undefined} title={!match ? t("notOffered", { value }) : undefined}>
                      <input type="radio" name={axis.key} value={value} checked={current} onChange={() => choose(axis.key, value)} />
                      {isColor ? <span className="swatch-dot" style={{ background: hex ?? "transparent" }} aria-hidden="true" /> : null}
                      <span className={isColor ? "sr-only" : undefined}>{value}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          );
        })}

        <div className="buy-price">
          {variant.flash ? <span className="tag tag-flash">{variant.flash.left !== null ? t("flashLeft", { n: variant.flash.left }) : t("flashDeal")}</span> : null}
          <Price minor={price} compareAt={compareAt} locale={locale} size="lg" />
          <p className="hint">{t("vatIncluded", { amount: money(Math.round(price - price / (1 + boot.vatPercent / 100)), locale) })}</p>
        </div>

        <p className={`stock ${variant.stock === "low" ? "stock-low" : variant.stock === "out" ? "stock-out" : ""}`}>{variant.stock === "out" ? t("outOfStock") : variant.stock === "low" ? t("lowStock") : t("inStock")}</p>

        <div className="buy-actions">
          {variant.stock !== "out" ? <Stepper value={qty} max={maxQty} onChange={setQty} label={t("quantity")} /> : null}
          <button type="button" className="btn btn-primary btn-lg buy-add" onClick={add} disabled={busy || variant.stock === "out"}>
            <CartIcon size={20} />
            {t("addToCart")}
          </button>
        </div>
        <div className="buy-secondary">
          <button type="button" className="btn btn-ghost" aria-pressed={isSaved} onClick={() => toggleSaved(p.id)}>
            <HeartIcon size={18} filled={isSaved} />
            {isSaved ? t("saved") : t("saveItem")}
          </button>
          <button type="button" className="btn btn-ghost" aria-pressed={inCompare} onClick={() => toggleCompare(p.id)}>
            <CompareIcon size={18} />
            {inCompare ? t("inCompare") : t("addToCompare")}
          </button>
        </div>

        <ul className="assurances">
          {p.delivery ? (
            <li>
              <TruckIcon size={20} />
              <span>
                {t("deliveryEta", { from: date(p.delivery.etaFrom, locale, "day"), to: date(p.delivery.etaTo, locale, "day") })}
                <span className="hint">{p.delivery.freeOverMinor ? t("deliveryPrice", { price: money(p.delivery.priceMinor, locale), free: money(p.delivery.freeOverMinor, locale) }) : money(p.delivery.priceMinor, locale)}</span>
              </span>
            </li>
          ) : null}
          {variant.branches.length ? (
            <li>
              <PinIcon size={20} />
              <span>
                {t("pickupBranches")}
                <span className="branch-stock">
                  {variant.branches.map((b) => (
                    <span key={b.branchId} className={`stock ${b.state === "low" ? "stock-low" : b.state === "out" ? "stock-out" : ""}`} title={b.state === "out" ? t("outOfStock") : b.state === "low" ? t("lowStock") : t("inStock")}>
                      {branchName.get(b.branchId) ?? ""}
                      <span className="sr-only">: {b.state === "out" ? t("outOfStock") : b.state === "low" ? t("lowStock") : t("inStock")}</span>
                    </span>
                  ))}
                </span>
              </span>
            </li>
          ) : null}
          <li>
            <ShieldIcon size={20} />
            <span>
              {p.warranty.months ? t("warranty", { months: p.warranty.months, store: storeName }) : p.warranty.note}
              {p.serialTracked ? <span className="hint">{t("serialNote")}</span> : null}
            </span>
          </li>
          {returnDays ? (
            <li>
              <ReturnIcon size={20} />
              <span>{t("returns", { days: returnDays })}</span>
            </li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}

const AXIS_LABELS: Record<string, { en: string; ar: string; he: string }> = {
  color: { en: "Colour", ar: "اللون", he: "צבע" },
  storage: { en: "Storage", ar: "سعة التخزين", he: "נפח אחסון" },
  memory: { en: "Memory", ar: "الذاكرة", he: "זיכרון" },
  ram: { en: "Memory", ar: "الذاكرة", he: "זיכרון" },
  size: { en: "Size", ar: "المقاس", he: "גודל" },
  capacity: { en: "Capacity", ar: "السعة", he: "קיבולת" },
  length: { en: "Length", ar: "الطول", he: "אורך" },
  connectivity: { en: "Connectivity", ar: "الاتصال", he: "קישוריות" },
  model: { en: "Model", ar: "الطراز", he: "דגם" },
  layout: { en: "Keyboard layout", ar: "تخطيط لوحة المفاتيح", he: "פריסת מקלדת" },
  config: { en: "Configuration", ar: "التهيئة", he: "תצורה" },
};

function axisLabel(key: string, locale: "en" | "ar" | "he") {
  return AXIS_LABELS[key]?.[locale] ?? key.charAt(0).toUpperCase() + key.slice(1);
}
