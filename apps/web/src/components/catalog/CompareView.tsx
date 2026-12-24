"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/client-api";
import { href } from "@/lib/format";
import { useStore } from "@/lib/store-context";
import type { CompareRow, ProductCard } from "@/lib/types";
import { CartIcon, CloseIcon } from "../Icons";
import { Price } from "../product/Price";
import { ProductVisual } from "../product/ProductVisual";

interface Comparison {
  products: ProductCard[];
  mixedKinds: boolean;
  groups: { group: string; label: string; rows: CompareRow[] }[];
  note: string;
}

/**
 * Up to four products side by side: drawn at the same scale, then every specification we hold,
 * with the better figure marked where "better" has a meaning (more battery, less weight...).
 */
export function CompareView() {
  const { t, locale, compare, toggleCompare, clearCompare, addToCart, notify } = useStore();
  const params = useSearchParams();
  const router = useRouter();
  const urlIds = (params.get("ids") ?? "").split(",").filter(Boolean).slice(0, 4);
  const ids = urlIds.length ? urlIds : compare;
  const key = ids.join(",");
  const [data, setData] = useState<Comparison | null>(null);
  const [onlyDiff, setOnlyDiff] = useState(false);

  useEffect(() => {
    if (!key) return setData(null);
    let live = true;
    api<Comparison>(`/compare?ids=${encodeURIComponent(key)}`, { locale })
      .then((d) => live && setData(d))
      .catch(() => live && setData(null));
    return () => {
      live = false;
    };
  }, [key, locale]);

  const remove = (id: string) => {
    if (compare.includes(id)) toggleCompare(id);
    const rest = ids.filter((x) => x !== id);
    router.replace(rest.length ? `?ids=${rest.join(",")}` : "?", { scroll: false });
  };

  if (!key)
    return (
      <div className="compare-empty">
        <p className="empty">{t("compareEmpty")}</p>
        <Link className="btn btn-primary" href={href(locale, "/")}>
          {t("continueShopping")}
        </Link>
      </div>
    );
  if (!data) return <p className="hint" role="status">{t("loading")}</p>;

  const products = data.products;
  const tallest = Math.max(...products.map((p) => p.dims?.h ?? 0));
  const cols = `minmax(9rem, 1.1fr) repeat(${products.length}, minmax(10rem, 1fr))`;
  const minWidth = `${9 + products.length * 10.75}rem`;
  return (
    <div className="compare">
      <div className="compare-tools">
        <label className="check">
          <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />
          <span>{t("compareOnlyDiff")}</span>
        </label>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={async () => {
            await navigator.clipboard.writeText(`${window.location.origin}${href(locale, "/compare")}?ids=${products.map((p) => p.id).join(",")}`);
            notify(t("linkCopied"));
          }}
        >
          {t("compareShare")}
        </button>
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            clearCompare();
            router.replace("?", { scroll: false });
          }}
        >
          {t("compareClear")}
        </button>
      </div>
      {data.mixedKinds ? <p className="notice">{t("compareMixed")}</p> : null}
      <div className="compare-scroll">
        <div className="compare-grid" style={{ gridTemplateColumns: cols, minInlineSize: minWidth }}>
          <div className="compare-corner">{tallest ? <span className="hint">{t("compareSizes")}</span> : null}</div>
          {products.map((p) => (
            <div key={p.id} className="compare-head" style={{ "--cat": p.category.theme.accent } as React.CSSProperties}>
              <button type="button" className="icon-btn compare-x" onClick={() => remove(p.id)} aria-label={t("removeItem", { name: p.name })}>
                <CloseIcon size={18} />
              </button>
              <div className="compare-plate">
                <div style={{ blockSize: tallest && p.dims ? `${Math.max(18, (p.dims.h / tallest) * 100)}%` : "100%" }}>
                  <ProductVisual name={p.name} kind={p.category.kind} model={p.model} color={p.colors[0]?.hex} accent={p.category.theme.accent} dims={p.dims} image={p.image} sizes="200px" />
                </div>
              </div>
              <span className="card-brand">{p.brand}</span>
              <Link className="compare-name" href={href(locale, `/product/${p.slug}`)}>
                {p.name}
              </Link>
              <Price minor={p.priceMinor} compareAt={p.compareAtMinor} from={p.priceVaries} locale={locale} size="sm" />
              {p.defaultVariantId && !p.priceVaries && p.stock !== "out" ? (
                <button type="button" className="btn btn-primary compare-add" onClick={() => void addToCart(p.defaultVariantId!)}>
                  <CartIcon size={18} />
                  {t("addToCart")}
                </button>
              ) : (
                <Link className="btn btn-ghost compare-add" href={href(locale, `/product/${p.slug}`)}>
                  {t("chooseOptions")}
                </Link>
              )}
            </div>
          ))}
        </div>
        {data.groups.map((g) => {
          const rows = onlyDiff ? g.rows.filter((r) => r.differs) : g.rows;
          if (!rows.length) return null;
          return (
            <table key={g.group} className="compare-table" style={{ "--cols": products.length, minInlineSize: minWidth } as React.CSSProperties}>
              <caption>{g.label}</caption>
              <colgroup>
                <col className="compare-col-label" />
                {products.map((p) => (
                  <col key={p.id} />
                ))}
              </colgroup>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} data-same={!r.differs || undefined}>
                    <th scope="row">
                      {r.help ? (
                        <details className="spec-help">
                          <summary>{r.label}</summary>
                          <p>{r.help}</p>
                        </details>
                      ) : (
                        r.label
                      )}
                    </th>
                    {r.cells.map((c, k) => (
                      <td key={k} className={r.best.includes(k) ? "best" : r.missing[k] ? "missing" : undefined}>
                        <span className="spec-value">{c}</span>
                        {r.best.includes(k) ? <span className="sr-only"> ({t("compareBetter")})</span> : null}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          );
        })}
      </div>
      <p className="hint compare-note">{data.note}</p>
    </div>
  );
}
