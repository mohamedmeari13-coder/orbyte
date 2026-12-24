"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError, newIdempotencyKey } from "@/lib/client-api";
import { dateTime, href, money } from "@/lib/format";
import { orderToken, rememberOrder } from "@/lib/orders";
import { useStore } from "@/lib/store-context";
import { CheckIcon } from "../Icons";

export interface Order {
  number: string;
  status: string;
  statusLabel: string;
  placedAt: string;
  paidAt: string | null;
  expiresAt: string | null;
  fulfillment: "DELIVERY" | "PICKUP";
  pickupBranch: { name: string; address: Record<string, string> | null; phone: string | null } | null;
  shippingAddress: Record<string, string> | null;
  eta: { from: string; to: string } | null;
  contact: { name: string; email: string; phone: string };
  items: { id: string; slug: string; name: string; variantName: string; options: Record<string, string>; sku: string; quantity: number; unitPriceMinor: number; discountMinor: number; totalMinor: number; returnedQty: number; warrantyMonths: number }[];
  totals: { subtotalMinor: number; discountMinor: number; pointsMinor: number; shippingMinor: number; giftCardMinor: number; totalMinor: number; vatMinor: number; vatPercent: number; pointsEarned: number };
  timeline: { status: string | null; label: string | null; note: string | null; at: string }[];
  payments: { provider: string; status: string; amountMinor: number; refundedMinor: number; cardLast4: string | null; at: string }[];
  shipments: { carrier: string; trackingNumber: string | null; trackingUrl: string | null; status: string; shippedAt: string | null }[];
  invoices: { id: string; number: string; type: string; totalMinor: number; issuedAt: string; providerUrl: string | null }[];
  returns: { number: string; status: string; statusLabel: string; refundMinor: number; createdAt: string }[];
  canPay: boolean;
}

type Start = { kind: "redirect"; url: string } | { kind: "post"; url: string; fields: Record<string, string> };

function go(payment: Start) {
  if (payment.kind === "redirect") return window.location.assign(payment.url);
  const form = document.createElement("form");
  form.method = "post";
  form.action = payment.url;
  for (const [k, v] of Object.entries(payment.fields)) form.append(Object.assign(document.createElement("input"), { type: "hidden", name: k, value: v }));
  document.body.append(form);
  form.submit();
}

/**
 * Loads an order with the token this browser kept (or one from the link) and keeps it fresh while
 * a payment is still being confirmed.
 */
export function useOrder(number: string, linkToken: string | null, refresh: boolean) {
  const { locale } = useStore();
  const [order, setOrder] = useState<Order | null>(null);
  const [missing, setMissing] = useState(false);
  const [token, setToken] = useState<string | undefined>(undefined);

  const load = useCallback(
    async (ask: boolean) => {
      const tk = linkToken ?? orderToken(number);
      setToken(tk);
      try {
        const o = ask ? await api<Order>(`/orders/${encodeURIComponent(number)}/refresh`, { method: "POST", body: { token: tk }, locale }) : await api<Order>(`/orders/${encodeURIComponent(number)}${tk ? `?token=${encodeURIComponent(tk)}` : ""}`, { locale });
        if (linkToken) rememberOrder(number, linkToken);
        setOrder(o);
        return o;
      } catch (err) {
        if (err instanceof ApiError && (err.status === 404 || err.status === 400)) setMissing(true);
        return null;
      }
    },
    [number, linkToken, locale],
  );

  useEffect(() => {
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      const o = await load(refresh || tries > 0);
      tries += 1;
      // A payment confirmation can arrive a few seconds after the shopper returns.
      if (o && o.status === "PENDING_PAYMENT" && o.payments.some((p) => p.status === "PENDING") && tries < 6) timer = setTimeout(tick, 2500);
    };
    void tick();
    return () => clearTimeout(timer);
  }, [load, refresh]);

  return { order, missing, token, reload: load };
}

