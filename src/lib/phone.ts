export type Country = { iso: string; name: string; dial: string };

// The 14 franc CFA countries (CEMAC + UEMOA), then common neighbours.
export const COUNTRIES: Country[] = [
  { iso: "CM", name: "Cameroon", dial: "237" },
  { iso: "CI", name: "Côte d'Ivoire", dial: "225" },
  { iso: "SN", name: "Senegal", dial: "221" },
  { iso: "BJ", name: "Benin", dial: "229" },
  { iso: "BF", name: "Burkina Faso", dial: "226" },
  { iso: "ML", name: "Mali", dial: "223" },
  { iso: "NE", name: "Niger", dial: "227" },
  { iso: "TG", name: "Togo", dial: "228" },
  { iso: "GW", name: "Guinea-Bissau", dial: "245" },
  { iso: "GA", name: "Gabon", dial: "241" },
  { iso: "CG", name: "Congo", dial: "242" },
  { iso: "TD", name: "Chad", dial: "235" },
  { iso: "CF", name: "Central African Rep.", dial: "236" },
  { iso: "GQ", name: "Equatorial Guinea", dial: "240" },
  { iso: "NG", name: "Nigeria", dial: "234" },
  { iso: "GH", name: "Ghana", dial: "233" },
  { iso: "FR", name: "France", dial: "33" },
];

export const DEFAULT_COUNTRY = COUNTRIES[0];

export function flagEmoji(iso: string): string {
  return iso.toUpperCase().replace(/./g, (c) => String.fromCodePoint(127397 + c.charCodeAt(0)));
}

/** Returns the number in E.164 form (e.g. "+237690000001"), or null if it isn't plausible. */
export function toE164(dial: string, input: string): string | null {
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("00" + dial)) digits = digits.slice(2 + dial.length);
  else if (input.trim().startsWith("+") && digits.startsWith(dial)) digits = digits.slice(dial.length);
  if (digits.length < 6 || digits.length > 12) return null;
  return `+${dial}${digits}`;
}

/**
 * Digits after the country code, for the countries whose national numbering
 * plan is settled (CI moved to 10 digits in 2021, BJ in 2024). A country that
 * is not listed only gets toE164's general 6–12 digit rule.
 */
export const NATIONAL_NUMBER_LENGTHS: Readonly<Record<string, readonly number[]>> = {
  CM: [9],
  CI: [10],
  SN: [9],
  BJ: [10],
  BF: [8],
  ML: [8],
  NE: [8],
  TG: [8],
  CG: [9],
  TD: [8],
  CF: [8],
  GQ: [9],
};

export type CountryPhoneCheck =
  | { ok: true; e164: string }
  /** foreign = typed with another country's "+code"; format = wrong length or no digits. */
  | { ok: false; reason: "foreign" | "format"; lengths: readonly number[] | null };

/**
 * A number typed for one country (e.g. a payout number) → E.164, refusing a
 * number of another country and, where the plan is known, a wrong length.
 * Accepts "690123456", "6 90 12 34 56", "+237690123456", "00237690123456" and
 * "237690123456" for Cameroon.
 */
export function checkCountryPhone(country: Country, input: string): CountryPhoneCheck {
  const lengths = NATIONAL_NUMBER_LENGTHS[country.iso] ?? null;
  const fits = (n: number): boolean => (lengths ? lengths.includes(n) : n >= 6 && n <= 12);
  const trimmed = input.trim();
  let digits = trimmed.replace(/\D/g, "");
  if (digits === "") return { ok: false, reason: "format", lengths };

  if (trimmed.startsWith("+") || digits.startsWith("00")) {
    if (digits.startsWith("00")) digits = digits.slice(2);
    if (!digits.startsWith(country.dial)) return { ok: false, reason: "foreign", lengths };
    digits = digits.slice(country.dial.length);
  } else if (!fits(digits.length) && digits.startsWith(country.dial) && fits(digits.length - country.dial.length)) {
    // The country code typed without "+".
    digits = digits.slice(country.dial.length);
  }

  if (!fits(digits.length)) return { ok: false, reason: "format", lengths };
  return { ok: true, e164: `+${country.dial}${digits}` };
}

// Supabase Auth needs an email per account; phone users get a private,
// never-mailed address derived from their number. Requires "Confirm email" OFF.
export function phoneAuthEmail(e164: string): string {
  return `${e164.replace(/\D/g, "")}@phone.nexisinvest.app`;
}

export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return "";
  const country = COUNTRIES.find((c) => e164.startsWith("+" + c.dial));
  if (!country) return e164;
  const rest = e164.slice(1 + country.dial.length).replace(/(\d{3})(?=\d)/g, "$1 ");
  return `+${country.dial} ${rest}`;
}
