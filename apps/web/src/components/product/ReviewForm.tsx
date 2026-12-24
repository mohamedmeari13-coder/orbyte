"use client";

import Link from "next/link";
import { useState } from "react";
import { api, ApiError } from "@/lib/client-api";
import { href } from "@/lib/format";
import { useStore } from "@/lib/store-context";

export function ReviewForm({ slug }: { slug: string }) {
  const { t, locale } = useStore();
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "signin">("idle");
  const [error, setError] = useState<string | null>(null);
  if (state === "done") return <p className="form-ok" role="status">{t("reviewThanks")}</p>;
  if (state === "signin")
    return (
      <p className="notice" role="status">
        <Link href={`${href(locale, "/account/login")}?next=${encodeURIComponent(`/${locale}/product/${slug}#reviews`)}`}>{t("reviewSignIn")}</Link>
      </p>
    );
  return (
    <details className="review-form">
      <summary className="btn btn-ghost">{t("writeReview")}</summary>
      <form
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!rating) return setError(t("reviewRating"));
          setError(null);
          setState("busy");
          try {
            await api(`/products/${slug}/reviews`, { method: "POST", body: { rating, title: title || undefined, body }, locale });
            setState("done");
          } catch (err) {
            if (err instanceof ApiError && err.status === 401) return setState("signin");
            setError(err instanceof ApiError ? err.message : t("errorGeneric"));
            setState("idle");
          }
        }}
      >
        <fieldset className="rate">
          <legend>{t("reviewRating")}</legend>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="rate-opt">
              <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} required />
              <span>{n}</span>
            </label>
          ))}
        </fieldset>
        <label className="field">
          <span>{t("reviewTitle")}</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
        </label>
        <label className="field">
          <span>{t("reviewBody")}</span>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} minLength={10} maxLength={3000} required />
        </label>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="btn btn-primary" disabled={state === "busy"}>
          {t("reviewSend")}
        </button>
      </form>
    </details>
  );
}
