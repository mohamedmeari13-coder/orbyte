"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { parsePhone } from "@orbyte/shared";
import { api, ApiError } from "@/lib/client-api";
import { date, href, money, num } from "@/lib/format";
import { itemCount } from "@/lib/messages";
import { useStore } from "@/lib/store-context";
import type { ProductCard } from "@/lib/types";
import { ProductGrid } from "../catalog/ListingView";

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  locale: string;
  loyaltyPoints: number;
  optIn: { email: boolean; sms: boolean; whatsapp: boolean };
  companyName: string | null;
  companyNumber: string | null;
  addresses: { id: string; label: string | null; address: { city: string; street: string; houseNumber: string; apartment?: string; floor?: string; entrance?: string; postalCode?: string }; isDefault: boolean }[];
}

const AccountCtx = createContext<{ customer: Customer; setCustomer: (c: Customer) => void } | null>(null);
const useCustomer = () => {
  const c = useContext(AccountCtx);
  if (!c) throw new Error("useCustomer outside AccountShell");
  return c;
};

/** Only paths on this site, so a crafted ?next= cannot send the customer elsewhere. */
function safeNext(next: string | null, locale: string): string {
  return next && /^\/(ar|he|en)\/[^/\\]/.test(next) && !next.startsWith("//") ? next : href(locale as never, "/account");
}

const PASSWORD_OK = (v: string) => v.length >= 10 && /[A-Za-z֐-׿؀-ۿ]/.test(v) && /\d/.test(v);
const EMAIL_OK = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

function PasswordField({ value, onChange, label, error, autoComplete, id }: { value: string; onChange: (v: string) => void; label: string; error?: string; autoComplete: string; id: string }) {
  const { t } = useStore();
  const [show, setShow] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name="password"
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
        maxLength={200}
        autoComplete={autoComplete}
        dir="ltr"
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={error ? `${id}-err` : undefined}
      />
      <label className="check check-sm">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
        <span>{t("showPassword")}</span>
      </label>
      {error ? (
        <span className="field-error" id={`${id}-err`}>
          {error}
        </span>
      ) : null}
    </div>
  );
}

function FormError({ text }: { text: string }) {
  return text ? (
    <p className="form-error" role="alert">
      {text}
    </p>
  ) : null;
}

// ---------------------------------------------------------------- signed out

export function LoginForm() {
  const { t, locale, refreshCart } = useStore();
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"), locale);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="panel auth-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          await api("/account/login", { method: "POST", body: { email, password }, locale });
          await refreshCart();
          router.replace(next);
          router.refresh();
        } catch (err) {
          setError(err instanceof ApiError && err.status === 401 ? t("wrongLogin") : err instanceof ApiError ? err.message : t("errorGeneric"));
          setBusy(false);
        }
      }}
    >
      <label className="field">
        <span>{t("email")}</span>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" dir="ltr" maxLength={200} />
      </label>
      <PasswordField id="login-pw" value={password} onChange={setPassword} label={t("password")} autoComplete="current-password" />
      <FormError text={error} />
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
        {t("signIn")}
      </button>
      <p className="auth-links">
        <Link href={href(locale, "/account/forgot")}>{t("forgot")}</Link>
        <Link href={`${href(locale, "/account/register")}${next !== href(locale, "/account") ? `?next=${encodeURIComponent(next)}` : ""}`}>{t("newHere")}</Link>
      </p>
    </form>
  );
}

