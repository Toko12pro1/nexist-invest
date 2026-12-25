import { COUNTRIES } from "@/lib/phone";

/**
 * Quick-pay USSD codes (payment_methods.ussd_template, migration 0006).
 *
 * The owner stores the operator's own "send money" code with two placeholders,
 * e.g. a code ending in *{number}*{amount}#. The deposit page fills them in and
 * offers the result as a tel: link, so the customer only has to confirm with
 * their PIN. Nothing here talks to an operator: it only builds a string.
 */

export const USSD_TEMPLATE_MAX_LENGTH = 80;

/** Same rule as the payment_methods_ussd_template_check constraint in 0006. */
const USSD_TEMPLATE_PATTERN = /^(?:[0-9*#]|\{number\}|\{amount\})+$/;

export function isValidUssdTemplate(value: string): boolean {
  return (
    value.length >= 1 &&
    value.length <= USSD_TEMPLATE_MAX_LENGTH &&
    USSD_TEMPLATE_PATTERN.test(value)
  );
}

/** Admin input clean-up before validating: spaces are never part of a USSD code. */
export function normalizeUssdTemplate(value: string): string {
  return value.replace(/\s+/g, "");
}

// Longest first, so a longer dial code wins over a shorter one it starts with.
const DIAL_CODES: string[] = COUNTRIES.map((c: { dial: string }) => c.dial).sort(
  (a: string, b: string) => b.length - a.length
);

/**
 * The merchant number as the operator's menu expects it: national digits only.
 * "+237 6 90 00 00 01", "00237690000001" and "237690000001" all give
 * "690000001"; "6 90 00 00 01" stays "690000001".
 *
 * Without a "+" or "00" prefix, a leading dial code is only stripped when the
 * number is too long to be national (11+ digits leaving 8+), because national
 * numbers in the franc-CFA zone are 8 to 10 digits.
 */
export function nationalDigits(accountNumber: string): string {
  const trimmed = accountNumber.trim();
  let digits = trimmed.replace(/\D/g, "");
  let international = trimmed.startsWith("+");
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
    international = true;
  }
  for (const dial of DIAL_CODES) {
    if (!digits.startsWith(dial)) continue;
    const rest = digits.slice(dial.length);
    if (international || (digits.length >= 11 && rest.length >= 8)) return rest;
  }
  return digits;
}

/** The code to dial: {number} -> merchant national digits, {amount} -> whole francs. */
export function fillUssdTemplate(template: string, merchantDigits: string, amountFrancs: number): string {
  return template
    .split("{number}")
    .join(merchantDigits)
    .split("{amount}")
    .join(String(Math.trunc(amountFrancs)));
}

/** tel: link for a USSD code. "#" must be sent as %23 or the dialler cuts the code there. */
export function ussdTelHref(code: string): string {
  return `tel:${code.replace(/#/g, "%23")}`;
}
