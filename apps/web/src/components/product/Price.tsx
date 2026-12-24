import type { Locale } from "@orbyte/shared";
import { money } from "@/lib/format";
import { t } from "@/lib/messages";

/** A price as a readout: the amount, and the earlier price when it was reduced. */
export function Price({ minor, compareAt, from, locale, size = "md" }: { minor: number; compareAt?: number | null; from?: boolean; locale: Locale; size?: "sm" | "md" | "lg" }) {
  const amount = money(minor, locale);
  return (
    <span className={`price price-${size}`}>
      <span className="price-now">{from ? t(locale, "from", { price: amount }) : amount}</span>
      {compareAt && compareAt > minor ? (
        <>
          <s className="price-was" aria-label={t(locale, "was", { price: money(compareAt, locale) })}>
            {money(compareAt, locale)}
          </s>
          <span className="price-save">{t(locale, "save", { amount: money(compareAt - minor, locale) })}</span>
        </>
      ) : null}
    </span>
  );
}
