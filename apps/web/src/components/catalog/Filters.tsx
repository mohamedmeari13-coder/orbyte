"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { formatSpec } from "@orbyte/shared";
import { useStore } from "@/lib/store-context";
import type { Listing } from "@/lib/types";
import { CloseIcon, FilterIcon } from "../Icons";

/**
 * Filters for a listing, written into the address (brand=a,b · price=100..900 · s.key=8..16 ·
 * s.key=A|B · s.key=1 · stock=1), so a filtered page can be shared, bookmarked and reloaded.
 */
export function Filters({ filters, total }: { filters: Listing["filters"]; total: number }) {
  const { t, locale } = useStore();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  const go = (mutate: (p: URLSearchParams) => void) => {
    const next = new URLSearchParams(params.toString());
    mutate(next);
    next.delete("page");
    const qs = next.toString();
    start(() => router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };
  const listOf = (key: string, sep: string) => (params.get(key) ?? "").split(sep).filter(Boolean);
  const toggle = (key: string, value: string, sep: string) =>
    go((p) => {
      const cur = listOf(key, sep);
      const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
      if (next.length) p.set(key, next.join(sep));
      else p.delete(key);
    });
  const setRange = (key: string, min: string, max: string) =>
    go((p) => {
      if (!min && !max) p.delete(key);
      else p.set(key, `${min}..${max}`);
    });
  const active = [...params.keys()].some((k) => k === "brand" || k === "price" || k === "stock" || k === "cond" || k.startsWith("s."));

  useEffect(() => {
    document.documentElement.toggleAttribute("data-lock", open);
    return () => document.documentElement.removeAttribute("data-lock");
  }, [open]);

  return (
    <>
      <button type="button" className="btn btn-ghost filters-open" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="filters">
        <FilterIcon size={18} />
        {t("filters")}
      </button>
      <aside id="filters" className="filters" data-open={open || undefined} aria-label={t("filters")} aria-busy={pending || undefined}>
        <div className="filters-head">
          <h2>{t("filters")}</h2>
          <button type="button" className="icon-btn filters-close" onClick={() => setOpen(false)} aria-label={t("close")}>
            <CloseIcon size={20} />
          </button>
        </div>
        <div className="filters-body">
          {active ? (
            <button type="button" className="link-btn" onClick={() => go((p) => [...p.keys()].filter((k) => k === "brand" || k === "price" || k === "stock" || k === "cond" || k.startsWith("s.")).forEach((k) => p.delete(k)))}>
              {t("clearFilters")}
            </button>
          ) : null}

          <fieldset className="facet">
            <legend className="sr-only">{t("inStockOnly")}</legend>
            <label className="check">
              <input type="checkbox" checked={params.get("stock") === "1"} onChange={(e) => go((p) => (e.target.checked ? p.set("stock", "1") : p.delete("stock")))} />
              <span>{t("inStockOnly")}</span>
            </label>
          </fieldset>

          {filters.price ? (
            <Range
              legend={t("price")}
              unit="₪"
              value={params.get("price")}
              floor={Math.floor(filters.price.min / 100)}
              ceil={Math.ceil(filters.price.max / 100)}
              onApply={(a, b) => setRange("price", a, b)}
            />
          ) : null}

          {filters.brands.length > 1 ? (
            <fieldset className="facet">
              <legend>{t("brand")}</legend>
              {filters.brands.map((b) => (
                <label key={b.slug} className="check">
                  <input type="checkbox" checked={listOf("brand", ",").includes(b.slug)} onChange={() => toggle("brand", b.slug, ",")} />
                  <span>{b.name}</span>
                  <span className="facet-count">{b.count}</span>
                </label>
              ))}
            </fieldset>
          ) : null}

          {filters.specs.map((f) =>
            f.kind === "range" && f.min !== undefined && f.max !== undefined && f.min < f.max ? (
              <Range key={f.key} legend={f.label} help={f.help} unit={f.unit ?? ""} value={params.get(`s.${f.key}`)} floor={f.min} ceil={f.max} onApply={(a, b) => setRange(`s.${f.key}`, a, b)} />
            ) : f.kind === "bool" ? (
              <fieldset key={f.key} className="facet">
                <legend>{f.label}</legend>
                {f.help ? <p className="facet-help">{f.help}</p> : null}
                <label className="check">
                  <input type="checkbox" checked={params.get(`s.${f.key}`) === "1"} onChange={(e) => go((p) => (e.target.checked ? p.set(`s.${f.key}`, "1") : p.delete(`s.${f.key}`)))} />
                  <span>{t("yes")}</span>
                  {f.count !== undefined ? <span className="facet-count">{f.count}</span> : null}
                </label>
              </fieldset>
            ) : f.kind === "options" && f.options && f.options.length > 1 ? (
              <fieldset key={f.key} className="facet">
                <legend>{f.label}</legend>
                {f.help ? <p className="facet-help">{f.help}</p> : null}
                {f.options.map((o) => (
                  <label key={String(o.value)} className="check">
                    <input type="checkbox" checked={listOf(`s.${f.key}`, "|").includes(String(o.value))} onChange={() => toggle(`s.${f.key}`, String(o.value), "|")} />
                    <span>{formatSpec(f.key, o.value, locale)}</span>
                    <span className="facet-count">{o.count}</span>
                  </label>
                ))}
              </fieldset>
            ) : null,
          )}
        </div>
        <div className="filters-foot">
          <button type="button" className="btn btn-primary btn-block" onClick={() => setOpen(false)}>
            {t("showResults", { n: total })}
          </button>
        </div>
      </aside>
      {open ? <div className="filters-scrim" onClick={() => setOpen(false)} aria-hidden="true" /> : null}
    </>
  );
}

function Range({ legend, help, unit, value, floor, ceil, onApply }: { legend: string; help?: string; unit: string; value: string | null; floor: number; ceil: number; onApply: (min: string, max: string) => void }) {
  const { t } = useStore();
  const [a0, b0] = (value ?? "").split("..");
  const [a, setA] = useState(a0 ?? "");
  const [b, setB] = useState(b0 ?? "");
  useEffect(() => {
    setA(a0 ?? "");
    setB(b0 ?? "");
  }, [a0, b0]);
  const apply = () => {
    if ((a0 ?? "") !== a || (b0 ?? "") !== b) onApply(a, b);
  };
  return (
    <fieldset className="facet">
      <legend>
        {legend}
        {unit ? <span className="facet-unit"> ({unit})</span> : null}
      </legend>
      {help ? <p className="facet-help">{help}</p> : null}
      <form
        className="range"
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <label className="field">
          <span>{t("min")}</span>
          <input inputMode="decimal" value={a} placeholder={String(floor)} onChange={(e) => setA(e.target.value.replace(/[^\d.]/g, ""))} onBlur={apply} />
        </label>
        <label className="field">
          <span>{t("max")}</span>
          <input inputMode="decimal" value={b} placeholder={String(ceil)} onChange={(e) => setB(e.target.value.replace(/[^\d.]/g, ""))} onBlur={apply} />
        </label>
        <button type="submit" className="sr-only">
          {t("apply")}
        </button>
      </form>
    </fieldset>
  );
}

export function SortSelect({ search = false }: { search?: boolean }) {
  const { t } = useStore();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const options: [string, string][] = [
    ["", t("sortRelevance")],
    ["price_asc", t("sortPriceAsc")],
    ["price_desc", t("sortPriceDesc")],
    ["rating", t("sortRating")],
    ["newest", t("sortNewest")],
  ];
  return (
    <label className="sort">
      <span>{t("sortBy")}</span>
      <select
        value={params.get("sort") ?? ""}
        onChange={(e) => {
          const next = new URLSearchParams(params.toString());
          if (e.target.value) next.set("sort", e.target.value);
          else next.delete("sort");
          next.delete("page");
          router.push(`${pathname}?${next.toString()}`, { scroll: false });
        }}
        data-search={search || undefined}
      >
        {options.map(([v, label]) => (
          <option key={v} value={v}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
