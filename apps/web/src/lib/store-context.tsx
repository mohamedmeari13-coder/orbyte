"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Locale } from "@orbyte/shared";
import { api, ApiError } from "./client-api";
import { translator, type T } from "./messages";
import type { Bootstrap, Cart } from "./types";

/*
 * Shopping state shared by every page: the cart (from the API, by cookie), products picked for
 * comparison (kept in this browser), saved products, and short confirmations.
 */

interface Store {
  locale: Locale;
  t: T;
  boot: Bootstrap;
  cart: Cart | null;
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  addToCart: (variantId: string, quantity?: number) => Promise<boolean>;
  setQuantity: (lineId: string, quantity: number) => Promise<void>;
  removeLine: (lineId: string) => Promise<void>;
  refreshCart: () => Promise<void>;
  setCart: (cart: Cart) => void;
  compare: string[];
  toggleCompare: (productId: string) => void;
  clearCompare: () => void;
  saved: Set<string>;
  toggleSaved: (productId: string) => Promise<void>;
  toast: string | null;
  notify: (message: string) => void;
}

const Ctx = createContext<Store | null>(null);
const COMPARE_KEY = "ob_compare";

export function StoreProvider({ locale, boot, children }: { locale: Locale; boot: Bootstrap; children: ReactNode }) {
  const t = useMemo(() => translator(locale), [locale]);
  const [cart, setCart] = useState<Cart | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [compare, setCompare] = useState<string[]>([]);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 4200);
  }, []);

  const refreshCart = useCallback(async () => {
    try {
      setCart(await api<Cart>("/cart", { locale }));
    } catch {
      /* the cart stays as it was */
    }
  }, [locale]);

  useEffect(() => {
    void refreshCart();
    try {
      const raw = JSON.parse(localStorage.getItem(COMPARE_KEY) ?? "[]") as unknown;
      if (Array.isArray(raw)) setCompare(raw.filter((x): x is string => typeof x === "string").slice(0, 4));
    } catch {
      /* ignore a damaged entry */
    }
    api<{ products: { id: string }[] }>("/wishlist", { locale })
      .then((r) => setSaved(new Set(r.products.map((p) => p.id))))
      .catch(() => undefined);
  }, [locale, refreshCart]);

  const addToCart = useCallback(
    async (variantId: string, quantity = 1) => {
      try {
        setCart(await api<Cart>("/cart/items", { method: "POST", body: { variantId, quantity }, locale }));
        setCartOpen(true);
        return true;
      } catch (e) {
        notify(e instanceof ApiError ? e.message : t("errorGeneric"));
        return false;
      }
    },
    [locale, notify, t],
  );

  const setQuantity = useCallback(
    async (lineId: string, quantity: number) => {
      try {
        setCart(await api<Cart>(`/cart/items/${lineId}`, { method: "PATCH", body: { quantity }, locale }));
      } catch (e) {
        notify(e instanceof ApiError ? e.message : t("errorGeneric"));
      }
    },
    [locale, notify, t],
  );

  const removeLine = useCallback(
    async (lineId: string) => {
      try {
        setCart(await api<Cart>(`/cart/items/${lineId}`, { method: "DELETE", locale }));
      } catch (e) {
        notify(e instanceof ApiError ? e.message : t("errorGeneric"));
      }
    },
    [locale, notify, t],
  );

  const toggleCompare = useCallback(
    (productId: string) => {
      setCompare((list) => {
        let next: string[];
        if (list.includes(productId)) next = list.filter((x) => x !== productId);
        else if (list.length >= 4) {
          notify(t("compareFull"));
          return list;
        } else next = [...list, productId];
        localStorage.setItem(COMPARE_KEY, JSON.stringify(next));
        return next;
      });
    },
    [notify, t],
  );

  const clearCompare = useCallback(() => {
    localStorage.removeItem(COMPARE_KEY);
    setCompare([]);
  }, []);

  const toggleSaved = useCallback(
    async (productId: string) => {
      const next = !saved.has(productId);
      setSaved((s) => {
        const copy = new Set(s);
        if (next) copy.add(productId);
        else copy.delete(productId);
        return copy;
      });
      try {
        await api("/wishlist", { method: "POST", body: { productId, saved: next }, locale });
      } catch {
        setSaved((s) => {
          const copy = new Set(s);
          if (next) copy.delete(productId);
          else copy.add(productId);
          return copy;
        });
        notify(t("errorGeneric"));
      }
    },
    [saved, locale, notify, t],
  );

  const value: Store = { locale, t, boot, cart, cartOpen, setCartOpen, addToCart, setQuantity, removeLine, refreshCart, setCart, compare, toggleCompare, clearCompare, saved, toggleSaved, toast, notify };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside StoreProvider");
  return s;
}
