"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/client-api";
import { href } from "@/lib/format";
import { useStore } from "@/lib/store-context";

/** Time left on a flash sale, updated every second; says "Ended" when it is over. */
export function Countdown({ endsAt }: { endsAt: string }) {
  const { t, locale } = useStore();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const left = now === null ? null : Math.max(0, new Date(endsAt).getTime() - now);
  if (left === null) return <p className="countdown" />;
  if (left === 0) return <p className="countdown">{t("ended")}</p>;
  const d = Math.floor(left / 86_400_000);
  const h = Math.floor((left % 86_400_000) / 3_600_000);
  const m = Math.floor((left % 3_600_000) / 60_000);
  const s = Math.floor((left % 60_000) / 1000);
  const day = locale === "ar" ? "ي" : locale === "he" ? "י׳" : "d";
  const parts = `${d ? `${d}${day} ` : ""}${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return (
    <p className="countdown" aria-live="off">
      {t("endsIn", { time: "" })}
      <span className="fig countdown-fig">{parts}</span>
    </p>
  );
}

/** Repair code and phone digits, straight to the repair page. */
export function RepairLookup() {
  const { t, locale } = useStore();
  const router = useRouter();
  const [code, setCode] = useState("");
  const [last4, setLast4] = useState("");
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        // The phone digits stay out of the address bar and the browser history.
        const c = code.trim().toUpperCase();
        sessionStorage.setItem("ob_repair", JSON.stringify({ code: c, phone: last4 }));
        router.push(`${href(locale, "/repairs")}?code=${encodeURIComponent(c)}`);
      }}
    >
      <label className="field">
        <span>{t("repairCode")}</span>
        <input value={code} onChange={(e) => setCode(e.target.value)} required maxLength={8} pattern="[A-Za-z0-9]{8}" autoComplete="off" dir="ltr" />
      </label>
      <label className="field field-short">
        <span>{t("phoneLast4")}</span>
        <input value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))} required inputMode="numeric" pattern="\d{4}" dir="ltr" />
      </label>
      <button type="submit" className="btn btn-ghost">
        {t("track")}
      </button>
    </form>
  );
}

/** Example questions that open the assistant panel and ask. */
export function AskPrompts({ prompts }: { prompts: string[] }) {
  const { t } = useStore();
  const [q, setQ] = useState("");
  const ask = (text: string) => window.dispatchEvent(new CustomEvent("orbyte:ask", { detail: text }));
  return (
    <div className="ask-inline">
      <form
        className="ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) ask(q);
          setQ("");
        }}
      >
        <label htmlFor="ask-home" className="sr-only">
          {t("askPlaceholder")}
        </label>
        <input id="ask-home" value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} placeholder={t("askPlaceholder")} autoComplete="off" />
        <button type="submit" className="btn btn-primary">
          {t("ask")}
        </button>
      </form>
      <div className="ask-chips">
        {prompts.map((p) => (
          <button key={p} type="button" className="chip" onClick={() => ask(p)}>
            {p}
          </button>
        ))}
      </div>
    </div>
  );
}

export function NewsletterForm() {
  const { t, locale, boot } = useStore();
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  if (state === "done") return <p className="form-ok" role="status">{t("newsletterDone")}</p>;
  return (
    <form
      className="news-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        setState("busy");
        try {
          await api("/newsletter", { method: "POST", body: { email, consent: true }, locale });
          setState("done");
        } catch (err) {
          setError(err instanceof ApiError && err.status === 400 ? t("invalidEmail") : err instanceof ApiError ? err.message : t("errorGeneric"));
          setState("idle");
        }
      }}
    >
      <label className="field">
        <span>{t("newsletterEmail")}</span>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" aria-invalid={error ? true : undefined} aria-describedby={error ? "news-err" : undefined} />
      </label>
      <label className="check">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
        <span>{t("newsletterConsent", { name: boot.store.name })}</span>
      </label>
      {error ? (
        <p id="news-err" className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={state === "busy" || !consent}>
        {t("newsletterJoin")}
      </button>
    </form>
  );
}
