/*
 * Types shared by the dictionary files in ./dictionaries (one file per section, all five
 * locales inside). The app never imports those files at runtime: scripts/build-i18n.mjs turns
 * them into ./generated/<locale>.json (English merged under each locale), so a visitor only
 * downloads their own language. It runs before `next dev` and `next build`; run
 * `npm run i18n` after editing a dictionary while the dev server is already up.
 */
import type { Locale } from "./config";

export type Dictionary = Record<string, unknown>;

/**
 * A namespace holds one object per locale. A locale may be missing or partial —
 * `t()` falls back to English, so an untranslated string shows in English
 * rather than breaking the page.
 */
export type Namespace = Partial<Record<Locale, Dictionary>>;
