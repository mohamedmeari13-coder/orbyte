"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { LocalizedText } from "@orbyte/shared";
import { api, ApiError } from "@/lib/api";
import { L } from "@/lib/i18n";
import { useSession } from "@/lib/session";

export const W = {
  loading: L("Loading…", "جارٍ التحميل…", "טוען…"),
  failed: L("This did not load. Try again.", "لم يُحمَّل. حاول مجدداً.", "לא נטען. נסו שוב."),
  retry: L("Try again", "حاول مجدداً", "לנסות שוב"),
  save: L("Save", "حفظ", "שמירה"),
  saved: L("Saved", "تم الحفظ", "נשמר"),
  cancel: L("Cancel", "إلغاء", "ביטול"),
  close: L("Close", "إغلاق", "סגירה"),
  add: L("Add", "إضافة", "הוספה"),
  edit: L("Edit", "تعديل", "עריכה"),
  delete: L("Delete", "حذف", "מחיקה"),
  search: L("Search", "بحث", "חיפוש"),
  all: L("All", "الكل", "הכול"),
  none: L("Nothing here yet.", "لا شيء هنا بعد.", "אין כאן עדיין כלום."),
  noMatch: L("Nothing matches these filters.", "لا شيء يطابق هذه الفلاتر.", "אין התאמות לסינון."),
  previous: L("Previous", "السابق", "הקודם"),
  next: L("Next", "التالي", "הבא"),
  pageOf: L("Page {page} of {pages}", "صفحة {page} من {pages}", "עמוד {page} מתוך {pages}"),
  results: L("{n} results", "{n} نتيجة", "{n} תוצאות"),
  demo: L("Demo", "تجريبي", "הדגמה"),
  yes: L("Yes", "نعم", "כן"),
  no: L("No", "لا", "לא"),
  error: L("Something went wrong. Try again.", "حدث خطأ. حاول مجدداً.", "משהו השתבש. נסו שוב."),
  from: L("From", "من", "מ-"),
  to: L("To", "إلى", "עד"),
};

