"use client";

import { useState } from "react";
import type { Locale } from "@orbyte/shared";
import { api, ApiError } from "@/lib/api";
import { L, tx } from "@/lib/i18n";

const W = {
  title: L("Staff sign-in", "دخول الموظفين", "כניסת עובדים"),
  email: L("Work email", "بريد العمل", "דוא״ל עבודה"),
  password: L("Password", "كلمة المرور", "סיסמה"),
  code: L("6-digit code from your authenticator app", "الرمز المكوّن من 6 أرقام من تطبيق المصادقة", "קוד בן 6 ספרות מאפליקציית האימות"),
  signIn: L("Sign in", "دخول", "כניסה"),
  wrong: L("Wrong email or password.", "البريد أو كلمة المرور غير صحيحة.", "דוא״ל או סיסמה שגויים."),
  codeWrong: L("That code is not right. Codes change every 30 seconds.", "الرمز غير صحيح. تتغير الرموز كل 30 ثانية.", "הקוד שגוי. הקודים מתחלפים כל 30 שניות."),
  forgot: L("Forgot the password? The store owner can set a new one from Staff.", "نسيت كلمة المرور؟ يستطيع المالك تعيين كلمة جديدة من صفحة الموظفين.", "שכחתם סיסמה? בעל החנות יכול לקבוע חדשה ממסך העובדים."),
};

/** Only addresses inside the admin, so a crafted ?next= cannot send staff elsewhere. */
const safeNext = (n: string | null) => (n && /^\/admin(\/|$)/.test(n) && !n.startsWith("//") ? n : "/admin");

export function LoginForm({ locale }: { locale: Locale }) {
  const t = (x: Parameters<typeof tx>[1]) => tx(locale, x);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [needCode, setNeedCode] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="login-card"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          await api("/admin/auth/login", { method: "POST", body: { email, password, ...(needCode ? { code } : {}) }, quiet401: true });
          window.location.assign(safeNext(new URLSearchParams(window.location.search).get("next")));
        } catch (err) {
          if (err instanceof ApiError && err.code === "code_required") {
            setNeedCode(true);
          } else if (err instanceof ApiError && err.code === "code_invalid") {
            setError(t(W.codeWrong));
          } else if (err instanceof ApiError && err.code === "bad_credentials") {
            setError(t(W.wrong));
          } else {
            setError(err instanceof ApiError ? err.message : "Error");
          }
          setBusy(false);
        }
      }}
    >
      <div className="side-brand">
        <span className="mark" aria-hidden="true" />
        <span>Orbyte</span>
      </div>
      <h1>{t(W.title)}</h1>
      <label className="field">
        <span className="field-label">{t(W.email)}</span>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" dir="ltr" autoFocus />
      </label>
      <label className="field">
        <span className="field-label">{t(W.password)}</span>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" dir="ltr" />
      </label>
      {needCode ? (
        <label className="field">
          <span className="field-label">{t(W.code)}</span>
          <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} required inputMode="numeric" pattern="\d{6}" autoComplete="one-time-code" dir="ltr" autoFocus />
        </label>
      ) : null}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
        {t(W.signIn)}
      </button>
      <p className="muted small">{t(W.forgot)}</p>
    </form>
  );
}
