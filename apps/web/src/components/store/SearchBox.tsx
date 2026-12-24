"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/lib/client-api";
import { href, money } from "@/lib/format";
import { useStore } from "@/lib/store-context";
import { SearchIcon } from "../Icons";

interface Suggest {
  products: { slug: string; name: string; brand: string; priceMinor: number; kind: string }[];
  categories: { slug: string; name: string }[];
  brands: { slug: string; name: string }[];
}

/** The search field, with suggestions after two letters. Enter opens the full results. */
export function SearchBox() {
  const { t, locale } = useStore();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [data, setData] = useState<Suggest | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const box = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setData(null);
      return;
    }
    const ctl = setTimeout(() => {
      api<Suggest>(`/search/suggest?q=${encodeURIComponent(term)}`, { locale })
        .then((d) => {
          setData(d);
          setActive(-1);
        })
        .catch(() => setData(null));
    }, 160);
    return () => clearTimeout(ctl);
  }, [q, locale]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const items: { key: string; label: string; meta?: string; to: string }[] = data
    ? [
        ...data.products.slice(0, 5).map((p) => ({ key: `p-${p.slug}`, label: p.name, meta: money(p.priceMinor, locale), to: `/product/${p.slug}` })),
        ...data.categories.map((c) => ({ key: `c-${c.slug}`, label: c.name, meta: t("categories"), to: `/c/${c.slug}` })),
        ...data.brands.map((b) => ({ key: `b-${b.slug}`, label: b.name, meta: t("brand"), to: `/search?brand=${b.slug}` })),
      ]
    : [];
  const show = open && items.length > 0;

  return (
    <form
      ref={box}
      role="search"
      className="search"
      action={href(locale, "/search")}
      onSubmit={(e) => {
        e.preventDefault();
        setOpen(false);
        if (active >= 0 && items[active]) router.push(href(locale, items[active].to));
        else if (q.trim()) router.push(`${href(locale, "/search")}?q=${encodeURIComponent(q.trim())}`);
      }}
    >
      <label className="sr-only" htmlFor={`${listId}-q`}>
        {t("searchLabel")}
      </label>
      <SearchIcon className="search-icon" />
      <input
        id={`${listId}-q`}
        name="q"
        type="search"
        autoComplete="off"
        enterKeyHint="search"
        placeholder={t("searchPlaceholder")}
        value={q}
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => (a + 1) % items.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      {show ? (
        <ul id={listId} role="listbox" className="suggest">
          {items.map((it, i) => (
            <li key={it.key} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <Link href={href(locale, it.to)} onClick={() => setOpen(false)}>
                <span>{it.label}</span>
                {it.meta ? <span className="suggest-meta">{it.meta}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </form>
  );
}
