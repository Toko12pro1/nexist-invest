"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { setDateLocale } from "@/lib/utils";
import { DEFAULT_LOCALE, LOCALE_STORAGE_KEY, detectLocale, isLocale, type Locale } from "./config";
import { DICTIONARIES, type Dictionary } from "./dictionaries";

type TranslateValues = Record<string, string | number>;

type LanguageContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: string, values?: TranslateValues) => string;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

function lookup(dict: Dictionary | undefined, key: string): string | undefined {
  if (!dict) return undefined;
  let node: unknown = dict;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : undefined;
}

function interpolate(template: string, values?: TranslateValues): string {
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match
  );
}

// French typography: a no-break space before ; : ! ? % » and after «, so the
// mark never starts a new line. Applied here once instead of in every string.
function frenchSpacing(text: string): string {
  return text.replace(/ ([;:!?%»])/g, " $1").replace(/« /g, "« ");
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  // Server and first client render must agree, so always start at the default
  // and switch to the stored/detected locale once mounted.
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE);

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    } catch {
      stored = null;
    }
    const next = isLocale(stored) ? stored : detectLocale(navigator.languages ?? [navigator.language]);
    setLocaleState(next);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    setDateLocale(locale);
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    // Set this before the re-render, so dates repaint in the new language immediately.
    setDateLocale(next);
    setLocaleState(next);
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      // Private mode or blocked storage: the choice just won't persist.
    }
  }, []);

  const t = useCallback(
    (key: string, values?: TranslateValues) => {
      // Fall back to English, then to the key itself, so a missing translation
      // never breaks a page or shows an empty string.
      const text = lookup(DICTIONARIES[locale], key) ?? lookup(DICTIONARIES.en, key) ?? key;
      const result = interpolate(text, values);
      return locale === "fr" ? frenchSpacing(result) : result;
    },
    [locale]
  );

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage must be used inside <LanguageProvider>");
  }
  return ctx;
}

/** Convenience hook: `const t = useT(); t("common.signIn")` */
export function useT() {
  return useLanguage().t;
}
