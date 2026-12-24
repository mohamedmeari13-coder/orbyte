"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BUILD_SLOTS, formatSpec, MULTI_SLOTS, pickText, SLOT_LABELS, type BuildSlot } from "@orbyte/shared";
import { api, ApiError } from "@/lib/client-api";
import { href, money, num } from "@/lib/format";
import { useStore } from "@/lib/store-context";
import type { ProductCard } from "@/lib/types";
import { AlertIcon, CheckIcon, CloseIcon, InfoIcon } from "../Icons";
import { Price } from "../product/Price";
import { ProductVisual } from "../product/ProductVisual";

type Pick = { variantId: string; quantity: number };
type Build = Partial<Record<BuildSlot, Pick | Pick[]>>;
type Issue = { code: string; severity: "error" | "warning" | "info"; slots: BuildSlot[]; text: string };
interface Check {
  issues: Issue[];
  compatible: boolean;
  complete: boolean;
  missing: BuildSlot[];
  loadW: number;
  recommendedW: number;
  totalMinor: number;
  items: { slot: BuildSlot; slotLabel: string; variantId: string; quantity: number; priceMinor: number; available: number; product: ProductCard }[];
}
interface Parts {
  slot: BuildSlot;
  slotLabel: string;
  total: number;
  parts: { product: ProductCard; variantId: string; issues: Issue[]; compatible: boolean }[];
}

const KEY = "ob_build";
const REQUIRED = new Set<BuildSlot>(["cpu", "motherboard", "ram", "storage", "psu", "case"]);

function picks(build: Build, slot: BuildSlot): Pick[] {
  const v = build[slot];
  return !v ? [] : Array.isArray(v) ? v : [v];
}

/**
 * A PC built one part at a time. Every choice is checked by the store's compatibility rules
 * (socket, memory type, size, cooling, power); the parts list says, for each candidate, what it
 * would cause before it is chosen.
 */
