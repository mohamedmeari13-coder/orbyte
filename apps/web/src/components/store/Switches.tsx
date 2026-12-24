"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LOCALE_NAMES, LOCALES } from "@orbyte/shared";
import { useStore } from "@/lib/store-context";
import { MoonIcon, SunIcon } from "../Icons";

/** Links to the same page in the other languages. */
export function LocaleSwitch() {
  const { locale, t } = useStore();
  const path = usePathname();
  const rest = path.replace(/^\/(ar|he|en)(?=\/|$)/, "");
  return (
    <nav className="switch" aria-label={t("language")}>
      {LOCALES.map((l) => (
        <a key={l} href={`/${l}${rest}`} lang={l} hrefLang={l} aria-current={l === locale ? "true" : undefined}>
          {LOCALE_NAMES[l]}
        </a>
      ))}
    </nav>
  );
}

type Mode = "light" | "dark" | "system";

/** Light, dark, or as the device is set. Kept in a cookie so the server draws the page right away. */
export function ModeSwitch() {
  const { t } = useStore();
  const [mode, setMode] = useState<Mode>("system");
  useEffect(() => {
    const m = document.documentElement.dataset.mode;
    if (m === "light" || m === "dark" || m === "system") setMode(m);
  }, []);
  const choose = (m: Mode) => {
    setMode(m);
    document.documentElement.dataset.mode = m;
    document.cookie = `ob_mode=${m}; path=/; max-age=31536000; samesite=lax`;
  };
  const options: [Mode, string, React.ReactNode][] = [
    ["light", t("modeLight"), <SunIcon key="s" size={16} />],
    ["dark", t("modeDark"), <MoonIcon key="m" size={16} />],
    ["system", t("modeSystem"), null],
  ];
  return (
    <div className="switch" role="group" aria-label={t("appearance")}>
      {options.map(([m, label, icon]) => (
        <button key={m} type="button" aria-pressed={mode === m} onClick={() => choose(m)}>
          {icon}
          {label}
        </button>
      ))}
    </div>
  );
}
