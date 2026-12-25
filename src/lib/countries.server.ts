import { createClient } from "@/lib/supabase/server";
import { FALLBACK_COUNTRIES, loadEnabledCountries, type CountryOption } from "@/lib/countries-shared";

export type { CountryOption } from "@/lib/countries-shared";

/**
 * Server components and route handlers: the enabled countries (public.countries,
 * 0010) merged with the COUNTRIES display info, in admin order. Falls back to
 * [Cameroon] if the table cannot be read. Reads cookies, so the calling route
 * renders dynamically.
 */
export async function getEnabledCountries(): Promise<CountryOption[]> {
  try {
    const supabase = await createClient();
    return (await loadEnabledCountries(supabase)).countries;
  } catch {
    return FALLBACK_COUNTRIES;
  }
}
