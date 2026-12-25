import { createClient } from "@supabase/supabase-js";

/** Must match the machines_category_check constraint (migration 0007). */
export type Category = "solar" | "wind" | "hydro" | "biogas" | "mining" | "agriculture" | "real_estate";

export type PublicMachine = {
  id: string;
  name: string;
  /** Null when the database holds a category this build does not know yet; the card then shows no category art. */
  category: Category | null;
  description: string;
  price_cents: number;
  rate_bps: number;
  period_days: number;
  max_per_user: number;
  /** Number of payout cycles in the term; null if the column is not deployed yet. */
  term_cycles: number | null;
};

type MachineRow = {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  price_cents: number | string;
  rate_bps: number | string;
  period_days: number | string;
  max_per_user: number | string;
  term_cycles?: number | string | null;
};

export const CATEGORIES: Category[] = ["solar", "wind", "hydro", "biogas", "agriculture", "real_estate", "mining"];

/**
 * Category label, blurb and image alt text live in the dictionary under
 * `landing.categories.<category>` so they can be translated; components read
 * them with `t()`. Each category also has `/images/machine-<category>.jpg`
 * and an icon of the same name in `icons.tsx`.
 */

export function toCategory(value: string | null | undefined): Category | null {
  return CATEGORIES.find((c: Category) => c === value) ?? null;
}

/**
 * English-only cycle label, kept for non-localised callers. Translated UI should
 * use `landing.cycle.daily` / `landing.cycle.every` with `{days}` instead.
 */
export function cycleLabel(days: number): string {
  return days === 1 ? "every day" : `every ${days} days`;
}

/** Simple annualised estimate of a per-cycle rate, one decimal (e.g. "10.9"). */
export function annualEstimate(rateBps: number, periodDays: number): string {
  return (((rateBps / 100) * 365) / periodDays).toFixed(1);
}

/** What one cycle pays on a given amount, rounded down exactly like the payout RPC. */
export function payoutPerCycle(priceCents: number, rateBps: number): number {
  return Math.floor((priceCents * rateBps) / 10000);
}

const BASE_COLUMNS = "id, name, category, description, price_cents, rate_bps, period_days, max_per_user";

/** Support contact the admin sets in Settings (migration 0008). Empty when unset or unreachable. Never throws. */
export async function getSupportContact(): Promise<string> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return "";

  try {
    const supabase = createClient(url, key, { auth: { persistSession: false } });
    const { data, error } = await supabase
      .from("site_settings")
      .select("value")
      .eq("key", "support_contact")
      .maybeSingle();
    if (error || !data) return "";
    return String((data as { value: unknown }).value ?? "").trim();
  } catch {
    return "";
  }
}

/** Public, cookie-less read so the landing page can be statically cached. Never throws. */
export async function getActiveMachines(): Promise<PublicMachine[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return [];

  try {
    const supabase = createClient(url, key, { auth: { persistSession: false } });
    const query = (columns: string) =>
      supabase.from("machines").select(columns).eq("active", true).order("price_cents", { ascending: true });

    let { data, error } = await query(`${BASE_COLUMNS}, term_cycles`);
    // Until the fixed-term migration is deployed, term_cycles does not exist; still show the machines.
    if (error) ({ data, error } = await query(BASE_COLUMNS));
    if (error || !data) return [];

    const rows = data as unknown as MachineRow[];
    return rows.map((row: MachineRow) => {
      const term = row.term_cycles == null ? null : Number(row.term_cycles);
      return {
        id: String(row.id),
        name: row.name,
        category: toCategory(row.category),
        description: row.description ?? "",
        price_cents: Number(row.price_cents),
        rate_bps: Number(row.rate_bps),
        period_days: Number(row.period_days),
        max_per_user: Number(row.max_per_user),
        term_cycles: term !== null && Number.isFinite(term) && term > 0 ? term : null,
      };
    });
  } catch {
    return [];
  }
}
