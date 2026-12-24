"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/client-api";
import { href, money } from "@/lib/format";
import { useStore } from "@/lib/store-context";
import type { ProductCard } from "@/lib/types";
import { ChatIcon, CloseIcon } from "../Icons";

interface Reply {
  text: string;
  products: ProductCard[];
  chips: string[];
  links: { label: string; href: string }[];
}

type Msg = { role: "user"; text: string } | ({ role: "assistant" } & Reply);

/** The shopping assistant: answers only from the catalogue and policies (no outside AI service). */
export function Assistant() {
  const { t, locale } = useStore();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.show();
    if (!open && d.open) d.close();
  }, [open]);

  // Other parts of the page (the home section) open the panel with a question.
  useEffect(() => {
    const onAsk = (e: Event) => {
      const q = (e as CustomEvent<string>).detail;
      setOpen(true);
      if (q) void ask(q);
    };
    window.addEventListener("orbyte:ask", onAsk);
    return () => window.removeEventListener("orbyte:ask", onAsk);
  });

  useEffect(() => {
    list.current?.lastElementChild?.scrollIntoView({ block: "end" });
  }, [msgs, busy]);

  async function ask(q: string) {
    const message = q.trim();
    if (!message || busy) return;
    const history = msgs.slice(-10).map((m) => ({ role: m.role, text: m.text.slice(0, 2000) }));
    setMsgs((m) => [...m, { role: "user", text: message }]);
    setText("");
    setBusy(true);
    try {
      const r = await api<Reply>("/assistant", { method: "POST", body: { message, history }, locale });
      setMsgs((m) => [...m, { role: "assistant", ...r }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: "assistant", text: e instanceof ApiError ? e.message : t("errorGeneric"), products: [], chips: [], links: [] }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="ask-launch" aria-expanded={open} aria-controls="assistant" onClick={() => setOpen((o) => !o)}>
        <ChatIcon />
        <span>{t("assistantOpen")}</span>
      </button>
      <dialog id="assistant" ref={dialog} className="ask-panel" aria-labelledby="ask-title" onClose={() => setOpen(false)}>
        <div className="ask-head">
          <h2 id="ask-title">{t("assistantTitle")}</h2>
          <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label={t("close")}>
            <CloseIcon />
          </button>
        </div>
        <p className="ask-note">{t("assistantNote")}</p>
        <ol ref={list} className="ask-log" aria-live="polite">
          {msgs.map((m, i) =>
            m.role === "user" ? (
              <li key={i} className="ask-msg ask-user">
                {m.text}
              </li>
            ) : (
              <li key={i} className="ask-msg ask-bot">
                <p>{m.text}</p>
                {m.products.length ? (
                  <ul className="ask-products">
                    {m.products.slice(0, 4).map((p) => (
                      <li key={p.id}>
                        <Link href={href(locale, `/product/${p.slug}`)} onClick={() => setOpen(false)}>
                          <span>{p.name}</span>
                          <span className="fig">{money(p.priceMinor, locale)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {m.links.length || m.chips.length ? (
                  <div className="ask-chips">
                    {m.links.map((l) => (
                      <Link key={l.href} className="chip" href={l.href.startsWith(`/${locale}`) ? l.href : href(locale, l.href)} onClick={() => setOpen(false)}>
                        {l.label}
                      </Link>
                    ))}
                    {i === msgs.length - 1
                      ? m.chips.map((c) => (
                          <button key={c} type="button" className="chip" onClick={() => void ask(c)}>
                            {c}
                          </button>
                        ))
                      : null}
                  </div>
                ) : null}
              </li>
            ),
          )}
          {busy ? <li className="ask-msg ask-bot ask-busy">{t("thinking")}</li> : null}
        </ol>
        <form
          className="ask-form"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(text);
          }}
        >
          <label htmlFor="ask-input" className="sr-only">
            {t("askPlaceholder")}
          </label>
          <input id="ask-input" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder={t("askPlaceholder")} autoComplete="off" />
          <button type="submit" className="btn btn-primary" disabled={busy || !text.trim()}>
            {t("send")}
          </button>
        </form>
      </dialog>
    </>
  );
}
