import type { Locale } from "@orbyte/shared";
import { t } from "@/lib/messages";

/** Rating as five marks; the accessible name says it in words. */
export function Stars({ rating, count, locale }: { rating: number | null; count?: number; locale: Locale }) {
  if (rating === null || !Number.isFinite(rating)) return null;
  const label = t(locale, "ratingOf", { rating: rating.toFixed(1), count: count ?? 0 });
  return (
    <span className="stars" role="img" aria-label={label} title={label}>
      <span className="stars-track" aria-hidden="true">
        <span className="stars-fill" style={{ inlineSize: `${(rating / 5) * 100}%` }} />
      </span>
      {count !== undefined ? <span className="stars-count" aria-hidden="true">{count}</span> : null}
    </span>
  );
}