export function RegisterForm() {
  const { t, locale, refreshCart } = useStore();
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"), locale);
  const [v, setV] = useState({ name: "", email: "", phone: "", password: "", optEmail: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((x) => ({ ...x, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  const err = (k: string) =>
    errors[k] ? (
      <span className="field-error" id={`reg-${k}-err`}>
        {errors[k]}
      </span>
    ) : null;
  return (
    <form
      className="panel auth-form"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const bad: Record<string, string> = {};
        if (v.name.trim().length < 2) bad.name = t("required");
        if (!EMAIL_OK(v.email)) bad.email = t("invalidEmail");
        if (v.phone.trim() && !parsePhone(v.phone)) bad.phone = t("invalidPhoneAny");
        if (!PASSWORD_OK(v.password)) bad.password = t("passwordRule");
        setErrors(bad);
        const first = ["name", "email", "phone", "password"].find((k) => bad[k]);
        if (first) return document.getElementById(first === "password" ? "reg-pw" : `reg-${first}`)?.focus();
        setBusy(true);
        setError("");
        try {
          await api("/account/register", { method: "POST", locale, body: { name: v.name, email: v.email, ...(v.phone.trim() ? { phone: v.phone } : {}), password: v.password, locale, optIn: { email: v.optEmail, sms: false, whatsapp: false } } });
          await refreshCart();
          router.replace(next);
          router.refresh();
        } catch (er) {
          setError(er instanceof ApiError ? er.message : t("errorGeneric"));
          setBusy(false);
        }
      }}
    >
      <label className="field">
        <span>{t("fullName")}</span>
        <input id="reg-name" value={v.name} onChange={set("name")} autoComplete="name" maxLength={100} aria-invalid={Boolean(errors.name) || undefined} aria-describedby={errors.name ? "reg-name-err" : undefined} />
        {err("name")}
      </label>
      <label className="field">
        <span>{t("email")}</span>
        <input id="reg-email" type="email" value={v.email} onChange={set("email")} autoComplete="email" dir="ltr" maxLength={200} aria-invalid={Boolean(errors.email) || undefined} aria-describedby={errors.email ? "reg-email-err" : undefined} />
        {err("email")}
      </label>
      <label className="field">
        <span>{t("optionalLabel", { label: t("phone") })}</span>
        <input id="reg-phone" type="tel" value={v.phone} onChange={set("phone")} autoComplete="tel" dir="ltr" maxLength={20} aria-invalid={Boolean(errors.phone) || undefined} aria-describedby={errors.phone ? "reg-phone-err" : undefined} />
        {err("phone")}
      </label>
      <PasswordField id="reg-pw" value={v.password} onChange={(p) => setV((x) => ({ ...x, password: p }))} label={t("password")} error={errors.password} autoComplete="new-password" />
      {!errors.password ? <p className="hint">{t("passwordRule")}</p> : null}
      <label className="check">
        <input type="checkbox" checked={v.optEmail} onChange={set("optEmail")} />
        <span>{t("marketingOptIn")}</span>
      </label>
      <FormError text={error} />
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
        {t("register")}
      </button>
      <p className="auth-links">
        <Link href={`${href(locale, "/account/login")}${next !== href(locale, "/account") ? `?next=${encodeURIComponent(next)}` : ""}`}>{t("haveAccount")}</Link>
      </p>
    </form>
  );
}

export function ForgotForm() {
  const { t, locale } = useStore();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (sent)
    return (
      <p className="form-ok panel" role="status">
        {t("resetSent")}
      </p>
    );
  return (
    <form
      className="panel auth-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          await api("/account/password/forgot", { method: "POST", body: { email }, locale });
          setSent(true);
        } catch (err) {
          setError(err instanceof ApiError ? err.message : t("errorGeneric"));
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="field">
        <span>{t("email")}</span>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" dir="ltr" maxLength={200} />
      </label>
      <FormError text={error} />
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
        {t("sendReset")}
      </button>
      <p className="auth-links">
        <Link href={href(locale, "/account/login")}>{t("signIn")}</Link>
      </p>
    </form>
  );
}

export function ResetForm() {
  const { t, locale } = useStore();
  const params = useSearchParams();
  const router = useRouter();
  // The token is read once, then taken out of the address bar.
  const [token] = useState(() => params.get("token") ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (params.get("token")) router.replace("?", { scroll: false });
  }, [params, router]);
  if (done)
    return (
      <div className="panel auth-form">
        <p className="form-ok" role="status">
          {t("passwordSaved")}
        </p>
        <Link className="btn btn-primary btn-block" href={href(locale, "/account/login")}>
          {t("signIn")}
        </Link>
      </div>
    );
  return (
    <form
      className="panel auth-form"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        if (!PASSWORD_OK(password)) {
          setFieldError(t("passwordRule"));
          return document.getElementById("reset-pw")?.focus();
        }
        setFieldError("");
        setBusy(true);
        setError("");
        try {
          await api("/account/password/reset", { method: "POST", body: { token, password }, locale });
          setDone(true);
        } catch (err) {
          setError(err instanceof ApiError ? err.message : t("errorGeneric"));
        } finally {
          setBusy(false);
        }
      }}
    >
      <PasswordField id="reset-pw" value={password} onChange={setPassword} label={t("newPassword")} error={fieldError} autoComplete="new-password" />
      {!fieldError ? <p className="hint">{t("passwordRule")}</p> : null}
      <FormError text={error} />
      <button type="submit" className="btn btn-primary btn-block" disabled={busy || !token}>
        {t("setPassword")}
      </button>
      <p className="auth-links">
        <Link href={href(locale, "/account/forgot")}>{t("sendReset")}</Link>
      </p>
    </form>
  );
}

