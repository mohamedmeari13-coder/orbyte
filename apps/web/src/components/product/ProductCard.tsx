import Link from "next/link";
import { formatSpec, pickText, specDef, type Locale } from "@orbyte/shared";
import { href } from "@/lib/format";
import { t } from "@/lib/messages";
import type { ProductCard as Card } from "@/lib/types";
import { CardActions } from "./CardActions";
import { Price } from "./Price";
import { ProductVisual } from "./ProductVisual";
import { Stars } from "./Stars";

/** A listing tile: the device on its plate, two measured figures, the price and today's stock. */
export function ProductCard({ p, locale, priority, readouts = 2 }: { p: Card; locale: Locale; priority?: boolean; readouts?: number }) {
  const link = href(locale, `/product/${p.slug}`);
  const color = p.colors[0]?.hex ?? null;
  const figures = p.highlights.slice(0, readouts).map((h) => ({ key: h.key, label: pickText(specDef(h.key)?.label, locale), text: formatSpec(h.key, h.value as never, locale) }));
  const simple = !p.priceVaries && p.colors.length <= 1 && p.stock !== "out" && p.defaultVariantId;
  return (
    <article className="card" style={{ "--cat": p.category.theme.accent } as React.CSSProperties}>
      <Link href={link} className="card-plate" tabIndex={-1} aria-hidden="true">
        <ProductVisual className="card-visual" name={p.name} kind={p.category.kind} model={p.model} color={color} accent={p.category.theme.accent} dims={p.dims} image={p.image} priority={priority} />
      </Link>
      <div className="card-tags">
        {p.flash ? <span className="tag tag-flash">{p.flash.left !== null ? t(locale, "flashLeft", { n: p.flash.left }) : t(locale, "flashDeal")}</span> : null}
        {p.condition !== "NEW" ? <span className="tag">{p.conditionLabel}</span> : p.isNew ? <span className="tag">{t(locale, "newBadge")}</span> : null}
        {p.isDemo ? <span className="tag tag-demo">{t(locale, "demoBadge")}</span> : null}
      </div>
      <CardActions productId={p.id} name={p.name} variantId={simple ? p.defaultVariantId : null} />
      <div className="card-body">
        <p className="card-brand">{p.brand}</p>
        <h3 className="card-name">
          <Link href={link}>{p.name}</Link>
        </h3>
        {figures.length ? (
          <dl className="card-figures">
            {figures.map((f) => (
              <div key={f.key}>
                <dt>{f.label}</dt>
                <dd>{f.text}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {p.colors.length > 1 ? (
          <ul className="card-colors" aria-label={p.colors.map((c) => c.name).join(", ")}>
            {p.colors.slice(0, 5).map((c) => (
              <li key={c.hex} style={{ background: c.hex }} title={c.name} />
            ))}
          </ul>
        ) : null}
        <div className="card-foot">
          <Price minor={p.priceMinor} compareAt={p.compareAtMinor} from={p.priceVaries} locale={locale} />
          <span className={`stock stock-${p.stock}`}>{p.stock === "in_stock" ? t(locale, "inStock") : p.stock === "low" ? t(locale, "lowStock") : t(locale, "outOfStock")}</span>
        </div>
        {p.rating ? <Stars rating={p.rating.average} count={p.rating.count} locale={locale} /> : null}
      </div>
    </article>
  );
}
