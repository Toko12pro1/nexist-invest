"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { setDateLocale } from "@/lib/utils";
import { DEFAULT_LOCALE, LOCALE_STORAGE_KEY, detectLocale, isLocale, type Locale } from "./config";
import type { Dictionary } from "./dictionaries";
import frDictionary from "./generated/fr.json";

// French is the default and what the server renders, so it ships with the page; the other
// languages load only when chosen (each file has English merged in as the fallback).
const FRENCH = frDictionary as Dictionary;
const LOADERS: Record<Locale, () => Promise<Dictionary>> = {
  fr: () => Promise.resolve(FRENCH),
  en: () => import("./generated/en.json").then((m) => m.default as Dictionary),
  es: () => import("./generated/es.json").then((m) => m.default as Dictionary),
  de: () => import("./generated/de.json").then((m) => m.default as Dictionary),
  it: () => import("./generated/it.json").then((m) => m.default as Dictionary),
};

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
  // The strings on screen and the language they are in (it lags `locale` while a file loads).
  const [strings, setStrings] = useState<{ locale: Locale; dict: Dictionary }>({ locale: "fr", dict: FRENCH });

  useEffect(() => {
    if (strings.locale === locale) return;
    let cancelled = false;
    LOADERS[locale]()
      .then((dict: Dictionary) => {
        if (!cancelled) setStrings({ locale, dict });
      })
      .catch(() => {
        // Offline or the file failed: keep the current language rather than break the page.
      });
    return () => {
      cancelled = true;
    };
  }, [locale, strings.locale]);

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
      const text = lookup(strings.dict, key) ?? key;
      const result = interpolate(text, values);
      return strings.locale === "fr" ? frenchSpacing(result) : result;
    },
    [strings]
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
