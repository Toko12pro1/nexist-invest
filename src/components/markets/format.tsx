"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/i18n/LanguageProvider";

/** False on the server and the first client render, true after mount (for time-zone dependent text). */
export function useMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}

const SEPARATORS: Record<string, { group: string; decimal: string }> = {
  fr: { group: " ", decimal: "," },
  en: { group: ",", decimal: "." },
  es: { group: ".", decimal: "," },
  de: { group: ".", decimal: "," },
  it: { group: ".", decimal: "," },
};

/**
 * Deterministic number formatting: en-US digits with the locale's separators swapped in,
 * so the server (French) and the browser render identical text and hydration never differs.
 */
export function formatNumber(value: number, decimals: number, locale: string): string {
  const base = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const sep = SEPARATORS[locale] ?? SEPARATORS.en;
  const localized = base.replace(/[,.]/g, (c: string) => (c === "," ? sep.group : sep.decimal));
  return value < 0 ? `−${localized}` : localized;
}

export function formatPercent(value: number, locale: string): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  const space = locale === "en" ? "" : " ";
  return `${sign}${formatNumber(Math.abs(value), 2, locale)}${space}%`;
}

export function useLocale(): string {
  return useLanguage().locale;
}

/** A signed percentage with a direction arrow; colour is never the only signal. */
export function Change({ value, label, size = "sm" }: { value: number | null; label?: string; size?: "sm" | "md" }) {
  const locale = useLocale();
  if (value === null) return <span className="text-sm text-metal-400">—</span>;

  const rounded = Math.abs(value) < 0.005 ? 0 : value;
  const tone =
    rounded > 0
      ? "bg-emerald-50 text-emerald-800 ring-emerald-600/20"
      : rounded < 0
        ? "bg-red-50 text-red-700 ring-red-600/20"
        : "bg-metal-50 text-metal-600 ring-metal-200";
  const pad = size === "md" ? "px-2.5 py-1 text-sm" : "px-2 py-0.5 text-xs";

  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md font-semibold tabular-nums ring-1 ring-inset ${tone} ${pad}`}>
      {rounded !== 0 && (
        <svg viewBox="0 0 10 10" className={`h-2 w-2 ${rounded < 0 ? "rotate-180" : ""}`} aria-hidden="true">
          <path d="M5 1.5 9 8.5H1z" fill="currentColor" />
        </svg>
      )}
      {formatPercent(rounded, locale)}
      {label && <span className="font-medium opacity-80">{label}</span>}
    </span>
  );
}

type DateMode = "date" | "datetime" | "dayMonth";

/**
 * A date in the reader's language. Rendered after mount only, because the time zone
 * of the server and the reader differ. `utc` pins calendar dates (exchange sessions).
 */
export function LocalDate({ iso, mode = "date", utc = false }: { iso: string | null; mode?: DateMode; utc?: boolean }) {
  const mounted = useMounted();
  const locale = useLocale();
  if (!iso) return null;
  if (!mounted) return <span className="inline-block min-w-16" aria-hidden="true" />;

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const options: Intl.DateTimeFormatOptions =
    mode === "dayMonth" ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" };
  if (mode === "datetime") {
    options.hour = "2-digit";
    options.minute = "2-digit";
  }
  if (utc) options.timeZone = "UTC";

  return <time dateTime={iso}>{date.toLocaleString(locale, options)}</time>;
}

export function ExternalIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} className={className} aria-hidden="true">
      <path d="M8 4H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-3M11 4h5v5M16 4l-7 7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
