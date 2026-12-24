"use client";

import { useState } from "react";
import { useStore } from "@/lib/store-context";
import { CartIcon, CompareIcon, HeartIcon } from "../Icons";

/** Save, compare and (for products with one version) add to cart, on a listing tile. */
export function CardActions({ productId, name, variantId }: { productId: string; name: string; variantId: string | null }) {
  const { t, saved, toggleSaved, compare, toggleCompare, addToCart } = useStore();
  const [busy, setBusy] = useState(false);
  const isSaved = saved.has(productId);
  const inCompare = compare.includes(productId);
  return (
    <div className="card-actions">
      <button type="button" className="mini-btn" aria-pressed={isSaved} aria-label={`${isSaved ? t("saved") : t("saveItem")}: ${name}`} onClick={() => void toggleSaved(productId)}>
        <HeartIcon size={18} filled={isSaved} />
      </button>
      <button type="button" className="mini-btn" aria-pressed={inCompare} aria-label={`${inCompare ? t("inCompare") : t("addToCompare")}: ${name}`} onClick={() => toggleCompare(productId)}>
        <CompareIcon size={18} />
      </button>
      {variantId ? (
        <button
          type="button"
          className="mini-btn mini-btn-cart"
          disabled={busy}
          aria-label={`${t("addToCart")}: ${name}`}
          onClick={async () => {
            setBusy(true);
            await addToCart(variantId);
            setBusy(false);
          }}
        >
          <CartIcon size={18} />
        </button>
      ) : null}
    </div>
  );
}
