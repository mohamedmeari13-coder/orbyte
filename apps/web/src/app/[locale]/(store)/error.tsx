"use client";

import Link from "next/link";
import { useEffect } from "react";
import { href } from "@/lib/format";
import { useStore } from "@/lib/store-context";

/** A page that failed to render: say so plainly and offer to try again. The details stay in the server log. */
export default function StoreError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t, locale } = useStore();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="wrap page narrow">
      <header className="page-head">
        <h1 className="page-title">{t("errorTitle")}</h1>
        <p className="page-sub">{t("errorGeneric")}</p>
      </header>
      <div className="lost-actions">
        <button type="button" className="btn btn-primary" onClick={reset}>
          {t("tryAgain")}
        </button>
        <Link className="btn btn-ghost" href={href(locale, "/")}>
          {t("home")}
        </Link>
      </div>
      {error.digest ? <p className="hint">{error.digest}</p> : null}
    </div>
  );
}
