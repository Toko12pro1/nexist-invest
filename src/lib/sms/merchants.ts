import type { createAdminClient } from "@/lib/supabase/admin";
import type { ParsedPayment } from "@/lib/sms/parsers";

/**
 * SERVER-ONLY. Which numbers are the owner's own merchant numbers, read from
 * `payment_methods` (Admin > Settings) with the service-role client.
 *
 * A parsed payment is credited only when:
 *   - its provider code has a payment method with deposits enabled, for the
 *     SMS's country (or no country set), and a merchant number filled in;
 *   - the recipient number, when the SMS prints one, is one of that method's
 *     numbers — and, if MERCHANT_MSISDNS is set, also in that list;
 *   - the payer is NOT one of the owner's numbers (that would be the owner
 *     sending money out, which some SMS phrase exactly like money coming in).
 *
 * The table is cached in memory for 60 s, so an edit in Admin > Settings takes
 * up to a minute to apply.
 */

type AdminClient = NonNullable<ReturnType<typeof createAdminClient>>;

export type PaymentMethodRow = {
  code: string;
  /** Null until the country_iso column exists, or when the admin left it empty. */
  countryIso: string | null;
  operator: string | null;
  /** As typed by the admin; may hold several numbers separated by , ; / | or new lines. */
  accountNumber: string;
  depositsEnabled: boolean;
};

const CACHE_MS = 60_000;
let cache: { at: number; rows: PaymentMethodRow[] } | null = null;

function toRow(raw: Record<string, unknown>): PaymentMethodRow | null {
  const code = typeof raw.code === "string" ? raw.code.trim() : "";
  if (code === "") return null;
  const country = typeof raw.country_iso === "string" ? raw.country_iso.trim().toUpperCase() : "";
  const operator = typeof raw.operator === "string" ? raw.operator.trim() : "";
  return {
    code,
    countryIso: country === "" ? null : country,
    operator: operator === "" ? null : operator,
    accountNumber: typeof raw.account_number === "string" ? raw.account_number : "",
    depositsEnabled: raw.deposits_enabled === true,
  };
}

async function selectMethods(admin: AdminClient, columns: string) {
  return admin.from("payment_methods").select(columns);
}

/**
 * All payment methods, or null when the table cannot be read (the caller
 * answers 503 so the phone retries). Failures are never cached.
 */
export async function loadPaymentMethods(admin: AdminClient): Promise<PaymentMethodRow[] | null> {
  const now = Date.now();
  if (cache !== null && now - cache.at < CACHE_MS) return cache.rows;

  let result = await selectMethods(admin, "code, country_iso, operator, account_number, deposits_enabled");
  if (result.error) {
    // 42703 = undefined column: the country_iso / operator migration has not
    // run yet. Anything else is worth a log line before trying the old shape.
    if (result.error.code !== "42703") {
      console.error("[sms/merchants] payment_methods read failed:", result.error.message);
    }
    result = await selectMethods(admin, "code, account_number, deposits_enabled");
  }
  if (result.error) {
    console.error("[sms/merchants] payment_methods fallback read failed:", result.error.message);
    return null;
  }

  const data: unknown = result.data;
  const rows: PaymentMethodRow[] = [];
  if (Array.isArray(data)) {
    for (const item of data) {
      if (item !== null && typeof item === "object") {
        const row = toRow(item as Record<string, unknown>);
        if (row !== null) rows.push(row);
      }
    }
  }

  cache = { at: now, rows };
  return rows;
}

/** Every number written in one account_number field, as E.164. */
export function accountNumbers(
  raw: string,
  toE164: (value: string) => string | null
): string[] {
  const out: string[] = [];
  for (const part of raw.split(/[,;\/|\n\r]+/)) {
    const number = toE164(part);
    if (number !== null && out.indexOf(number) < 0) out.push(number);
  }
  return out;
}

export type MerchantCheck =
  | { ok: true }
  /** `retry` = answer 503 so the phone keeps the SMS and tries again later. */
  | { ok: false; reason: string; retry: boolean };

export function checkMerchant(input: {
  parsed: ParsedPayment;
  /** ISO2 of the SIM that received the SMS. */
  country: string;
  /** The country's number normaliser (CountrySmsConfig.toE164). */
  toE164: (value: string) => string | null;
  methods: PaymentMethodRow[];
  /** MERCHANT_MSISDNS, E.164; empty = no extra allowlist. */
  envAllowlist: string[];
}): MerchantCheck {
  const { parsed, country, toE164, methods, envAllowlist } = input;

  // Every number the owner has ever entered, enabled or not, any provider.
  const allNumbers: string[] = [];
  for (const method of methods) {
    for (const number of accountNumbers(method.accountNumber, toE164)) {
      if (allNumbers.indexOf(number) < 0) allNumbers.push(number);
    }
  }

  if (allNumbers.length === 0) {
    // Fresh setup: no merchant number entered anywhere yet. We cannot tell
    // incoming money from outgoing, so hold the SMS on the phone until the
    // owner fills in Admin > Settings.
    return { ok: false, reason: "merchant_numbers_not_configured", retry: true };
  }

  // …and it must not have come FROM one of ours.
  if (
    parsed.payerMsisdn !== null &&
    (allNumbers.indexOf(parsed.payerMsisdn) >= 0 || envAllowlist.indexOf(parsed.payerMsisdn) >= 0)
  ) {
    return { ok: false, reason: "payer_is_a_merchant_number", retry: false };
  }

  const enabled = methods.filter(
    (method: PaymentMethodRow) =>
      method.code === parsed.provider &&
      method.depositsEnabled &&
      (method.countryIso === null || method.countryIso === country)
  );
  if (enabled.length === 0) {
    return { ok: false, reason: "provider_not_enabled", retry: false };
  }

  const ownNumbers: string[] = [];
  for (const method of enabled) {
    for (const number of accountNumbers(method.accountNumber, toE164)) {
      if (ownNumbers.indexOf(number) < 0) ownNumbers.push(number);
    }
  }
  if (ownNumbers.length === 0) {
    return { ok: false, reason: "merchant_number_not_configured", retry: false };
  }

  // When the SMS prints where the money landed (Orange does, MTN does not), it
  // must be one of this provider's numbers.
  if (parsed.recipientMsisdn !== null) {
    if (ownNumbers.indexOf(parsed.recipientMsisdn) < 0) {
      return { ok: false, reason: "recipient_not_a_merchant_number", retry: false };
    }
    if (envAllowlist.length > 0 && envAllowlist.indexOf(parsed.recipientMsisdn) < 0) {
      return { ok: false, reason: "recipient_not_in_merchant_allowlist", retry: false };
    }
  }

  return { ok: true };
}