// ---------------------------------------------------------------- signed in

const SECTIONS = [
  { path: "/account", key: "myOrders" },
  { path: "/account/repairs", key: "myRepairs" },
  { path: "/account/points", key: "myPoints" },
  { path: "/account/builds", key: "myBuilds" },
  { path: "/account/details", key: "myDetails" },
] as const;

/** Every signed-in page: the customer is loaded once; a visitor who is not signed in goes to sign in. */
export function AccountShell({ children }: { children: ReactNode }) {
  const { t, locale, refreshCart } = useStore();
  const router = useRouter();
  const pathname = usePathname();
  const [customer, setCustomer] = useState<Customer | null | undefined>(undefined);

  useEffect(() => {
    api<{ customer: Customer | null }>("/account", { locale })
      .then((a) => {
        if (a.customer) setCustomer(a.customer);
        else router.replace(`${href(locale, "/account/login")}?next=${encodeURIComponent(pathname)}`);
      })
      .catch(() => setCustomer(null));
  }, [locale, pathname, router]);

  if (customer === undefined)
    return (
      <p className="hint" role="status">
        {t("loading")}
      </p>
    );
  if (customer === null) return <p className="form-error">{t("errorGeneric")}</p>;

  return (
    <AccountCtx.Provider value={{ customer, setCustomer }}>
      <div className="account">
        <header className="account-head">
          <h1 className="page-title">{t("hello", { name: customer.name.split(" ")[0] ?? customer.name })}</h1>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={async () => {
              await api("/account/logout", { method: "POST", locale }).catch(() => undefined);
              await refreshCart();
              router.replace(href(locale, "/"));
              router.refresh();
            }}
          >
            {t("signOut")}
          </button>
        </header>
        <nav className="account-nav" aria-label={t("account")}>
          <ul>
            {SECTIONS.map((s) => {
              const to = href(locale, s.path);
              return (
                <li key={s.path}>
                  <Link href={to} aria-current={pathname === to ? "page" : undefined}>
                    {t(s.key)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="account-body">{children}</div>
      </div>
    </AccountCtx.Provider>
  );
}

function useLoad<T>(path: string) {
  const { locale } = useStore();
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    api<T>(path, { locale })
      .then(setData)
      .catch(() => setFailed(true));
  }, [path, locale]);
  useEffect(load, [load]);
  return { data, failed };
}

function Loading({ failed }: { failed: boolean }) {
  const { t } = useStore();
  return failed ? (
    <p className="form-error">{t("errorGeneric")}</p>
  ) : (
    <p className="hint" role="status">
      {t("loading")}
    </p>
  );
}

export function OrdersList() {
  const { t, locale } = useStore();
  const { data, failed } = useLoad<{ number: string; status: string; statusLabel: string; placedAt: string; totalMinor: number; items: number }[]>("/account/orders");
  if (!data) return <Loading failed={failed} />;
  if (!data.length)
    return (
      <div className="empty-state">
        <p className="empty">{t("noOrders")}</p>
        <Link className="btn btn-primary" href={href(locale, "/")}>
          {t("continueShopping")}
        </Link>
      </div>
    );
  return (
    <ul className="rows">
      {data.map((o) => (
        <li key={o.number} className="row-item">
          <Link className="row-main" href={href(locale, `/order/${o.number}`)}>
            <span className="row-title" dir="ltr">
              {o.number}
            </span>
            <span className="hint">
              {t("orderPlaced", { date: date(o.placedAt, locale, "long") })}, {itemCount(locale, o.items)}
            </span>
          </Link>
          <span className="tag">{o.statusLabel}</span>
          <span className="fig row-fig">{money(o.totalMinor, locale)}</span>
        </li>
      ))}
    </ul>
  );
}

export function RepairsList() {
  const { t, locale } = useStore();
  const { data, failed } = useLoad<{
    repairs: { number: string; code: string; device: string; statusLabel: string; createdAt: string }[];
    warranties: { product: string; serial: string | null; imei: string | null; endsAt: string; active: boolean }[];
  }>("/account/repairs");
  if (!data) return <Loading failed={failed} />;
  return (
    <div className="account-sections">
      <section aria-labelledby="acc-repairs">
        <h2 id="acc-repairs" className="side-title">
          {t("myRepairs")}
        </h2>
        {data.repairs.length ? (
          <ul className="rows">
            {data.repairs.map((r) => (
              <li key={r.number} className="row-item">
                <Link
                  className="row-main"
                  href={`${href(locale, "/repairs")}?code=${r.code}`}
                  onClick={() => sessionStorage.removeItem("ob_repair")}
                >
                  <span className="row-title">{r.device}</span>
                  <span className="hint">
                    {r.number}, {date(r.createdAt, locale, "long")}
                  </span>
                </Link>
                <span className="tag">{r.statusLabel}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">{t("noRepairs")}</p>
        )}
      </section>
      <section aria-labelledby="acc-warranty">
        <h2 id="acc-warranty" className="side-title">
          {t("warranties")}
        </h2>
        {data.warranties.length ? (
          <ul className="rows">
            {data.warranties.map((w, i) => (
              <li key={i} className="row-item">
                <span className="row-main">
                  <span className="row-title">{w.product}</span>
                  {w.serial || w.imei ? (
                    <span className="hint" dir="ltr">
                      {w.serial ?? w.imei}
                    </span>
                  ) : null}
                </span>
                <span className={w.active ? "tag tag-ok" : "tag"}>{w.active ? t("warrantyUntil", { date: date(w.endsAt, locale, "long") }) : t("warrantyEnded", { date: date(w.endsAt, locale, "long") })}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">{t("noWarranties")}</p>
        )}
      </section>
    </div>
  );
}

export function PointsView() {
  const { t, locale, boot } = useStore();
  const { data, failed } = useLoad<{ balance: number; history: { points: number; kind: string; at: string; expiresAt: string | null; note: string | null }[] }>("/account/points");
  if (!data) return <Loading failed={failed} />;
  return (
    <div className="account-sections">
      <p className="points-balance">{t("pointsBalance", { points: num(data.balance, locale), amount: money(data.balance * boot.loyalty.pointValueMinor, locale) })}</p>
      {data.history.length ? (
        <ul className="rows">
          {data.history.map((h, i) => (
            <li key={i} className="row-item">
              <span className="row-main">
                <span className="row-title">{h.note ?? h.kind}</span>
                <span className="hint">
                  {date(h.at, locale, "long")}
                  {h.expiresAt && h.points > 0 ? `, ${t("pointsExpire", { date: date(h.expiresAt, locale, "long") })}` : ""}
                </span>
              </span>
              <span className={`fig row-fig ${h.points > 0 ? "is-plus" : ""}`} dir="ltr">
                {h.points > 0 ? "+" : "−"}
                {num(Math.abs(h.points), locale)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">{t("noPoints")}</p>
      )}
    </div>
  );
}

export function BuildsList() {
  const { t, locale } = useStore();
  const { data, failed } = useLoad<{ shareCode: string; name: string; totalMinor: number; compatible: boolean; updatedAt: string }[]>("/account/builds");
  if (!data) return <Loading failed={failed} />;
  if (!data.length)
    return (
      <div className="empty-state">
        <p className="empty">{t("noBuilds")}</p>
        <Link className="btn btn-primary" href={href(locale, "/builder")}>
          {t("builderTitle")}
        </Link>
      </div>
    );
  return (
    <ul className="rows">
      {data.map((b) => (
        <li key={b.shareCode} className="row-item">
          <Link className="row-main" href={`${href(locale, "/builder")}?b=${b.shareCode}`}>
            <span className="row-title">{b.name || t("untitledBuild", { code: b.shareCode })}</span>
            <span className="hint">{date(b.updatedAt, locale, "long")}</span>
          </Link>
          <span className={b.compatible ? "tag tag-ok" : "tag tag-bad"}>{b.compatible ? t("buildFits") : t("buildProblems")}</span>
          <span className="fig row-fig">{money(b.totalMinor, locale)}</span>
        </li>
      ))}
    </ul>
  );
}

export function DetailsForm() {
  const { t, locale } = useStore();
  const { customer, setCustomer } = useCustomer();
  const [v, setV] = useState({ name: customer.name, phone: customer.phone ? (parsePhone(customer.phone)?.display ?? customer.phone) : "", companyName: customer.companyName ?? "", companyNumber: customer.companyNumber ?? "", ...customer.optIn });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [addr, setAddr] = useState({ label: "", city: "", street: "", houseNumber: "", apartment: "", isDefault: false });
  const [addrError, setAddrError] = useState("");
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((x) => ({ ...x, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const bad: Record<string, string> = {};
    if (v.name.trim().length < 2) bad.name = t("required");
    if (v.phone.trim() && !parsePhone(v.phone)) bad.phone = t("invalidPhoneAny");
    setErrors(bad);
    if (Object.keys(bad).length) return;
    setBusy(true);
    setMsg(null);
    const optChanged = v.email !== customer.optIn.email || v.sms !== customer.optIn.sms || v.whatsapp !== customer.optIn.whatsapp;
    try {
      const r = await api<{ customer: Customer }>("/account", {
        method: "PATCH",
        locale,
        body: { name: v.name, ...(v.phone.trim() ? { phone: v.phone } : {}), companyName: v.companyName, companyNumber: v.companyNumber, ...(optChanged ? { optIn: { email: v.email, sms: v.sms, whatsapp: v.whatsapp } } : {}) },
      });
      setCustomer(r.customer);
      setMsg({ ok: true, text: t("changesSaved") });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : t("errorGeneric") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="account-sections">
      <form className="panel details-form" onSubmit={save} noValidate>
        <div className="fields">
          <label className="field">
            <span>{t("fullName")}</span>
            <input value={v.name} onChange={set("name")} autoComplete="name" maxLength={100} aria-invalid={Boolean(errors.name) || undefined} />
            {errors.name ? <span className="field-error">{errors.name}</span> : null}
          </label>
          <label className="field">
            <span>{t("email")}</span>
            <input value={customer.email} readOnly dir="ltr" />
          </label>
          <label className="field">
            <span>{t("phone")}</span>
            <input type="tel" value={v.phone} onChange={set("phone")} onBlur={() => setV((x) => ({ ...x, phone: parsePhone(x.phone)?.display ?? x.phone }))} autoComplete="tel" dir="ltr" maxLength={20} aria-invalid={Boolean(errors.phone) || undefined} />
            {errors.phone ? <span className="field-error">{errors.phone}</span> : null}
          </label>
        </div>
        <fieldset className="fieldset">
          <legend>{t("businessDetails")}</legend>
          <div className="fields">
            <label className="field">
              <span>{t("companyName")}</span>
              <input value={v.companyName} onChange={set("companyName")} maxLength={120} autoComplete="organization" />
            </label>
            <label className="field">
              <span>{t("companyNumber")}</span>
              <input value={v.companyNumber} onChange={set("companyNumber")} maxLength={12} inputMode="numeric" dir="ltr" />
            </label>
          </div>
        </fieldset>
        <fieldset className="fieldset">
          <legend>{t("messagesTitle")}</legend>
          <p className="hint">{t("messagesNote")}</p>
          <label className="check">
            <input type="checkbox" checked={v.email} onChange={set("email")} />
            <span>{t("emailOptIn")}</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={v.sms} onChange={set("sms")} />
            <span>{t("smsOptIn")}</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={v.whatsapp} onChange={set("whatsapp")} />
            <span>{t("whatsappOptIn")}</span>
          </label>
        </fieldset>
        {msg ? (
          <p className={msg.ok ? "form-ok" : "form-error"} role={msg.ok ? "status" : "alert"}>
            {msg.text}
          </p>
        ) : null}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {t("saveChanges")}
        </button>
      </form>

      <section className="panel" aria-labelledby="acc-addresses">
        <h2 id="acc-addresses" className="side-title">
          {t("addresses")}
        </h2>
        {customer.addresses.length ? (
          <ul className="rows">
            {customer.addresses.map((a) => (
              <li key={a.id} className="row-item">
                <span className="row-main">
                  <span className="row-title">{a.label || a.address.city}</span>
                  <span className="hint">{[[a.address.street, a.address.houseNumber].filter(Boolean).join(" "), a.address.apartment, a.address.city].filter(Boolean).join(locale === "ar" ? "، " : ", ")}</span>
                </span>
                {a.isDefault ? <span className="tag">{t("defaultAddress")}</span> : null}
                <button
                  type="button"
                  className="link-btn"
                  onClick={async () => {
                    const r = await api<{ customer: Customer }>(`/account/addresses/${a.id}`, { method: "DELETE", locale });
                    setCustomer(r.customer);
                  }}
                >
                  {t("remove")}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <form
          className="address-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (addr.city.trim().length < 2 || addr.street.trim().length < 2 || !addr.houseNumber.trim()) return setAddrError(t("required"));
            setAddrError("");
            try {
              const r = await api<{ customer: Customer }>("/account/addresses", {
                method: "POST",
                locale,
                body: { label: addr.label || undefined, isDefault: addr.isDefault || !customer.addresses.length, address: { city: addr.city, street: addr.street, houseNumber: addr.houseNumber, ...(addr.apartment ? { apartment: addr.apartment } : {}) } },
              });
              setCustomer(r.customer);
              setAddr({ label: "", city: "", street: "", houseNumber: "", apartment: "", isDefault: false });
            } catch (err) {
              setAddrError(err instanceof ApiError ? err.message : t("errorGeneric"));
            }
          }}
        >
          <div className="fields">
            <label className="field">
              <span>{t("optionalLabel", { label: t("addressLabelField") })}</span>
              <input value={addr.label} onChange={(e) => setAddr((x) => ({ ...x, label: e.target.value }))} maxLength={40} />
            </label>
            <label className="field">
              <span>{t("city")}</span>
              <input value={addr.city} onChange={(e) => setAddr((x) => ({ ...x, city: e.target.value }))} maxLength={60} autoComplete="address-level2" />
            </label>
            <label className="field">
              <span>{t("street")}</span>
              <input value={addr.street} onChange={(e) => setAddr((x) => ({ ...x, street: e.target.value }))} maxLength={80} autoComplete="address-line1" />
            </label>
            <label className="field">
              <span>{t("houseNumber")}</span>
              <input value={addr.houseNumber} onChange={(e) => setAddr((x) => ({ ...x, houseNumber: e.target.value }))} maxLength={10} />
            </label>
            <label className="field">
              <span>{t("apartment")}</span>
              <input value={addr.apartment} onChange={(e) => setAddr((x) => ({ ...x, apartment: e.target.value }))} maxLength={10} />
            </label>
          </div>
          {customer.addresses.length ? (
            <label className="check">
              <input type="checkbox" checked={addr.isDefault} onChange={(e) => setAddr((x) => ({ ...x, isDefault: e.target.checked }))} />
              <span>{t("makeDefault")}</span>
            </label>
          ) : null}
          <FormError text={addrError} />
          <button type="submit" className="btn btn-ghost" disabled={customer.addresses.length >= 10}>
            {t("addAddress")}
          </button>
        </form>
      </section>
    </div>
  );
}

/** Saved products work without an account; they move into it on sign-in. */
export function SavedList() {
  const { t, locale, saved } = useStore();
  const [products, setProducts] = useState<ProductCard[] | null>(null);
  useEffect(() => {
    api<{ products: ProductCard[] }>("/wishlist", { locale })
      .then((r) => setProducts(r.products))
      .catch(() => setProducts([]));
  }, [locale]);
  if (!products)
    return (
      <p className="hint" role="status">
        {t("loading")}
      </p>
    );
  const shown = products.filter((p) => saved.has(p.id));
  return shown.length ? (
    <ProductGrid products={shown} locale={locale} />
  ) : (
    <div className="empty-state">
      <p className="empty">{t("noSaved")}</p>
      <Link className="btn btn-primary" href={href(locale, "/")}>
        {t("continueShopping")}
      </Link>
    </div>
  );
}
