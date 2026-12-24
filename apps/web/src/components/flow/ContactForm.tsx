"use client";

import { useEffect, useState } from "react";
import { parsePhone } from "@orbyte/shared";
import { api, ApiError } from "@/lib/client-api";
import { useStore } from "@/lib/store-context";

type Field = "name" | "email" | "phone" | "subject" | "message";

/** Opens a support ticket. The hidden "website" field catches form-filling robots. */
export function ContactForm({ initialOrder = "" }: { initialOrder?: string }) {
  const { t, locale } = useStore();
  const [v, setV] = useState({ name: "", email: "", phone: "", subject: "", message: "", orderNumber: initialOrder, website: "" });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState("");

  // Signed-in customers do not type their details again.
  useEffect(() => {
    api<{ customer: { name: string; email: string; phone: string | null } | null }>("/account", { locale })
      .then((a) => a.customer && setV((x) => ({ ...x, name: x.name || a.customer!.name, email: x.email || a.customer!.email, phone: x.phone || (a.customer!.phone ?? "") })))
      .catch(() => undefined);
  }, [locale]);

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((x) => ({ ...x, [k]: e.target.value }));
  const fieldError = (k: Field) =>
    errors[k] ? (
      <span className="field-error" id={`err-${k}`}>
        {errors[k]}
      </span>
    ) : null;

  if (sent)
    return (
      <p className="form-ok panel" role="status">
        {t("messageSent", { number: sent })}
      </p>
    );

  return (
    <form
      className="panel contact-form"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const bad: Partial<Record<Field, string>> = {};
        if (v.name.trim().length < 2) bad.name = t("required");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) bad.email = t("invalidEmail");
        if (!parsePhone(v.phone)) bad.phone = t("invalidPhoneAny");
        if (v.subject.trim().length < 3) bad.subject = t("required");
        if (v.message.trim().length < 10) bad.message = t("messageTooShort");
        setErrors(bad);
        const first = (["name", "email", "phone", "subject", "message"] as Field[]).find((k) => bad[k]);
        if (first) return (form.elements.namedItem(first) as HTMLElement | null)?.focus();
        setBusy(true);
        setError("");
        try {
          const r = await api<{ number: string }>("/support", {
            method: "POST",
            locale,
            body: { contact: { name: v.name, email: v.email, phone: v.phone }, subject: v.subject, message: v.message, ...(v.orderNumber.trim() ? { orderNumber: v.orderNumber.trim().toUpperCase() } : {}), ...(v.website ? { website: v.website } : {}) },
          });
          setSent(r.number);
        } catch (err) {
          if (err instanceof ApiError && err.details?.length) {
            const map: Partial<Record<Field, string>> = {};
            for (const d of err.details) {
              const k = d.path.split(".").pop() as Field;
              if (["name", "email", "phone", "subject", "message"].includes(k)) map[k] = d.message;
            }
            setErrors(map);
          }
          setError(err instanceof ApiError ? err.message : t("errorGeneric"));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="fields">
        <label className="field">
          <span>{t("fullName")}</span>
          <input name="name" value={v.name} onChange={set("name")} required minLength={2} maxLength={100} autoComplete="name" aria-invalid={Boolean(errors.name) || undefined} aria-describedby={errors.name ? "err-name" : undefined} />
          {fieldError("name")}
        </label>
        <label className="field">
          <span>{t("email")}</span>
          <input name="email" type="email" value={v.email} onChange={set("email")} required maxLength={254} autoComplete="email" dir="ltr" aria-invalid={Boolean(errors.email) || undefined} aria-describedby={errors.email ? "err-email" : undefined} />
          {fieldError("email")}
        </label>
        <label className="field">
          <span>{t("phone")}</span>
          <input name="phone" type="tel" value={v.phone} onChange={set("phone")} required minLength={9} maxLength={20} autoComplete="tel" dir="ltr" aria-invalid={Boolean(errors.phone) || undefined} aria-describedby={errors.phone ? "err-phone" : undefined} />
          {fieldError("phone")}
        </label>
        <label className="field">
          <span>{t("optionalLabel", { label: t("orderNumber") })}</span>
          <input name="orderNumber" value={v.orderNumber} onChange={set("orderNumber")} maxLength={20} autoComplete="off" dir="ltr" placeholder="OB-000000" />
        </label>
      </div>
      <label className="field">
        <span>{t("subject")}</span>
        <input name="subject" value={v.subject} onChange={set("subject")} required minLength={3} maxLength={150} aria-invalid={Boolean(errors.subject) || undefined} aria-describedby={errors.subject ? "err-subject" : undefined} />
        {fieldError("subject")}
      </label>
      <label className="field">
        <span>{t("message")}</span>
        <textarea name="message" value={v.message} onChange={set("message")} required minLength={10} maxLength={4000} rows={6} aria-invalid={Boolean(errors.message) || undefined} aria-describedby={errors.message ? "err-message" : undefined} />
        {fieldError("message")}
      </label>
      <label className="hp" aria-hidden="true">
        Website
        <input name="website" value={v.website} onChange={set("website")} tabIndex={-1} autoComplete="off" />
      </label>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {t("sendMessage")}
      </button>
    </form>
  );
}
