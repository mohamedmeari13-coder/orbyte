"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/client-api";
import { date, dateTime, href, money } from "@/lib/format";
import { useStore } from "@/lib/store-context";
import { CheckIcon, PhoneIcon, PinIcon } from "../Icons";

interface Repair {
  number: string;
  device: string;
  status: string;
  statusLabel: string;
  issue: string;
  diagnosis: string | null;
  warrantyStatus: string;
  promisedAt: string | null;
  branch: { name: string; phone: string | null; address: { city?: string; street?: string; houseNumber?: string } | null };
  quote: { totalMinor: number; lines: { description: string; quantity: number; unitPriceMinor: number }[]; awaiting: boolean; sentAt: string | null } | null;
  depositMinor: number;
  timeline: { status: string | null; label: string | null; note: string | null; at: string }[];
}

const KEY = "ob_repair";

/**
 * A repair followed with the code on the intake receipt and the last four digits of the phone.
 * The quote link from the message (?approve=token) lets the customer approve or decline here.
 */
export function Repairs() {
  const { t, locale } = useStore();
  const params = useSearchParams();
  const router = useRouter();
  const urlCode = (params.get("code") ?? "").toUpperCase();
  const approveToken = params.get("approve");
  const [code, setCode] = useState(urlCode);
  const [phone, setPhone] = useState("");
  const [repair, setRepair] = useState<Repair | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [decided, setDecided] = useState<"approved" | "declined" | null>(null);

  const look = useCallback(
    async (c: string, p: string) => {
      setBusy(true);
      setError("");
      try {
        const r = await api<Repair>(`/repairs/track?code=${encodeURIComponent(c)}&phone=${encodeURIComponent(p)}`, { locale });
        setRepair(r);
        sessionStorage.setItem(KEY, JSON.stringify({ code: c, phone: p }));
      } catch (err) {
        setRepair(null);
        setError(err instanceof ApiError && err.status === 404 ? t("repairNotFound") : err instanceof ApiError ? err.message : t("errorGeneric"));
      } finally {
        setBusy(false);
      }
    },
    [locale, t],
  );

  // Arriving from the home page form or a reload: the phone digits were kept for this tab only.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { code: string; phone: string } | null;
      if (saved && (!urlCode || saved.code === urlCode)) {
        setCode(saved.code);
        setPhone(saved.phone);
        void look(saved.code, saved.phone);
      }
    } catch {
      /* nothing saved */
    }
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const decide = async (approve: boolean) => {
    if (!approveToken || !repair) return;
    setBusy(true);
    setError("");
    try {
      await api("/repairs/decision", { method: "POST", body: { code, phone, token: approveToken, approve }, locale });
      setDecided(approve ? "approved" : "declined");
      router.replace(`?code=${code}`, { scroll: false });
      await look(code, phone);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("errorGeneric"));
    } finally {
      setBusy(false);
    }
  };

  if (!repair)
    return (
      <form
        className="panel track-form"
        onSubmit={(e) => {
          e.preventDefault();
          void look(code.trim().toUpperCase(), phone);
        }}
      >
        <p>{t("repairsIntro")}</p>
        <div className="fields">
          <label className="field">
            <span>{t("repairCode")}</span>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required maxLength={8} pattern="[A-Za-z0-9]{8}" autoComplete="off" dir="ltr" />
          </label>
          <label className="field">
            <span>{t("phoneLast4")}</span>
            <input value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 4))} required inputMode="numeric" pattern="\d{4}" dir="ltr" autoComplete="off" />
          </label>
        </div>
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

  const addr = repair.branch.address;
  const due = repair.warrantyStatus === "IN_WARRANTY" ? 0 : Math.max(0, (repair.quote?.totalMinor ?? 0) - repair.depositMinor);
  return (
    <div className="repair">
      <header className="repair-head">
        <p className="hint">{repair.number}</p>
        <h2 className="sec-title">{repair.device}</h2>
        <p className="repair-status">
          <span className="tag">{repair.statusLabel}</span>
          {repair.warrantyStatus === "IN_WARRANTY" ? <span className="tag tag-ok">{t("repairInWarranty")}</span> : null}
        </p>
        {repair.promisedAt && !["READY", "COLLECTED", "CANCELLED", "DECLINED"].includes(repair.status) ? <p>{t("repairPromised", { date: date(repair.promisedAt, locale, "long") })}</p> : null}
      </header>

      {decided ? (
        <p className="form-ok" role="status">
          {decided === "approved" ? t("repairApproved") : t("repairDeclined")}
        </p>
      ) : null}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="order-grid">
        <section className="panel" aria-labelledby="r-progress">
          <h2 id="r-progress" className="side-title">
            {t("repairHistory")}
          </h2>
          <ol className="o-timeline">
            {repair.timeline.map((e, i) => (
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
          <dl className="repair-notes">
            <div>
              <dt>{t("repairIssue")}</dt>
              <dd>{repair.issue}</dd>
            </div>
            {repair.diagnosis ? (
              <div>
                <dt>{t("repairDiagnosis")}</dt>
                <dd>{repair.diagnosis}</dd>
              </div>
            ) : null}
          </dl>
        </section>

        <div className="repair-side">
          {repair.quote ? (
            <section className="panel" aria-labelledby="r-quote">
              <h2 id="r-quote" className="side-title">
                {t("repairQuote")}
              </h2>
              <ul className="mini-lines">
                {repair.quote.lines.map((l, i) => (
                  <li key={i}>
                    <span>
                      {l.description}
                      {l.quantity > 1 ? ` × ${l.quantity}` : ""}
                    </span>
                    <span className="fig">{money(l.unitPriceMinor * l.quantity, locale)}</span>
                  </li>
                ))}
              </ul>
              <dl className="summary">
                <div className="summary-total">
                  <dt>{t("totalQuote")}</dt>
                  <dd>{money(repair.quote.totalMinor, locale)}</dd>
                </div>
                {repair.depositMinor ? <p className="hint">{t("repairDeposit", { amount: money(repair.depositMinor, locale) })}</p> : null}
              </dl>
              {repair.quote.awaiting ? (
                approveToken ? (
                  <div className="repair-decide">
                    <p className="hint">{t("repairQuoteNote")}</p>
                    <button type="button" className="btn btn-primary btn-block" disabled={busy} onClick={() => void decide(true)}>
                      {t("repairApprove")}
                    </button>
                    <button type="button" className="btn btn-ghost btn-block" disabled={busy} onClick={() => void decide(false)}>
                      {t("repairDecline")}
                    </button>
                  </div>
                ) : (
                  <p className="hint">{t("repairDecideLink")}</p>
                )
              ) : null}
              {repair.status === "READY" ? <p className="o-where">{t("repairDue", { amount: money(due, locale) })}</p> : null}
            </section>
          ) : null}

          <section className="panel" aria-labelledby="r-branch">
            <h2 id="r-branch" className="side-title">
              {t("repairBranch")}
            </h2>
            <p className="branch-addr">
              <PinIcon size={16} />
              <a href={href(locale, "/stores")}>{repair.branch.name}</a>
            </p>
            {addr ? <p className="hint">{[[addr.street, addr.houseNumber].filter(Boolean).join(" "), addr.city].filter(Boolean).join(", ")}</p> : null}
            {repair.branch.phone ? (
              <a className="branch-phone" href={`tel:${repair.branch.phone.replace(/[^\d+]/g, "")}`}>
                <PhoneIcon size={16} /> <span dir="ltr">{repair.branch.phone}</span>
              </a>
            ) : null}
          </section>
        </div>
      </div>
      <button
        type="button"
        className="link-btn"
        onClick={() => {
          sessionStorage.removeItem(KEY);
          setRepair(null);
          setCode("");
          setPhone("");
          setDecided(null);
          router.replace("?", { scroll: false });
        }}
      >
        {t("repairOther")}
      </button>
    </div>
  );
}
