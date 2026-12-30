import type { createAdminClient } from "@/lib/supabase/admin";

/**
 * SERVER-ONLY. The Mobile Money operators the SMS forwarder app should watch.
 * Sent when a phone pairs (POST /api/sms/pair) and with every heartbeat reply
 * (/api/sms/heartbeat), so the app picks up a merchant number the owner adds
 * later in Admin > Settings without being set up again.
 *
 * Every non-bank payment method of every enabled country; the app keeps the
 * ones of its SIM country. `active` = deposits on AND a merchant number set.
 * The merchant number itself never leaves the server, only a masked form
 * ("656 •• •• 29") the owner can recognise on the phone.
 */

type AdminClient = NonNullable<ReturnType<typeof createAdminClient>>;

export type ForwarderOperator = {
  code: string;
  name: string;
  operator: string;
  country_iso: string;
  merchant_masked: string | null;
  active: boolean;
};

type MethodRow = {
  code: unknown;
  label: unknown;
  operator: unknown;
  country_iso: unknown;
  account_number: unknown;
  deposits_enabled: unknown;
  sort_order: unknown;
};

type CountryRow = { iso2: unknown; dial_code: unknown; sort_order: unknown };

type Ranked = { item: ForwarderOperator; countryOrder: number; order: number };

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** "+237 656 12 34 29" -> "656 •• •• 29" (country code dropped when present). */
function maskOne(raw: string, dialCode: string): string | null {
  let digits = raw.replace(/\D/g, "").replace(/^00/, "");
  if (dialCode !== "" && digits.startsWith(dialCode) && digits.length - dialCode.length >= 8) {
    digits = digits.slice(dialCode.length);
  }
  if (digits.length >= 6) return `${digits.slice(0, 3)} •• •• ${digits.slice(-2)}`;
  if (digits.length >= 3) return `•• ${digits.slice(-2)}`;
  return null;
}

/** account_number may hold several numbers separated by , ; / | or new lines. */
export function maskMerchantNumbers(raw: string, dialCode: string): string | null {
  const masked: string[] = [];
  for (const part of raw.split(/[,;\/|\n\r]+/)) {
    const one = maskOne(part, dialCode);
    if (one !== null && masked.indexOf(one) < 0) masked.push(one);
  }
  return masked.length > 0 ? masked.join(", ") : null;
}

/** The list for the app, or null when the database cannot be read. */
export async function loadForwarderOperators(admin: AdminClient): Promise<ForwarderOperator[] | null> {
  const [methodsResult, countriesResult] = await Promise.all([
    admin
      .from("payment_methods")
      .select("code, label, operator, country_iso, account_number, deposits_enabled, sort_order")
      .neq("operator", "bank"),
    admin.from("countries").select("iso2, dial_code, sort_order").eq("enabled", true),
  ]);

  if (methodsResult.error || countriesResult.error) {
    console.error(
      "[sms/operators] read failed:",
      (methodsResult.error ?? countriesResult.error)?.message ?? "unknown error"
    );
    return null;
  }

  const countries = new Map<string, { dial: string; order: number }>();
  for (const row of (countriesResult.data ?? []) as CountryRow[]) {
    const iso = text(row.iso2).toUpperCase();
    if (iso !== "") {
      countries.set(iso, {
        dial: text(row.dial_code),
        order: typeof row.sort_order === "number" ? row.sort_order : 0,
      });
    }
  }

  const rows: Ranked[] = [];
  for (const row of (methodsResult.data ?? []) as MethodRow[]) {
    const code = text(row.code);
    const iso = text(row.country_iso).toUpperCase();
    const country = countries.get(iso);
    if (code === "" || country === undefined) continue;
    const masked = maskMerchantNumbers(text(row.account_number), country.dial);
    rows.push({
      item: {
        code,
        name: text(row.label) || code,
        operator: text(row.operator),
        country_iso: iso,
        merchant_masked: masked,
        active: row.deposits_enabled === true && masked !== null,
      },
      countryOrder: country.order,
      order: typeof row.sort_order === "number" ? row.sort_order : 0,
    });
  }

  rows.sort(
    (a: Ranked, b: Ranked) =>
      a.countryOrder - b.countryOrder || a.order - b.order || a.item.code.localeCompare(b.item.code)
  );
  return rows.map((row: Ranked) => row.item);
}
