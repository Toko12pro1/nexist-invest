import type { SupabaseClient } from "@supabase/supabase-js";
import { COUNTRIES, DEFAULT_COUNTRY, type Country } from "@/lib/phone";

/*
 * Countries the platform serves (public.countries, migration 0010), merged with
 * the display info in COUNTRIES (src/lib/phone.ts).
 *
 * Plain functions only (no React), so both src/lib/countries.ts (client hook)
 * and src/lib/countries.server.ts (server components) can import this file.
 */

export type CountryCurrency = "XAF" | "XOF";

/** A country a user can pick. Assignable to `Country`, so it drops into the phone pickers. */
export type CountryOption = Country & { currency: CountryCurrency };

/** A row of public.countries. */
export type CountryRow = {
  iso2: string;
  name: string;
  dial_code: string;
  currency: string;
  enabled: boolean;
  sort_order: number;
};

export const COUNTRY_COLUMNS = "iso2, name, dial_code, currency, enabled, sort_order";

export const DEFAULT_COUNTRY_OPTION: CountryOption = { ...DEFAULT_COUNTRY, currency: "XAF" };

/** Used whenever the countries table cannot be read (or returns nothing): Cameroon only. */
export const FALLBACK_COUNTRIES: CountryOption[] = [DEFAULT_COUNTRY_OPTION];

export function toCountryOption(row: CountryRow): CountryOption {
  const display = COUNTRIES.find((c: Country) => c.iso === row.iso2);
  return {
    iso: row.iso2,
    // COUNTRIES carries the spelling the UI already uses (and translates by iso).
    name: display?.name ?? row.name,
    dial: row.dial_code || display?.dial || "",
    currency: row.currency === "XOF" ? "XOF" : "XAF",
  };
}

/** Enabled rows in admin order, as picker options. An empty result falls back to Cameroon. */
export function mergeCountries(rows: CountryRow[] | null | undefined): CountryOption[] {
  const list = (rows ?? [])
    .filter((r: CountryRow) => r.enabled && /^[A-Z]{2}$/.test(r.iso2) && /^\d{1,4}$/.test(r.dial_code))
    .sort((a: CountryRow, b: CountryRow) => a.sort_order - b.sort_order || a.iso2.localeCompare(b.iso2))
    .map(toCountryOption);
  return list.length > 0 ? list : FALLBACK_COUNTRIES;
}

export type EnabledCountriesResult = { countries: CountryOption[]; failed: boolean };

/**
 * Reads the enabled countries with any Supabase client (browser, server or
 * service role). Filters on `enabled` explicitly: an admin's session can read
 * every row. Never throws; on error it returns the Cameroon fallback.
 */
export async function loadEnabledCountries(supabase: SupabaseClient): Promise<EnabledCountriesResult> {
  try {
    const { data, error } = await supabase
      .from("countries")
      .select(COUNTRY_COLUMNS)
      .eq("enabled", true)
      .order("sort_order");
    if (error) return { countries: FALLBACK_COUNTRIES, failed: true };
    return { countries: mergeCountries(data as CountryRow[] | null), failed: false };
  } catch {
    return { countries: FALLBACK_COUNTRIES, failed: true };
  }
}

/**
 * The country of an E.164 number among `countries`: the longest dial code it
 * starts with, the same rule as handle_new_user() in 0010. Null when none fits.
 */
export function countryForPhone<T extends Country>(e164: string | null | undefined, countries: T[]): T | null {
  const digits = (e164 ?? "").replace(/\D/g, "");
  if (digits === "") return null;
  let best: T | null = null;
  for (const c of countries) {
    if (c.dial && digits.startsWith(c.dial) && (!best || c.dial.length > best.dial.length)) best = c;
  }
  return best;
}
