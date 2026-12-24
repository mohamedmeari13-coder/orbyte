"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { href, money } from "@/lib/format";
import { useStore } from "@/lib/store-context";
import type { CartLine } from "@/lib/types";
import { CloseIcon, MinusIcon, PlusIcon } from "../Icons";
import { ProductVisual } from "../product/ProductVisual";

export function LineProblem({ line }: { line: CartLine }) {
  const { t } = useStore();
  if (!line.problem) return null;
  const text = line.problem === "unavailable" ? t("problemUnavailable") : line.problem === "out_of_stock" ? t("problemOut") : t("problemReduced", { n: line.available });
  return <p className="line-problem">{text}</p>;
}

/** A − n + control. The buttons say what they do to screen readers ("Fewer", "More"). */
export function Stepper({ value, min = 1, max, onChange, label }: { value: number; min?: number; max: number; onChange: (n: number) => void; label: string }) {
  const { locale } = useStore();
  const less = locale === "ar" ? "إنقاص" : locale === "he" ? "פחות" : "Fewer";
  const more = locale === "ar" ? "زيادة" : locale === "he" ? "יותר" : "More";
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={less} disabled={value <= min} onClick={() => onChange(value - 1)}>
        <MinusIcon size={16} />
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" aria-label={more} disabled={value >= max} onClick={() => onChange(value + 1)}>
        <PlusIcon size={16} />
      </button>
    </div>
  );
}

export function QuantityStepper({ line }: { line: CartLine }) {
  const { t, setQuantity } = useStore();
  const max = Math.max(1, Math.min(10, line.available || 1));
  return <Stepper value={line.quantity} max={Math.max(max, line.quantity)} onChange={(n) => void setQuantity(line.id, n)} label={`${t("quantity")}: ${line.name}`} />;
}

/** The cart, sliding in from the end side after something is added. */
export function CartDrawer() {
  const { t, locale, cart, cartOpen, setCartOpen, removeLine, boot } = useStore();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (cartOpen && !d.open) d.showModal();
    if (!cartOpen && d.open) d.close();
  }, [cartOpen]);

  const lines = cart?.lines ?? [];
  const q = cart?.quote;
  const free = boot.checkout.delivery ? q?.delivery?.freeOverMinor : null;
  return (
    <dialog ref={dialog} className="drawer" aria-labelledby="cart-title" onClose={() => setCartOpen(false)} onClick={(e) => e.target === dialog.current && setCartOpen(false)}>
      <div className="drawer-inner">
        <div className="drawer-head">
          <h2 id="cart-title">{t("cartTitle")}</h2>
          <button type="button" className="icon-btn" onClick={() => setCartOpen(false)} aria-label={t("close")}>
            <CloseIcon />
          </button>
        </div>
        {lines.length === 0 ? (
          <p className="empty">{t("cartEmpty")}</p>
        ) : (
          <>
            <ul className="lines">
              {lines.map((l) => (
                <li key={l.id} className="line">
                  <div className="line-plate">
                    <ProductVisual name={l.name} kind={l.kind} color={l.colorHex} image={l.image} sizes="72px" />
                  </div>
                  <div className="line-main">
                    {l.slug ? (
                      <Link href={href(locale, `/product/${l.slug}`)} onClick={() => setCartOpen(false)} className="line-name">
                        {l.name}
                      </Link>
                    ) : (
                      <span className="line-name">{l.name}</span>
                    )}
                    <p className="line-opts">{Object.values(l.options).join(" / ")}</p>
                    <LineProblem line={l} />
                    <div className="line-row">
                      <QuantityStepper line={l} />
                      <span className="line-total">{money(l.totalMinor, locale)}</span>
                    </div>
                  </div>
                  <button type="button" className="link-btn line-remove" onClick={() => void removeLine(l.id)} aria-label={t("removeItem", { name: l.name })}>
                    {t("remove")}
                  </button>
                </li>
              ))}
            </ul>
            {q ? (
              <div className="drawer-foot">
                {free && q.subtotalMinor < free ? <p className="hint">{t("freeShippingGap", { amount: money(free - q.subtotalMinor, locale) })}</p> : null}
                <div className="sum-row">
                  <span>{t("subtotal")}</span>
                  <span className="fig">{money(q.subtotalMinor - q.bundleSavingsMinor - q.discountMinor, locale)}</span>
                </div>
                <p className="hint">{t("pricesIncludeVat", { vat: q.vatPercent })}</p>
                <Link className="btn btn-primary btn-block" href={href(locale, "/checkout")} onClick={() => setCartOpen(false)}>
                  {t("checkout")}
                </Link>
                <Link className="btn btn-ghost btn-block" href={href(locale, "/cart")} onClick={() => setCartOpen(false)}>
                  {t("cartTitle")}
                </Link>
              </div>
            ) : null}
          </>
        )}
      </div>
    </dialog>
  );
}
