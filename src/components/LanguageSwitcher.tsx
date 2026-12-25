"use client";

import { useEffect, useRef, useState } from "react";
import { LOCALES, LOCALE_NAMES, LOCALE_SHORT, type Locale } from "@/i18n/config";
import { useLanguage } from "@/i18n/LanguageProvider";

type Tone = "light" | "dark";

/** Compact language menu. `tone="dark"` suits dark surfaces such as the closing band. */
export default function LanguageSwitcher({ tone = "light", className = "" }: { tone?: Tone; className?: string }) {
  const { locale, setLocale, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const trigger =
    tone === "dark"
      ? "border-white/25 bg-white/10 text-white hover:bg-white/15"
      : "border-metal-200 bg-white text-metal-700 hover:border-metal-300 hover:text-metal-900";

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t("common.language.change")}
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/20 ${trigger}`}
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9 9 0 100-18 9 9 0 000 18zm0 0c2.5-2.4 3.75-5.4 3.75-9S14.5 5.4 12 3m0 18c-2.5-2.4-3.75-5.4-3.75-9S9.5 5.4 12 3M3.6 9h16.8M3.6 15h16.8" />
        </svg>
        {LOCALE_SHORT[locale]}
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label={t("common.language.label")}
          className="absolute right-0 z-50 mt-2 min-w-44 overflow-hidden rounded-xl border border-metal-200 bg-white py-1 shadow-[0_12px_32px_-12px_rgba(27,33,40,0.3)]"
        >
          {LOCALES.map((code: Locale) => (
            <li key={code}>
              <button
                type="button"
                role="option"
                aria-selected={code === locale}
                onClick={() => {
                  setLocale(code);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm transition-colors cursor-pointer hover:bg-metal-50 ${
                  code === locale ? "font-semibold text-emerald-800" : "text-metal-700"
                }`}
              >
                {LOCALE_NAMES[code]}
                {code === locale && (
                  <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                  </svg>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
