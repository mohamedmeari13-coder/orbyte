"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { href } from "@/lib/format";
import { itemCount } from "@/lib/messages";
import { useStore } from "@/lib/store-context";
import { CartIcon, CloseIcon, CompareIcon, HeartIcon, MenuIcon, PinIcon, UserIcon } from "../Icons";
import { Logo } from "./Logo";
import { SearchBox } from "./SearchBox";
import { LocaleSwitch, ModeSwitch } from "./Switches";

export function Header() {
  const { boot, t, locale, cart, setCartOpen, compare, saved } = useStore();
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const panel = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  // Close the catalogue when the page changes or Escape is pressed.
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    panel.current?.querySelector<HTMLElement>("a")?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const count = cart?.count ?? 0;
  const extra = boot.nav.main.filter((n) => !n.children?.length);
  return (
    <header className="site-header">
      <div className="wrap head-row">
        <button ref={toggle} type="button" className="icon-btn head-menu" aria-expanded={open} aria-controls="catalogue" onClick={() => setOpen((o) => !o)}>
          {open ? <CloseIcon /> : <MenuIcon />}
          <span className="head-menu-label">{t("allCategories")}</span>
        </button>
        <Link href={href(locale, "/")} className="brand" aria-label={boot.store.name}>
          <Logo name={boot.store.name} />
        </Link>
        <SearchBox />
        <nav className="head-tools" aria-label={t("account")}>
          <Link href={href(locale, "/stores")} className="tool tool-wide">
            <PinIcon />
            <span>{t("stores")}</span>
          </Link>
          <Link href={href(locale, "/compare")} className="tool" aria-label={`${t("compare")}${compare.length ? ` (${compare.length})` : ""}`}>
            <CompareIcon />
            {compare.length ? <span className="count">{compare.length}</span> : null}
          </Link>
          <Link href={href(locale, "/saved")} className="tool" aria-label={`${t("savedTitle")}${saved.size ? ` (${saved.size})` : ""}`}>
            <HeartIcon />
            {saved.size ? <span className="count">{saved.size}</span> : null}
          </Link>
          <Link href={href(locale, "/account")} className="tool" aria-label={t("account")}>
            <UserIcon />
          </Link>
          <button type="button" className="tool" onClick={() => setCartOpen(true)} aria-label={t("cartCount", { n: itemCount(locale, count) })}>
            <CartIcon />
            {count ? <span className="count">{count}</span> : null}
          </button>
        </nav>
      </div>
      <div id="catalogue" ref={panel} className="catalogue" hidden={!open}>
        <div className="wrap catalogue-grid">
          <ul className="catalogue-cats">
            {boot.categories
              .filter((c) => c.productCount > 0)
              .map((c) => (
                <li key={c.slug} style={{ "--cat": c.theme.accent } as React.CSSProperties}>
                  <Link href={href(locale, `/c/${c.slug}`)} className="catalogue-cat">
                    <span className="swatch" aria-hidden="true" />
                    <span>{c.name}</span>
                  </Link>
                  {c.children.length ? (
                    <ul>
                      {c.children
                        .filter((x) => x.productCount > 0)
                        .map((x) => (
                          <li key={x.slug}>
                            <Link href={href(locale, `/c/${x.slug}`)}>{x.name}</Link>
                          </li>
                        ))}
                    </ul>
                  ) : null}
                </li>
              ))}
          </ul>
          <div className="catalogue-side">
            <ul className="catalogue-links">
              {extra.map((n) => (
                <li key={n.href}>
                  <Link href={href(locale, n.href)}>{n.label}</Link>
                </li>
              ))}
            </ul>
            <div className="catalogue-switches">
              <LocaleSwitch />
              <ModeSwitch />
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