export function OrderDetails({ order, token, onChange, showReturns = true }: { order: Order; token?: string; onChange: () => void; showReturns?: boolean }) {
  const { t, locale, boot } = useStore();
  const paid = order.payments.find((p) => p.status === "CAPTURED" || p.status === "PARTIALLY_REFUNDED" || p.status === "REFUNDED");
  const addr = order.shippingAddress;
  return (
    <div className="order">
      <div className="order-grid">
        <section className="panel" aria-labelledby="o-status">
          <h2 id="o-status" className="side-title">
            {t("orderStatus")}: {order.statusLabel}
          </h2>
          <ol className="o-timeline">
            {order.timeline.map((e, i) => (
              <li key={i}>
                <span className="o-dot" aria-hidden="true">
                  <CheckIcon size={14} />
                </span>
                <span>
                  {e.label ?? e.note}
                  <span className="hint">{dateTime(e.at, locale)}</span>
                </span>
              </li>
            ))}
          </ol>
          {order.shipments.map((s, i) => (
            <p key={i} className="hint">
              {t("courierTracking")}: {s.carrier} {s.trackingUrl ? <a href={s.trackingUrl} rel="noopener noreferrer" target="_blank">{s.trackingNumber ?? s.trackingUrl}</a> : s.trackingNumber}
            </p>
          ))}
          <p className="o-where">
            {order.fulfillment === "PICKUP" && order.pickupBranch
              ? t("pickupAt", { branch: order.pickupBranch.name })
              : addr
                ? t("deliverTo", { address: [[addr.street, addr.houseNumber].filter(Boolean).join(" "), addr.apartment, addr.city].filter(Boolean).join(locale === "ar" ? "، " : ", ") })
                : null}
          </p>
          {paid ? <p className="hint">{t("paidWith", { amount: money(paid.amountMinor, locale), last4: paid.cardLast4 ?? "····" })}</p> : null}
        </section>

        <section className="panel" aria-labelledby="o-items">
          <h2 id="o-items" className="side-title">
            {t("orderItems")}
          </h2>
          <ul className="mini-lines">
            {order.items.map((i) => (
              <li key={i.id}>
                <span className="mini-name">
                  <Link href={href(locale, `/product/${i.slug}`)}>{i.name}</Link>
                  <span className="hint">
                    × {i.quantity}
                    {Object.values(i.options ?? {}).length ? `, ${Object.values(i.options).join(" / ")}` : ""}
                  </span>
                </span>
                <span className="fig">{money(i.totalMinor, locale)}</span>
              </li>
            ))}
          </ul>
          <dl className="summary">
            <div>
              <dt>{t("subtotal")}</dt>
              <dd>{money(order.totals.subtotalMinor, locale)}</dd>
            </div>
            {order.totals.discountMinor ? (
              <div className="summary-save">
                <dt>{t("discount")}</dt>
                <dd>−{money(order.totals.discountMinor, locale)}</dd>
              </div>
            ) : null}
            {order.totals.pointsMinor ? (
              <div className="summary-save">
                <dt>{t("points")}</dt>
                <dd>−{money(order.totals.pointsMinor, locale)}</dd>
              </div>
            ) : null}
            <div>
              <dt>{t("shipping")}</dt>
              <dd>{order.totals.shippingMinor ? money(order.totals.shippingMinor, locale) : t("free")}</dd>
            </div>
            <div className="summary-total">
              <dt>{t("total")}</dt>
              <dd>{money(order.totals.totalMinor, locale)}</dd>
            </div>
            {order.totals.giftCardMinor ? (
              <div className="summary-save">
                <dt>{t("giftCard")}</dt>
                <dd>−{money(order.totals.giftCardMinor, locale)}</dd>
              </div>
            ) : null}
            <p className="hint summary-vat">{t("vatIncluded", { amount: money(order.totals.vatMinor, locale) })}</p>
          </dl>
        </section>
      </div>

      {order.invoices.length ? (
        <section className="pdp-sec" aria-labelledby="o-docs">
          <h2 id="o-docs" className="sec-title">
            {t("orderDocuments")}
          </h2>
          <ul className="doc-list">
            {order.invoices.map((inv) => (
              <li key={inv.id}>
                <a href={inv.providerUrl ?? `/api/v1/orders/${order.number}/invoices/${inv.id}${token ? `?token=${encodeURIComponent(token)}` : ""}`} target="_blank" rel="noopener">
                  {inv.number}
                </a>{" "}
                <span className="hint">
                  {money(inv.totalMinor, locale)}, {dateTime(inv.issuedAt, locale)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {showReturns && order.paidAt && !["CANCELLED", "REFUNDED"].includes(order.status) ? <ReturnForm order={order} token={token} returnDays={boot.checkout.returnDays} onDone={onChange} /> : null}
      {order.returns.length ? (
        <section className="pdp-sec" aria-labelledby="o-returns">
          <h2 id="o-returns" className="sec-title">
            {t("returnsOpen")}
          </h2>
          <ul className="doc-list">
            {order.returns.map((r) => (
              <li key={r.number}>
                {r.number}: {r.statusLabel}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export function PayAgain({ order, token }: { order: Order; token?: string }) {
  const { t, locale, boot } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!order.canPay) return null;
  const due = order.totals.totalMinor - order.totals.giftCardMinor;
  return (
    <div className="pay-again">
      {order.expiresAt ? <p className="hint">{t("payBefore", { time: dateTime(order.expiresAt, locale) })}</p> : null}
      <div className="choice-row">
        {boot.payments.map((p) => (
          <button
            key={p.code}
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                go(await api<Start>(`/orders/${order.number}/pay`, { method: "POST", body: { token, provider: p.code }, idempotencyKey: newIdempotencyKey(), locale }));
              } catch (err) {
                setBusy(false);
                setError(err instanceof ApiError ? err.message : t("errorGeneric"));
              }
            }}
          >
            {t("payAgain", { amount: money(due, locale) })}
            {boot.payments.length > 1 ? ` (${p.label})` : ""}
          </button>
        ))}
      </div>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function ReturnForm({ order, token, returnDays, onDone }: { order: Order; token?: string; returnDays: number; onDone: () => void }) {
  const { t, locale } = useStore();
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const returnable = order.items.filter((i) => i.quantity > i.returnedQty);
  if (!returnable.length) return null;
  if (sent) return <p className="form-ok">{t("returnSent", { number: sent })}</p>;
  return (
    <details className="pdp-sec return-box">
      <summary className="btn btn-ghost">{t("returnItems")}</summary>
      <form
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          const items = Object.entries(qty)
            .filter(([, n]) => n > 0)
            .map(([orderItemId, quantity]) => ({ orderItemId, quantity }));
          if (!items.length) return setError(t("returnQty"));
          setBusy(true);
          setError(null);
          try {
            const r = await api<{ number: string }>(`/orders/${order.number}/returns`, { method: "POST", body: { token, reason, items }, locale });
            setSent(r.number);
            onDone();
          } catch (err) {
            setError(err instanceof ApiError ? err.message : t("errorGeneric"));
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="hint">{t("returns", { days: returnDays })}</p>
        {returnable.map((i) => (
          <label key={i.id} className="field">
            <span>
              {i.name} ({t("returnQty")})
            </span>
            <select value={qty[i.id] ?? 0} onChange={(e) => setQty({ ...qty, [i.id]: Number(e.target.value) })}>
              {Array.from({ length: i.quantity - i.returnedQty + 1 }, (_, n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label className="field">
          <span>{t("returnReason")}</span>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} minLength={3} maxLength={1000} required />
        </label>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {t("returnSend")}
        </button>
      </form>
    </details>
  );
}

/** The confirmation page shoppers come back to from the payment provider. */
export function Complete({ number, failed }: { number: string; failed: boolean }) {
  const { t, locale } = useStore();
  const { order, missing, token, reload } = useOrder(number, null, true);
  const router = useRouter();
  if (missing) return <NotHere number={number} />;
  if (!order) return <p className="hint" role="status">{t("loading")}</p>;
  const ok = Boolean(order.paidAt);
  const pending = !ok && order.payments.some((p) => p.status === "PENDING") && !failed;
  return (
    <div className="complete">
      <p className={`complete-mark ${ok ? "is-ok" : pending ? "is-wait" : "is-bad"}`} aria-hidden="true">
        {ok ? <CheckIcon size={30} /> : null}
      </p>
      <h1 className="page-title">{ok ? t("orderThanks") : pending ? t("orderPending") : t("orderFailed")}</h1>
      <p className="page-sub">
        {t("orderTitle", { number: order.number })}. {ok ? t("orderEmailSent", { email: order.contact.email }) : ""}
      </p>
      {!ok && pending ? (
        <button type="button" className="btn btn-ghost" onClick={() => void reload(true)}>
          {t("checkAgain")}
        </button>
      ) : null}
      {!ok ? <PayAgain order={order} token={token} /> : null}
      <OrderDetails order={order} token={token} onChange={() => router.refresh()} showReturns={false} />
      <p>
        <Link href={`${href(locale, `/order/${order.number}`)}`}>{t("orderTitle", { number: order.number })}</Link>
      </p>
    </div>
  );
}

export function NotHere({ number }: { number?: string }) {
  const { t, locale } = useStore();
  return (
    <div className="complete">
      <p className="notice">{t("orderNotFound")}</p>
      <Link className="btn btn-primary" href={`${href(locale, "/track")}${number ? `?order=${encodeURIComponent(number)}` : ""}`}>
        {t("trackTitle")}
      </Link>
    </div>
  );
}
