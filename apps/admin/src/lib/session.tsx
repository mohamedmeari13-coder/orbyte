"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { direction, type Locale, type LocalizedText, type Permission } from "@orbyte/shared";
import { api, ApiError, setConfirmer } from "./api";
import { L, tx } from "./i18n";

export interface Staff {
  id: string;
  employeeId: string;
  email: string;
  name: string;
  locale: Locale;
  branchId: string | null;
  role: string;
  permissions: Permission[];
  totpEnabled: boolean;
  elevatedUntil: string | null;
}

interface Session {
  staff: Staff;
  locale: Locale;
  t: (text: LocalizedText | string, vars?: Record<string, string | number>) => string;
  can: (...perms: Permission[]) => boolean;
  setLocale: (l: Locale) => void;
  notify: (text: string, kind?: "ok" | "bad") => void;
  refresh: () => Promise<void>;
}

const Ctx = createContext<Session | null>(null);

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}

const W = {
  confirmTitle: L("Confirm it is you", "تأكيد هويتك", "אישור זהות"),
  confirmNote: L("This action needs your password. It stays confirmed for 10 minutes.", "يحتاج هذا الإجراء إلى كلمة المرور. يبقى التأكيد صالحاً 10 دقائق.", "הפעולה דורשת סיסמה. האישור תקף ל-10 דקות."),
  password: L("Password", "كلمة المرور", "סיסמה"),
  confirm: L("Confirm", "تأكيد", "אישור"),
  cancel: L("Cancel", "إلغاء", "ביטול"),
};

/** The signed-in staff member, their language and permissions, short notices, and the password check. */
export function SessionProvider({ initialLocale, children, fallback }: { initialLocale: Locale; children: ReactNode; fallback: ReactNode }) {
  const [staff, setStaff] = useState<Staff | null>(null);
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const [toast, setToast] = useState<{ text: string; kind: "ok" | "bad"; id: number } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const [pw, setPw] = useState("");
  const [pwError, setPwError] = useState("");

  const refresh = useCallback(async () => {
    const me = await api<{ staff: Staff | null }>("/admin/auth/me");
    if (!me.staff) {
      window.location.assign(`/admin/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      return;
    }
    setStaff(me.staff);
    // First visit on this device: use the language saved on the staff member's profile.
    if (!document.cookie.includes("ob_admin_locale=")) {
      document.cookie = `ob_admin_locale=${me.staff.locale}; path=/admin; max-age=31536000; samesite=lax`;
      document.documentElement.lang = me.staff.locale;
      document.documentElement.dir = direction(me.staff.locale);
      setLocaleState(me.staff.locale);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    setConfirmer(
      () =>
        new Promise<boolean>((resolve) => {
          resolver.current = resolve;
          setPw("");
          setPwError("");
          dialog.current?.showModal();
        }),
    );
    return () => setConfirmer(null);
  }, []);

  const setLocale = useCallback((l: Locale) => {
    document.cookie = `ob_admin_locale=${l}; path=/admin; max-age=31536000; samesite=lax`;
    document.documentElement.lang = l;
    document.documentElement.dir = direction(l);
    setLocaleState(l);
  }, []);

  const notify = useCallback((text: string, kind: "ok" | "bad" = "ok") => {
    const id = Date.now();
    setToast({ text, kind, id });
    window.setTimeout(() => setToast((t) => (t?.id === id ? null : t)), 4200);
  }, []);

  const t = useCallback((text: LocalizedText | string, vars?: Record<string, string | number>) => tx(locale, text, vars), [locale]);

  if (!staff) return <>{fallback}</>;
  const perms = new Set(staff.permissions);
  const value: Session = { staff, locale, t, can: (...p) => p.some((x) => perms.has(x)), setLocale, notify, refresh };

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toast-zone" aria-live="polite">
        {toast ? (
          <p key={toast.id} className={`toast toast-${toast.kind}`} role={toast.kind === "bad" ? "alert" : "status"}>
            {toast.text}
          </p>
        ) : null}
      </div>
      <dialog
        ref={dialog}
        className="dialog"
        aria-labelledby="confirm-title"
        onClose={() => {
          resolver.current?.(false);
          resolver.current = null;
        }}
      >
        <form
          className="dialog-body"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await api("/admin/auth/confirm", { method: "POST", body: { password: pw } });
              const done = resolver.current;
              resolver.current = null;
              dialog.current?.close();
              done?.(true);
            } catch (err) {
              setPwError(err instanceof ApiError ? err.message : "Error");
            }
          }}
        >
          <h2 id="confirm-title">{tx(locale, W.confirmTitle)}</h2>
          <p className="muted">{tx(locale, W.confirmNote)}</p>
          <label className="field">
            <span>{tx(locale, W.password)}</span>
            <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" required autoFocus dir="ltr" />
          </label>
          {pwError ? (
            <p className="form-error" role="alert">
              {pwError}
            </p>
          ) : null}
          <div className="dialog-actions">
            <button type="submit" className="btn btn-primary">
              {tx(locale, W.confirm)}
            </button>
            <button type="button" className="btn" onClick={() => dialog.current?.close()}>
              {tx(locale, W.cancel)}
            </button>
          </div>
        </form>
      </dialog>
    </Ctx.Provider>
  );
}