/** Loads a GET endpoint; reload() fetches again. */
export function useLoad<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const reload = useCallback(async () => {
    if (!path) return;
    const n = ++seq.current;
    setLoading(true);
    try {
      const d = await api<T>(path);
      if (n === seq.current) {
        setData(d);
        setError(null);
      }
    } catch (err) {
      if (n === seq.current) setError(err instanceof ApiError ? err.message : "error");
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, error, loading, reload, setData };
}

export function PageHead({ title, sub, actions, back }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; back?: { href: string; label: LocalizedText } }) {
  const { t } = useSession();
  return (
    <header className="page-head">
      <div>
        {back ? (
          <Link className="back" href={back.href}>
            {t(back.label)}
          </Link>
        ) : null}
        <h1>{title}</h1>
        {sub ? <p className="muted">{sub}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}

export function Loading({ error, onRetry }: { error?: string | null; onRetry?: () => void }) {
  const { t } = useSession();
  if (error)
    return (
      <div className="state">
        <p className="form-error">{t(W.failed)}</p>
        {onRetry ? (
          <button type="button" className="btn" onClick={onRetry}>
            {t(W.retry)}
          </button>
        ) : null}
      </div>
    );
  return (
    <p className="state muted" role="status">
      {t(W.loading)}
    </p>
  );
}

export function Empty({ text, action }: { text: LocalizedText | string; action?: ReactNode }) {
  const { t } = useSession();
  return (
    <div className="state">
      <p className="muted">{t(text)}</p>
      {action}
    </div>
  );
}

export interface Column<R> {
  key: string;
  label: LocalizedText;
  render: (row: R) => ReactNode;
  /** Figures line up on the end edge. */
  num?: boolean;
  width?: string;
}

export function Table<R>({ rows, columns, rowHref, rowKey, empty, caption }: { rows: R[]; columns: Column<R>[]; rowHref?: (row: R) => string; rowKey: (row: R) => string; empty?: LocalizedText; caption?: string }) {
  const { t } = useSession();
  if (!rows.length) return <Empty text={empty ?? W.none} />;
  return (
    <div className="table-wrap">
      <table className="table">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={c.num ? "num" : undefined} style={c.width ? { inlineSize: c.width } : undefined}>
                {t(c.label)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const href = rowHref?.(r);
            return (
              <tr key={rowKey(r)} className={href ? "linked" : undefined}>
                {columns.map((c, i) => (
                  <td key={c.key} className={c.num ? "num" : undefined}>
                    {href && i === 0 ? (
                      <Link href={href} className="row-link">
                        {c.render(r)}
                      </Link>
                    ) : (
                      c.render(r)
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({ page, total, size, onPage }: { page: number; total: number; size: number; onPage: (p: number) => void }) {
  const { t } = useSession();
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label={t(W.pageOf, { page, pages })}>
      <button type="button" className="btn btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {t(W.previous)}
      </button>
      <span className="muted">{t(W.pageOf, { page, pages })}</span>
      <button type="button" className="btn btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        {t(W.next)}
      </button>
    </nav>
  );
}

/** A status chip. The tone carries meaning only: ok (done), warn (needs someone), bad (failed or stopped). */
export function Tag({ children, tone }: { children: ReactNode; tone?: "ok" | "warn" | "bad" | "info" | "demo" }) {
  return <span className={`tag${tone ? ` tag-${tone}` : ""}`}>{children}</span>;
}

export function Field({ label, hint, error, children, wide }: { label: LocalizedText | string; hint?: LocalizedText | string; error?: string; children: ReactNode; wide?: boolean }) {
  const { t } = useSession();
  return (
    <label className={`field${wide ? " field-wide" : ""}`}>
      <span className="field-label">{t(label)}</span>
      {children}
      {hint ? <span className="field-hint">{t(hint)}</span> : null}
      {error ? <span className="field-error">{error}</span> : null}
    </label>
  );
}

/** A panel that slides in from the end edge, for editing one record without leaving the list. */
export function Drawer({ open, title, onClose, children, footer }: { open: boolean; title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const { t } = useSession();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="drawer" onClose={onClose} aria-labelledby="drawer-title">
      <div className="drawer-head">
        <h2 id="drawer-title">{title}</h2>
        <button type="button" className="btn btn-sm" onClick={onClose}>
          {t(W.close)}
        </button>
      </div>
      <div className="drawer-body">{open ? children : null}</div>
      {footer ? <div className="drawer-foot">{footer}</div> : null}
    </dialog>
  );
}

/** Period chooser for reports and the dashboard: from and to dates. */
export function Period({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  const { t } = useSession();
  return (
    <div className="period">
      <label>
        <span>{t(W.from)}</span>
        <input type="date" value={from} max={to} onChange={(e) => onChange(e.target.value, to)} />
      </label>
      <label>
        <span>{t(W.to)}</span>
        <input type="date" value={to} min={from} onChange={(e) => onChange(from, e.target.value)} />
      </label>
    </div>
  );
}

/** Reads a filter from the address bar and writes it back, so a filtered list can be shared or reloaded. */
export function useQueryState(keys: string[]) {
  const read = () => {
    if (typeof window === "undefined") return {} as Record<string, string>;
    const p = new URLSearchParams(window.location.search);
    return Object.fromEntries(keys.map((k) => [k, p.get(k) ?? ""])) as Record<string, string>;
  };
  const [state, setState] = useState<Record<string, string>>(read);
  const update = useCallback((patch: Record<string, string>) => {
    setState((s) => {
      const next = { ...s, ...patch };
      const p = new URLSearchParams();
      for (const [k, v] of Object.entries(next)) if (v) p.set(k, v);
      const q = p.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${q ? `?${q}` : ""}`);
      return next;
    });
  }, []);
  return [state, update] as const;
}