export function Builder() {
  const { t, locale, refreshCart, setCartOpen, notify } = useStore();
  const params = useSearchParams();
  const router = useRouter();
  const [build, setBuild] = useState<Build>({});
  const [ready, setReady] = useState(false);
  const [check, setCheck] = useState<Check | null>(null);
  const [slot, setSlot] = useState<BuildSlot | null>(null);
  const [parts, setParts] = useState<Parts | null>(null);
  const [hideClashes, setHideClashes] = useState(false);
  const [busy, setBusy] = useState(false);

  // Start from a shared link (?b=CODE), a part sent from a product page (?add=&slot=), or this browser's last build.
  useEffect(() => {
    const code = params.get("b");
    const add = params.get("add");
    const addSlot = params.get("slot") as BuildSlot | null;
    let saved: Build = {};
    try {
      saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Build;
    } catch {
      saved = {};
    }
    if (code && /^[A-Z0-9]{6,12}$/.test(code)) {
      api<{ build: Build }>(`/builder/builds/${code}`, { locale })
        .then((b) => setBuild(b.build))
        .catch(() => setBuild(saved))
        .finally(() => setReady(true));
    } else {
      if (add && addSlot && (BUILD_SLOTS as readonly string[]).includes(addSlot)) {
        saved = { ...saved, [addSlot]: MULTI_SLOTS.has(addSlot) ? [...picks(saved, addSlot).filter((p) => p.variantId !== add), { variantId: add, quantity: 1 }] : { variantId: add, quantity: 1 } };
        router.replace("?", { scroll: false });
      }
      setBuild(saved);
      setReady(true);
    }
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(KEY, JSON.stringify(build));
    let live = true;
    api<Check>("/builder/check", { method: "POST", body: { build }, locale })
      .then((c) => live && setCheck(c))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [build, ready, locale]);

  const loadParts = useCallback(
    async (s: BuildSlot) => {
      setParts(null);
      const res = await api<Parts>(`/builder/parts/${s}`, { method: "POST", body: { build: { ...build, [s]: MULTI_SLOTS.has(s) ? build[s] : undefined } }, locale });
      setParts(res);
    },
    [build, locale],
  );

  useEffect(() => {
    if (slot) void loadParts(slot);
    // Reload the list when the slot changes, not on every build change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot]);

  const choose = (s: BuildSlot, variantId: string) => {
    setBuild((b) => ({ ...b, [s]: MULTI_SLOTS.has(s) ? [...picks(b, s).filter((p) => p.variantId !== variantId), { variantId, quantity: 1 }] : { variantId, quantity: 1 } }));
    if (!MULTI_SLOTS.has(s)) {
      // Go on to the next part still needed.
      const next = BUILD_SLOTS.find((x) => x !== s && REQUIRED.has(x) && !picks(build, x).length);
      setSlot(next ?? null);
      if (next) setTimeout(() => document.getElementById(`parts-${next}`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 50);
    }
  };
  const removePick = (s: BuildSlot, variantId: string) =>
    setBuild((b) => {
      const rest = picks(b, s).filter((p) => p.variantId !== variantId);
      const next = { ...b };
      if (MULTI_SLOTS.has(s) && rest.length) next[s] = rest;
      else delete next[s];
      return next;
    });

  const itemsBySlot = useMemo(() => {
    const m = new Map<string, Check["items"]>();
    for (const it of check?.items ?? []) m.set(it.slot, [...(m.get(it.slot) ?? []), it]);
    return m;
  }, [check]);
  const psuW = useMemo(() => {
    const psu = itemsBySlot.get("psu")?.[0]?.product.highlights.find((h) => h.key === "psu.wattage")?.value;
    return typeof psu === "number" ? psu : null;
  }, [itemsBySlot]);

  const errors = check?.issues.filter((i) => i.severity === "error") ?? [];
  const others = check?.issues.filter((i) => i.severity !== "error") ?? [];
  const slotIssues = (s: BuildSlot) => check?.issues.filter((i) => i.slots.includes(s) && i.severity !== "info") ?? [];
  const label = (s: BuildSlot) => pickText(SLOT_LABELS[s], locale);

  const addAll = async () => {
    setBusy(true);
    try {
      await api("/builder/cart", { method: "POST", body: { build }, locale });
      await refreshCart();
      setCartOpen(true);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : t("errorGeneric"));
    } finally {
      setBusy(false);
    }
  };
  const share = async () => {
    try {
      const saved = await api<{ shareCode: string }>("/builder/builds", { method: "POST", body: { build }, locale });
      const url = `${window.location.origin}${href(locale, "/builder")}?b=${saved.shareCode}`;
      await navigator.clipboard.writeText(url).catch(() => undefined);
      notify(t("builderShared", { url }));
    } catch (err) {
      notify(err instanceof ApiError ? err.message : t("errorGeneric"));
    }
  };

  const max = Math.max(check?.recommendedW ?? 0, psuW ?? 0, 300) * 1.15;
  const shown = (parts?.parts ?? []).filter((p) => !hideClashes || p.compatible);

  const partsPanel = (s: BuildSlot) => (
        <section id={`parts-${s}`} className="parts" aria-labelledby={`parts-title-${s}`}>
          <div className="parts-head">
            <h2 id={`parts-title-${s}`} className="side-title">
              {label(s)}
            </h2>
            <label className="check">
              <input type="checkbox" checked={hideClashes} onChange={(e) => setHideClashes(e.target.checked)} />
              <span>{t("builderFits")}</span>
            </label>
            <button type="button" className="icon-btn" onClick={() => setSlot(null)} aria-label={t("close")}>
              <CloseIcon size={20} />
            </button>
          </div>
          {!parts ? (
            <p className="hint" role="status">
              {t("loading")}
            </p>
          ) : shown.length ? (
            <ul className="part-list">
              {shown.map((p) => {
                const err = p.issues.find((i) => i.severity === "error");
                const warn = p.issues.find((i) => i.severity === "warning");
                return (
                  <li key={p.variantId} className="part" data-fit={err ? "clash" : warn ? "warn" : "ok"}>
                    <span className="slot-plate">
                      <ProductVisual name={p.product.name} kind={p.product.category.kind} model={p.product.model} image={p.product.image} sizes="64px" />
                    </span>
                    <span className="part-main">
                      <Link href={href(locale, `/product/${p.product.slug}`)} className="slot-name" target="_blank">
                        {p.product.name}
                      </Link>
                      <span className="part-figures">
                        {p.product.highlights.slice(0, 3).map((h) => (
                          <span key={h.key}>{formatSpec(h.key, h.value as never, locale)}</span>
                        ))}
                      </span>
                      <span className={`part-fit is-${err ? "error" : warn ? "warning" : "ok"}`}>
                        {err ? t("builderClash") : warn ? t("builderWarn") : t("builderFits")}
                        {err || warn ? `: ${(err ?? warn)!.text}` : ""}
                      </span>
                    </span>
                    <span className="part-buy">
                      <Price minor={p.product.priceMinor} locale={locale} size="sm" />
                      <button type="button" className="btn btn-primary" disabled={Boolean(err) || p.product.stock === "out"} onClick={() => choose(s, p.variantId)}>
                        {t("builderChoose")}
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="empty">{t("builderEmpty")}</p>
          )}
        </section>
  );

  return (
    <div className="builder">
      <div className="builder-main">
        <ol className="slots" id="builder-slots">
          {BUILD_SLOTS.map((s) => {
            const items = itemsBySlot.get(s) ?? [];
            const issues = slotIssues(s);
            const bad = issues.some((i) => i.severity === "error");
            return (
              <li key={s} className="slot" data-open={slot === s || undefined} data-state={items.length ? (bad ? "bad" : issues.length ? "warn" : "ok") : undefined}>
                <div className="slot-head">
                  <span className="slot-mark" aria-hidden="true">
                    {items.length ? bad ? <AlertIcon size={16} /> : <CheckIcon size={16} /> : null}
                  </span>
                  <span className="slot-label">
                    {label(s)}
                    <span className="hint">{REQUIRED.has(s) || (s === "cooler" && check?.missing.includes("cooler")) ? t("builderRequired") : t("builderOptional")}</span>
                  </span>
                  <button type="button" className="btn btn-ghost slot-btn" aria-expanded={slot === s} aria-controls={`parts-${s}`} onClick={() => setSlot(slot === s ? null : s)}>
                    {items.length && !MULTI_SLOTS.has(s) ? t("builderChange") : t("builderChoose")}
                  </button>
                </div>
                {items.map((it) => (
                  <div key={it.variantId} className="slot-pick">
                    <span className="slot-plate">
                      <ProductVisual name={it.product.name} kind={it.product.category.kind} model={it.product.model} image={it.product.image} sizes="48px" />
                    </span>
                    <Link href={href(locale, `/product/${it.product.slug}`)} className="slot-name">
                      {it.product.name}
                    </Link>
                    <span className="fig">{money(it.priceMinor * it.quantity, locale)}</span>
                    <button type="button" className="icon-btn" onClick={() => removePick(s, it.variantId)} aria-label={t("removeItem", { name: it.product.name })}>
                      <CloseIcon size={18} />
                    </button>
                  </div>
                ))}
                {issues.map((i) => (
                  <p key={i.code} className={`slot-issue is-${i.severity}`}>
                    {i.text}
                  </p>
                ))}
                {slot === s ? partsPanel(s) : null}
              </li>
            );
          })}
        </ol>

      </div>

      <aside className="panel flow-side builder-side" aria-label={t("orderSummary")}>
        <h2 className="side-title">{t("builderTitle")}</h2>
        <div className="power" role="img" aria-label={check ? t("builderPower", { load: num(check.loadW, locale), rec: num(check.recommendedW, locale) }) : ""}>
          <div className="power-track">
            <span className="power-load" style={{ inlineSize: `${((check?.loadW ?? 0) / max) * 100}%` }} />
            <span className="power-rec" style={{ insetInlineStart: `${((check?.recommendedW ?? 0) / max) * 100}%` }} />
            {psuW ? <span className="power-psu" style={{ insetInlineStart: `${(psuW / max) * 100}%` }} /> : null}
          </div>
          <p className="hint">{check ? t("builderPower", { load: num(check.loadW, locale), rec: num(check.recommendedW, locale) }) : ""}</p>
        </div>
        {errors.length ? (
          <ul className="issues">
            {errors.map((i) => (
              <li key={i.code} className="notice notice-bad">
                <AlertIcon size={18} />
                {i.text}
              </li>
            ))}
          </ul>
        ) : check?.complete ? (
          <p className="form-ok">{t("builderCompatible")}</p>
        ) : check?.missing.length ? (
          <p className="hint">{t("builderIncomplete", { parts: check.missing.map(label).join(locale === "ar" ? "، " : ", ") })}</p>
        ) : null}
        {others.length ? (
          <ul className="issues">
            {others.map((i) => (
              <li key={i.code} className="notice">
                <InfoIcon size={18} />
                {i.text}
              </li>
            ))}
          </ul>
        ) : null}
        <dl className="summary">
          <div className="summary-total">
            <dt>{t("total")}</dt>
            <dd>{money(check?.totalMinor ?? 0, locale)}</dd>
          </div>
        </dl>
        <button type="button" className="btn btn-primary btn-lg btn-block" disabled={busy || !check?.items.length || errors.length > 0} onClick={() => void addAll()}>
          {t("builderAddAll")}
        </button>
        <button type="button" className="btn btn-ghost btn-block" disabled={!check?.items.length} onClick={() => void share()}>
          {t("builderShare")}
        </button>
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            setBuild({});
            setSlot("cpu");
          }}
        >
          {t("builderReset")}
        </button>
      </aside>
    </div>
  );
}
