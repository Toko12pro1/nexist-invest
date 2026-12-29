/**
 * Mobile Money SMS parsers, keyed by the country of the SIM that received the
 * SMS (sent by the forwarder app as "country", ISO 3166-1 alpha-2).
 *
 * PROVIDER CODES — the code a payment is recorded and credited under; it equals
 * `payment_methods.code`:
 *   - Cameroon (CM) keeps its original codes: 'mtn_momo', 'orange_money'.
 *   - Every other country: '<operator>_<iso lowercase>', e.g. 'orange_money_ci'.
 *   `providerCode()` below builds it.
 *
 * REGISTERED TODAY (SMS_PARSERS below): Cameroon only — MTN MoMo (cm-mtn.ts)
 * and Orange Money (cm-orange.ts). An SMS from any other country is rejected
 * as `unsupported_country`, even if the admin has switched that country on.
 *
 * HOW TO ADD A COUNTRY
 *   1. Add a parser file `<iso>-<operator>.ts` written against REAL SMS samples
 *      from that operator (put them, with fake numbers/names/ids, in the file's
 *      header comment). Never guess a format from another country's.
 *   2. Register it in SMS_PARSERS below, with the country's number rules.
 *   3. Add the payment method in Admin > Settings (code = the provider code,
 *      the same country as the SIM, operator, merchant number in
 *      account_number, deposits enabled). Until then its payments are never
 *      credited (see ../merchants.ts; MERCHANT_MSISDNS is only an optional
 *      extra allowlist). No migration is needed: sms_payments.provider and
 *      sms_deposit_requests.provider reference payment_methods(code), and the
 *      sms_* RPCs read the method from that table. Switch the country on in
 *      Admin > Settings so its customers can sign up; payouts follow the
 *      method's own "withdrawals enabled" flag, for accounts of that country
 *      only (0011).
 *
 * A country with no registered parser, or a sender no parser of that country
 * knows, is REJECTED with a reason — never guessed at.
 *
 * The rule every parser enforces: only a clearly INCOMING, SUCCESSFUL payment is
 * ever reported as a payment. Refunds, OTP codes, outgoing transfers,
 * withdrawals, airtime purchases, balance notices and marketing all come back as
 * a rejection with a reason. Pure, dependency-free, no I/O.
 *
 * Those rules only ever look at the OPERATOR's text (`OperatorParser.operatorText`):
 * whatever the payer typed (MTN's transfer note, Orange's names) is cut out
 * first, so a note saying "annule" or "OTP" cannot get a genuine deposit
 * refused, and a fake "Transaction ID: ..." in it is never read. A rejection
 * from a known operator also carries best-effort `facts` (id, amount, balance)
 * so /api/sms can store it for the admin and keep the balance chain going.
 */

import { cmMtn } from "./cm-mtn";
import { cmOrange } from "./cm-orange";
import {
  collapse,
  flatten,
  reject,
  senderKey,
  toE164Msisdn,
  type OperatorParser,
  type SmsParseResult,
} from "./shared";

export * from "./shared";

/** What a forwarder that sends no "country" (APK 1.1.0 and older) means. */
export const DEFAULT_SMS_COUNTRY = "CM";

export type CountrySmsConfig = {
  /** ISO 3166-1 alpha-2, upper case. */
  iso: string;
  /** International dialling code without "+", e.g. "237". */
  dialCode: string;
  /** Any local way of writing a number in this country → E.164, or null. */
  toE164(raw: string | null | undefined): string | null;
  operators: readonly OperatorParser[];
};

/** Only countries with real, verified SMS samples belong here. */
export const SMS_PARSERS: Readonly<Record<string, CountrySmsConfig>> = {
  CM: {
    iso: "CM",
    dialCode: "237",
    toE164: (raw: string | null | undefined) => toE164Msisdn(raw, "237"),
    operators: [cmMtn, cmOrange],
  },
};

/** 'mtn_momo' + 'CM' → 'mtn_momo'; 'orange_money' + 'CI' → 'orange_money_ci'. */
export function providerCode(operator: string, iso: string): string {
  const country = iso.trim().toUpperCase();
  return country === "CM" ? operator : `${operator}_${country.toLowerCase()}`;
}

/**
 * The "country" field of a forwarder payload → upper-case ISO2.
 * Missing or empty → DEFAULT_SMS_COUNTRY (older APKs); anything that is not two
 * letters → null.
 */
