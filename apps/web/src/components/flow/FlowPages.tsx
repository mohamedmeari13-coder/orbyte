"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/client-api";
import { href, money } from "@/lib/format";
import { useStore } from "@/lib/store-context";
import { Complete, NotHere, OrderDetails, PayAgain, useOrder } from "./OrderView";

export function CompletePage({ number, failed }: { number: string | null; failed: boolean }) {
  if (!number) return <NotHere />;
  return <Complete number={number} failed={failed} />;
}

/** Stands in for a payment provider's page while the store runs on test settings. */
export function SandboxPay({ id }: { id: string }) {
  const { t, locale } = useStore();
  const router = useRouter();
  const [info, setInfo] = useState<{ amountMinor: number; status: string; orderNumber: string | null } | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ amountMinor: number; status: string; orderNumber: string | null }>(`/payments/sandbox/${encodeURIComponent(id)}`, { locale })
      .then(setInfo)
      .catch(() => setMissing(true));
  }, [id, locale]);
  const finish = async (outcome: "captured" | "failed") => {
    setBusy(true);
    try {
      const r = await api<{ orderNumber: string | null }>(`/payments/sandbox/${encodeURIComponent(id)}`, { method: "POST", body: { outcome }, locale });
      router.push(`${href(locale, "/checkout/complete")}?order=${encodeURIComponent(r.orderNumber ?? info?.orderNumber ?? "")}${outcome === "failed" ? "&failed=1" : ""}`);
    } catch (err) {
      setBusy(false);
      if (err instanceof ApiError) setMissing(true);
    }
  };
  if (missing) return <p className="notice">{t("sandboxNotFound")}</p>;
  return (
    <div className="sandbox panel">
      <h1 className="page-title">{t("sandboxTitle")}</h1>
      <p>{t("sandboxIntro")}</p>
      {info ? <p className="sandbox-amount fig">{t("sandboxAmount", { amount: money(info.amountMinor, locale) })}</p> : null}
      <div className="choice-row">
        <button type="button" className="btn btn-primary btn-lg" disabled={!info || busy} onClick={() => void finish("captured")}>
          {t("sandboxApprove")}
        </button>
        <button type="button" className="btn btn-ghost btn-lg" disabled={!info || busy} onClick={() => void finish("failed")}>
          {t("sandboxDecline")}
        </button>
      </div>
    </div>
  );
}

export function TrackForm({ initial }: { initial: string }) {
  const { t, locale } = useStore();
  const router = useRouter();
  const [number, setNumber] = useState(initial);
  const [contact, setContact] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="form-grid track-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const r = await api<{ number: string; token: string }>("/orders/track", { method: "POST", body: { number: number.trim(), contact: contact.trim() }, locale });
          router.push(`${href(locale, `/order/${r.number}`)}?token=${encodeURIComponent(r.token)}`);
        } catch (err) {
          setBusy(false);
          setError(err instanceof ApiError && (err.status === 404 || err.status === 400) ? t("trackNotFound") : err instanceof ApiError ? err.message : t("errorGeneric"));
        }
      }}
    >
      <label className="field">
        <span>{t("orderNumber")}</span>
        <input value={number} onChange={(e) => setNumber(e.target.value.toUpperCase())} placeholder="OB-000000" dir="ltr" required maxLength={20} autoComplete="off" />
      </label>
      <label className="field">
        <span>{t("emailOrPhone")}</span>
        <input value={contact} onChange={(e) => setContact(e.target.value)} dir="ltr" required maxLength={120} autoComplete="email" />
      </label>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {t("track")}
      </button>
    </form>
  );
}

export function OrderPage({ number, token }: { number: string; token: string | null }) {
  const { t } = useStore();
  const { order, missing, token: tk, reload } = useOrder(number, token, false);
  // Keep the token out of the address bar once it is saved in this browser.
  useEffect(() => {
    if (token && order) window.history.replaceState(null, "", window.location.pathname);
  }, [token, order]);
  if (missing) return <NotHere number={number} />;
  if (!order) return <p className="hint" role="status">{t("loading")}</p>;
  return (
    <>
      <header className="page-head">
        <h1 className="page-title">{t("orderTitle", { number: order.number })}</h1>
        <p className="page-sub">{t("orderPlacedAs", { name: order.contact.name })}</p>
      </header>
      <PayAgain order={order} token={tk} />
      <OrderDetails order={order} token={tk} onChange={() => void reload(false)} />
    </>
  );
}
