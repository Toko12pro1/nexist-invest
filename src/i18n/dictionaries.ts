import { LOCALES, type Locale } from "./config";
import { app } from "./dictionaries/app";
import { auth } from "./dictionaries/auth";
import { casino } from "./dictionaries/casino";
import { common } from "./dictionaries/common";
import { invest } from "./dictionaries/invest";
import { landing } from "./dictionaries/landing";
import { legal } from "./dictionaries/legal";
import { limits } from "./dictionaries/limits";
import { markets } from "./dictionaries/markets";
import { payments } from "./dictionaries/payments";
import { referral } from "./dictionaries/referral";
import { simulator } from "./dictionaries/simulator";

export type Dictionary = Record<string, unknown>;

/**
 * A namespace holds one object per locale. A locale may be missing or partial —
 * `t()` falls back to English, so an untranslated string shows in English
 * rather than breaking the page.
 */
export type Namespace = Partial<Record<Locale, Dictionary>>;

const NAMESPACES: Record<string, Namespace> = { common, landing, auth, app, casino, limits, payments, simulator, legal, markets, invest, referral };

function buildDictionary(locale: Locale): Dictionary {
  const dict: Dictionary = {};
  for (const [name, namespace] of Object.entries(NAMESPACES)) {
    dict[name] = namespace[locale] ?? namespace.en ?? {};
  }
  return dict;
}

export const DICTIONARIES: Record<Locale, Dictionary> = LOCALES.reduce(
  (acc: Record<string, Dictionary>, locale: Locale) => {
    acc[locale] = buildDictionary(locale);
    return acc;
  },
  {}
) as Record<Locale, Dictionary>;
