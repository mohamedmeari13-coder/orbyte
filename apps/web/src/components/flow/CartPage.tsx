"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/client-api";
import { href, money } from "@/lib/format";
import { saveCodes, savedCodes } from "@/lib/orders";
import { useStore } from "@/lib/store-context";
import type { Cart } from "@/lib/types";
import { LineProblem, QuantityStepper } from "../store/CartDrawer";
import { ProductVisual } from "../product/ProductVisual";
import { QuoteProblems, Summary } from "./Summary";

export function CartPage() {
  const { t, locale, cart, setCart, removeLine } = useStore();
  const [codes, setCodes] = useState<{ promoCode?: string; giftCardCode?: string }>({});
  const [quoted, setQuoted] = useState<Cart | null>(null);
  const [promo, setPromo] = useState("");
  const [gift, setGift] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => setCodes(savedCodes()), []);
  // Price the cart with the codes typed so far.
  useEffect(() => {
    if (!cart) return;
    let live = true;
    api<Cart>("/cart/quote", { method: "POST", body: codes, locale })
      .then((c) => live && setQuoted(c))
      .catch(() => live && setQuoted(null));
    return () => {
      live = false;
    };
  }, [cart, codes, locale]);

  const view = quoted ?? cart;
  const lines = view?.lines ?? [];
  const apply = (next: { promoCode?: string; giftCardCode?: string }) => {
    const merged = { ...codes, ...next };
    for (const k of Object.keys(merged) as (keyof typeof merged)[]) if (!merged[k]) delete merged[k];
    setCodes(merged);
    saveCodes(merged);
  };

  if (cart && !lines.length)
    return (
      <div className="wrap page">
        <h1 className="page-title">{t("cartTitle")}</h1>
        <p className="empty">{t("cartEmpty")}</p>
        <Link className="btn btn-primary" href={href(locale, "/")}>
          {t("continueShopping")}
        </Link>
      </div>
    );

  const blocked = lines.some((l) => l.problem === "unavailable" || l.problem === "out_of_stock");
  return (
    <div className="wrap page">
      <h1 className="page-title">{t("cartTitle")}</h1>
      <div className="flow-grid">
        <section aria-label={t("orderItems")}>
          <ul className="cart-lines">
            {lines.map((l) => (
              <li key={l.id} className="line cart-line">
                <div className="line-plate">
                  <ProductVisual name={l.name} kind={l.kind} color={l.colorHex} image={l.image} sizes="96px" />
                </div>
                <div className="line-main">
                  {l.slug ? (
                    <Link className="line-name" href={href(locale, `/product/${l.slug}`)}>
                      {l.name}
                    </Link>
                  ) : (
                    <span className="line-name">{l.name}</span>
                  )}
                  <span className="line-opts">{[l.brand, Object.values(l.options).join(" / ")].filter(Boolean).join(", ")}</span>
                  <LineProblem line={l} />
                  <div className="line-row">
                    <QuantityStepper line={l} />
                    <span className="line-total">
                      {l.discountMinor ? <s className="price-was">{money(l.regularPriceMinor * l.quantity, locale)}</s> : null} {money(l.totalMinor, locale)}
                    </span>
                  </div>
                  <button type="button" className="link-btn line-remove" onClick={() => void removeLine(l.id)} aria-label={t("removeItem", { name: l.name })}>
                    {t("remove")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <aside className="panel flow-side" aria-label={t("orderSummary")}>
          <h2 className="side-title">{t("orderSummary")}</h2>
          {view ? <Summary q={view.quote} shippingKnown={false} /> : null}
          {view ? <QuoteProblems q={view.quote} /> : null}
          {view?.quote.promotion?.code ? (
            <p className="code-on">
              {t("codeApplied", { code: view.quote.promotion.code })}{" "}
              <button type="button" className="link-btn" onClick={() => apply({ promoCode: "" })}>
                {t("removeCode")}
              </button>
            </p>
          ) : null}
          <details className="codes" open={Boolean(codes.promoCode || codes.giftCardCode) || undefined}>
            <summary>{t("havePromo")}</summary>
            <form
              className="code-form"
              onSubmit={(e) => {
                e.preventDefault();
                apply({ promoCode: promo.trim() });
              }}
            >
              <label className="field">
                <span>{t("promoCode")}</span>
                <input value={promo} onChange={(e) => setPromo(e.target.value)} maxLength={40} autoComplete="off" />
              </label>
              <button type="submit" className="btn btn-ghost">
                {t("apply")}
              </button>
            </form>
            <form
              className="code-form"
              onSubmit={(e) => {
                e.preventDefault();
                apply({ giftCardCode: gift.trim() });
              }}
            >
              <label className="field">
                <span>{t("giftCardCode")}</span>
                <input value={gift} onChange={(e) => setGift(e.target.value)} maxLength={40} autoComplete="off" />
              </label>
              <button type="submit" className="btn btn-ghost">
                {t("apply")}
              </button>
            </form>
          </details>
          <Link
            className="btn btn-primary btn-lg btn-block"
            href={href(locale, "/checkout")}
            aria-disabled={blocked || busy || undefined}
            onClick={(e) => {
              if (blocked) e.preventDefault();
              setBusy(true);
            }}
          >
            {t("checkout")}
          </Link>
          <Link className="btn btn-ghost btn-block" href={href(locale, "/")}>
            {t("continueShopping")}
          </Link>
        </aside>
      </div>
    </div>
  );
}

/** Turns an API error from checkout into something a shopper can act on. */
export function errorText(err: unknown, t: (k: "errorGeneric" | "priceChanged") => string) {
  if (err instanceof ApiError && err.code === "price_changed") return t("priceChanged");
  return err instanceof ApiError ? err.message : t("errorGeneric");
}