export function countryFromPayload(value: unknown): string | null {
  if (value === undefined || value === null) return DEFAULT_SMS_COUNTRY;
  if (typeof value !== "string") return null;
  const iso = value.trim().toUpperCase();
  if (iso === "") return DEFAULT_SMS_COUNTRY;
  return /^[A-Z]{2}$/.test(iso) ? iso : null;
}

export function getCountrySmsConfig(iso: string): CountrySmsConfig | null {
  const key = (iso ?? "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(key)) return null;
  return Object.prototype.hasOwnProperty.call(SMS_PARSERS, key) ? SMS_PARSERS[key] : null;
}

/**
 * The sender id is the only proof that a message really came from the operator.
 * An MTN notification carries no recipient number, so if we also accepted any
 * unknown sender we would credit anything that merely *looks* like a payment —
 * including an SMS a stranger typed and sent to the owner's phone. So the
 * allow-list is authoritative: a payment-shaped body from an unrecognised
 * sender is refused, not credited. The match is exact after `senderKey()`.
 */
function classifySender(config: CountrySmsConfig, sender: string): OperatorParser | null {
  const key = senderKey(sender);
  if (key === "") return null;
  for (const operator of config.operators) {
    if (operator.senders.indexOf(key) >= 0) return operator;
  }
  return null;
}

/**
 * Parse one forwarded SMS received by a SIM in `country`.
 *
 * Returns a `ParsedPayment` only for incoming, successful money. Everything
 * else comes back as `RejectedSms` with a `rejectedReason`. `null` means the
 * message was empty and there is nothing to decide about.
 */
export function parseForwardedSms(country: string, sender: string, body: string): SmsParseResult | null {
  if (typeof body !== "string" || body.trim() === "") return null;

  const smsSender = (sender ?? "").trim();

  const config = getCountrySmsConfig(country);
  if (config === null) {
    return reject(null, "unsupported_country", (country ?? "").trim().slice(0, 8) || null);
  }

  const operator = classifySender(config, smsSender);
  if (operator === null) {
    return reject(null, "unknown_sender", smsSender.slice(0, 32) || null);
  }

  const clean = collapse(body);
  // The operator's words only: the payer's note and names are cut out.
  const flat = flatten(operator.operatorText(clean));

  // Unambiguous non-payments first. These phrases cannot co-occur with a real
  // credit, unlike words an operator staples onto genuine ones as marketing.
  for (const rule of operator.hardRejects) {
    if (rule.re.test(flat)) return reject(operator.provider, rule.reason, null, operator.facts(clean));
  }

  const parsed = operator.parse(clean, smsSender || operator.defaultSender);
  if (parsed.kind === "payment") return parsed;

  const facts = parsed.facts ?? operator.facts(clean);

  // No positive match: label the rejection as precisely as we can.
  if (parsed.rejectedReason === "unrecognised_format") {
    for (const rule of operator.softHints) {
      if (rule.re.test(flat)) return reject(operator.provider, rule.reason, null, facts);
    }
  }

  return { ...parsed, facts };
}

/**
 * How /api/sms files an SMS it does not record as a payment (sms_messages.kind, 0017):
 *   'debit'    money that left or never reached the merchant account (an outgoing
 *              transfer, a cash-out, airtime, the owner paying from a merchant
 *              number). Its balance is part of the balance chain.
 *   'notice'   a balance notice: stored, not part of the chain.
 *   'rejected' anything else (refund, OTP, marketing, unknown format or sender...).
 */
export type SmsMessageKind = "debit" | "notice" | "rejected";

const DEBIT_REASONS: readonly string[] = [
  "outgoing_transfer",
  "withdrawal",
  "airtime_or_bill",
  "payer_is_a_merchant_number",
];

export function messageKind(reason: string): SmsMessageKind {
  if (DEBIT_REASONS.indexOf(reason) >= 0) return "debit";
  if (reason === "balance_notice") return "notice";
  return "rejected";
}

/**
 * The merchant account an SMS is about, for the balance chain: one operator on
 * one SIM of one forwarder phone. MTN never prints the merchant number, so the
 * SIM is the only stable key that works for both operators.
 */
export function balanceKey(provider: string, deviceId: string | null, simSlot: string | null): string {
  return `${provider}:${(deviceId ?? "").trim().slice(0, 128)}:${(simSlot ?? "").trim().slice(0, 8)}`;
}
