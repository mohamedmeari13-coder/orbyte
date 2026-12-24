"use client";

import { money } from "@/lib/format";
import { useStore } from "@/lib/store-context";
import type { Quote } from "@/lib/types";

/** The money part of a cart or checkout: every line that changes the total, then the total. */
export function Summary({ q, shippingKnown, shippingNote }: { q: Quote; shippingKnown: boolean; shippingNote?: string }) {
  const { t, locale } = useStore();
  return (
    <dl className="summary">
      <div>
        <dt>{t("subtotal")}</dt>
        <dd>{money(q.subtotalMinor, locale)}</dd>
      </div>
      {q.bundleSavingsMinor ? (
        <div className="summary-save">
          <dt>{t("bundleSavings")}</dt>
          <dd>−{money(q.bundleSavingsMinor, locale)}</dd>
        </div>
      ) : null}
      {q.discountMinor ? (
        <div className="summary-save">
          <dt>{q.promotion?.name || t("discount")}</dt>
          <dd>−{money(q.discountMinor, locale)}</dd>
        </div>
      ) : null}
      {q.pointsMinor ? (
        <div className="summary-save">
          <dt>{t("points")}</dt>
          <dd>−{money(q.pointsMinor, locale)}</dd>
        </div>
      ) : null}
      <div>
        <dt>{t("shipping")}</dt>
        <dd>{!shippingKnown ? (shippingNote ?? t("shippingAtCheckout")) : q.shippingMinor ? money(q.shippingMinor, locale) : t("free")}</dd>
      </div>
      <div className="summary-total">
        <dt>{t("total")}</dt>
        <dd>{money(q.totalMinor, locale)}</dd>
      </div>
      {q.giftCard ? (
        <div className="summary-save">
          <dt>
            {t("giftCard")} ···{q.giftCard.last4}
          </dt>
          <dd>−{money(q.giftCard.appliedMinor, locale)}</dd>
        </div>
      ) : null}
      <p className="hint summary-vat">{t("vatIncluded", { amount: money(q.vatMinor, locale) })}</p>
    </dl>
  );
}

const KNOWN = new Set(["promo_invalid", "promo_expired", "promo_used_up", "promo_min_subtotal", "promo_not_applicable", "gift_card_invalid", "gift_card_empty", "points_not_allowed", "points_below_minimum", "points_too_many", "no_delivery_zone", "below_minimum"]);

/** What stops the order, in words. (Line problems show on their lines.) */
export function QuoteProblems({ q }: { q: Quote }) {
  const { t, locale } = useStore();
  const shown = q.problems.filter((p) => KNOWN.has(p.code));
  if (!shown.length) return null;
  return (
    <ul className="problems" role="alert">
      {shown.map((p) => (
        <li key={p.code} className="notice notice-bad">
          {t(p.code as "promo_invalid", { amount: money(p.detail ?? 0, locale), n: p.detail ?? 0 })}
        </li>
      ))}
    </ul>
  );
}
