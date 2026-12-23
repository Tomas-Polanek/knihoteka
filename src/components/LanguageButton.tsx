"use client";

import React from "react";
import { Languages } from "lucide-react";
import { t } from "@/lib/i18n.mjs";
import { changeLang } from "@/lib/lang";

/** Přepnutí jazyka před přihlášením. Popisek je v jazyce, na který přepne. */
export function LanguageButton({ className, short = false }: { className: string; short?: boolean }) {
  const next = t("en", "cs") as "en" | "cs";
  const label = t("English", "Čeština");
  return (
    <button
      type="button"
      lang={next}
      className={className}
      aria-label={label}
      onClick={() => changeLang(next)}
    >
      <Languages size={short ? 16 : 15} />
      <span>{short ? next.toUpperCase() : label}</span>
    </button>
  );
}
