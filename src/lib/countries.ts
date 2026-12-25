import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  FALLBACK_COUNTRIES,
  loadEnabledCountries,
  type CountryOption,
  type EnabledCountriesResult,
} from "@/lib/countries-shared";

/*
 * Client side: the countries a visitor can sign up from. For server components
 * use getEnabledCountries() from "@/lib/countries.server" instead. This file
 * imports React hooks, so only client components may import it.
 */

export {
  COUNTRY_COLUMNS,
  DEFAULT_COUNTRY_OPTION,
  FALLBACK_COUNTRIES,
  countryForPhone,
  mergeCountries,
  toCountryOption,
} from "@/lib/countries-shared";
export type { CountryCurrency, CountryOption, CountryRow, EnabledCountriesResult } from "@/lib/countries-shared";

export type EnabledCountriesState = {
  /** Enabled countries in admin order. [Cameroon] while loading and if the read fails. */
  countries: CountryOption[];
  loading: boolean;
  /** True when the table could not be read and `countries` is the fallback. */
  failed: boolean;
};

const CACHE_MS = 5 * 60 * 1000;
let cached: { result: EnabledCountriesResult; at: number } | null = null;
let pending: Promise<EnabledCountriesResult> | null = null;

/** One request shared by every mounted picker; a successful read is reused for 5 minutes. */
function fetchCountries(): Promise<EnabledCountriesResult> {
  if (cached && Date.now() - cached.at < CACHE_MS) return Promise.resolve(cached.result);
  if (!pending) {
    pending = loadEnabledCountries(createClient()).then((result: EnabledCountriesResult) => {
      pending = null;
      if (!result.failed) cached = { result, at: Date.now() };
      return result;
    });
  }
  return pending;
}

/**
 * Enabled countries from public.countries, merged with the COUNTRIES display info.
 * Starts as [Cameroon] (the default, always enabled at launch) so the first
 * render matches the server HTML, then updates once the read finishes.
 */
export function useEnabledCountries(): EnabledCountriesState {
  const [state, setState] = useState<EnabledCountriesState>({
    countries: FALLBACK_COUNTRIES,
    loading: true,
    failed: false,
  });

  useEffect(() => {
    let active = true;
    void fetchCountries().then((result: EnabledCountriesResult) => {
      if (active) setState({ countries: result.countries, loading: false, failed: result.failed });
    });
    return () => {
      active = false;
    };
  }, []);

  return state;
}
