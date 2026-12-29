/**
 * Types and helpers shared by every country/operator SMS parser — pure,
 * dependency-free, no I/O. See ./index.ts for the registry and the rules.
 */

/**
 * The provider code a payment is recorded and credited under. It is the
 * `payment_methods.code` of the matching method:
 *   - Cameroon keeps its original codes: 'mtn_momo', 'orange_money'.
 *   - Every other country: '<operator>_<iso lowercase>', e.g. 'orange_money_ci'.
 */
export type SmsProvider = string;

export type SmsRejectReason =
  | "unsupported_country"
  | "unknown_sender"
  | "otp_code"
  | "refund_or_reversal"
  | "outgoing_transfer"
  | "withdrawal"
  | "airtime_or_bill"
  | "balance_notice"
  | "marketing"
  | "not_successful"
  | "self_transfer"
  | "unrecognised_format"
  | "missing_amount"
  | "missing_transaction_id";

/** An incoming, successful payment that may be credited. */
export type ParsedPayment = {
  kind: "payment";
  provider: SmsProvider;
  /** Normalised: trimmed, upper-cased, whitespace stripped. */
  transactionId: string;
  /** Francs × 100. */
  amountCents: number;
  /** Net amount when the SMS prints one (Orange "Montant Net"), otherwise null. */
  netAmountCents: number | null;
  /**
   * Fees the operator printed on this payment (MTN "Frais", Orange "Frais" +
   * "Commission"), francs × 100; null when the SMS shows none. The server only
   * allows for fees in the balance check when the SMS shows them.
   */
  feeCents: number | null;
  /**
   * The merchant account's balance after this payment ("nouveau solde"),
   * francs × 100; null when the SMS doesn't print it. Used by the server's
   * balance-chain check (0017): previous balance + amount must equal it.
   */
  balanceAfterCents: number | null;
  /** E.164, e.g. "+237699000003". */
  payerMsisdn: string | null;
  payerName: string | null;
  /** The merchant number the money landed on; null when the SMS doesn't say. */
  recipientMsisdn: string | null;
  /** ISO 8601 string, or null when the SMS carries no usable timestamp. */
  occurredAt: string | null;
  smsSender: string;
};

/**
 * What could be read from an operator SMS that is not a payment to credit
 * (an outgoing transfer, a cash-out, a refund...). Stored for the admin, and
 * its balance keeps the balance chain continuous. Every field is best-effort.
 */
export type OperatorFacts = {
  transactionId: string | null;
  amountCents: number | null;
  feeCents: number | null;
  balanceAfterCents: number | null;
  occurredAt: string | null;
};

/** Anything that must never be credited. */
export type RejectedSms = {
  kind: "rejected";
  provider: SmsProvider | null;
  rejectedReason: SmsRejectReason;
  detail: string | null;
  /** Null when the sender is not a known operator (nothing operator-shaped to read). */
  facts: OperatorFacts | null;
};

export type SmsParseResult = ParsedPayment | RejectedSms;

/** A phrase that labels a message as a non-payment. */
export type RejectRule = { re: RegExp; reason: SmsRejectReason };

/** One operator in one country. */
export type OperatorParser = {
  /** payment_methods.code this operator's payments are credited under. */
  provider: SmsProvider;
  /** Operator slug, the same in every country: 'mtn_momo', 'orange_money', ... */
  operator: string;
  /**
   * Sender ids, written as `senderKey()` produces them (lower-case a-z0-9 only).
   * The match is exact: the sender id is the only proof that a message really
   * came from the operator.
   */
  senders: readonly string[];
  /** Used as the sender label when the forwarded SMS carries none. */
  defaultSender: string;
  /**
   * Phrases that can never appear in a genuine credit. Tested BEFORE `parse`,
   * on the flattened `operatorText` only — never on what the payer wrote.
   */
  hardRejects: readonly RejectRule[];
  /** Only consulted when `parse` found no payment, to label the rejection for the admin log. Also `operatorText` only. */
  softHints: readonly RejectRule[];
  /**
   * The collapsed SMS with every part the PAYER chose removed (MTN's
   * "Message de l'expediteur" note, Orange's payer/recipient names). A payer
   * can type "annule", "OTP" or a fake "Transaction ID: ..." in a note; none of
   * that may decide whether, or under which id, a payment is credited.
   */
  operatorText(clean: string): string;
  /** Best-effort facts from an SMS that `parse` did not accept as a payment. */
  facts(clean: string): OperatorFacts;
  /** Parse one collapsed (single-line) SMS body. */
  parse(clean: string, smsSender: string): SmsParseResult;
};

/** Lower-cased and stripped of accents, so "reçu", "recu" and "REÇU" all match. */
export function flatten(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/** Collapse newlines and runs of whitespace so one regex can span the message. */
export function collapse(text: string): string {
  return text.replace(/[\s  ]+/g, " ").trim();
}

/** A sender id reduced to lower-case a-z0-9, the form `OperatorParser.senders` uses. */
export function senderKey(sender: string): string {
  return flatten(sender).replace(/[^a-z0-9]/g, "");
}

/**
 * Francs (possibly with separators) → cents.
 * "500" → 50000, "1 000" → 100000, "911.52" → 91152, "1.000" → 100000.
 * A single '.' or ',' followed by one or two digits is a decimal separator;
 * anything else is a thousands separator and is dropped.
 * 0 is refused (no payment is worth 0) unless `allowZero`: a balance or a fee can be 0.
 */
export function francsToCents(raw: string, allowZero = false): number | null {
  const cleaned = raw.replace(/[\s  ]/g, "");
  if (!/^[0-9][0-9.,]*$/.test(cleaned)) return null;

  const decimal = cleaned.match(/^([0-9][0-9.,]*)?([.,])([0-9]{1,2})$/);
  let whole: string;
  let fraction = "00";

  if (decimal) {
    whole = (decimal[1] ?? "").replace(/[.,]/g, "");
    fraction = decimal[3].padEnd(2, "0");
  } else {
    whole = cleaned.replace(/[.,]/g, "");
  }

  if (whole === "" || !/^[0-9]+$/.test(whole)) return null;

  const cents = Number(whole) * 100 + Number(fraction);
  if (!Number.isSafeInteger(cents) || cents < 0) return null;
  if (cents === 0 && !allowZero) return null;
  return cents;
}

/** An amount followed by its currency, as both Cameroon operators print it ("500FCFA", "1 000 XAF"). */
const MONEY = String.raw`([0-9][0-9\s.,]*?)\s*(?:xaf|fcfa|f\s*cfa)\b`;

/**
 * The LAST "nouveau solde" in `text`, francs × 100 (0 allowed), or null.
 * MTN: "Votre nouveau solde est de 1 500 FCFA"; Orange: "Nouveau Solde: 911.52 FCFA".
 * Pass operator text only: a payer's note may contain a fake one.
 */
export function newBalanceCents(text: string): number | null {
  const re = new RegExp(String.raw`nouveau\s+solde\s*(?:est\s+)?(?:de\s*)?:?\s*${MONEY}`, "gi");
  let last: number | null = null;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    last = francsToCents(match[1], true);
  }
  return last;
}

/** First "<label>: 50 FCFA" in `text`, francs × 100 (0 allowed), or null when absent. */
export function labelledAmountCents(text: string, label: string): number | null {
  const match = text.match(new RegExp(String.raw`\b${label}\s*:?\s*${MONEY}`, "i"));
  return match ? francsToCents(match[1], true) : null;
}

/** Fees printed in `text` ("Frais" plus Orange's "Commission"); null when neither is printed. */
export function printedFeeCents(text: string): number | null {
  const frais = labelledAmountCents(text, "frais");
  const commission = labelledAmountCents(text, "commission");
  if (frais === null && commission === null) return null;
  return (frais ?? 0) + (commission ?? 0);
}

export function emptyFacts(): OperatorFacts {
  return { transactionId: null, amountCents: null, feeCents: null, balanceAfterCents: null, occurredAt: null };
}

/**
 * Any Cameroon-shaped number → E.164 (pass another `defaultDial` for a country
 * whose national numbers are also 8 or 9 digits long).
 * "699000001" → "+237699000001", "237699000003" → "+237699000003",
 * "+237699000003" → "+237699000003", "00237699000003" → "+237699000003".
 */
export function toE164Msisdn(raw: string | null | undefined, defaultDial = "237"): string | null {
  if (!raw) return null;

  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits === "") return null;

  // National number without a country code.
  if (digits.length === 8 || digits.length === 9) return `+${defaultDial}${digits}`;
  if (digits.length >= 10 && digits.length <= 15) return `+${digits}`;
  return null;
}

export function reject(
  provider: SmsProvider | null,
  rejectedReason: SmsRejectReason,
  detail: string | null = null,
  facts: OperatorFacts | null = null
): RejectedSms {
  return { kind: "rejected", provider, rejectedReason, detail, facts };
}

export function tidyName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const name = raw
    .replace(/[\s ]+/g, " ")
    .replace(/^[-–—:,.\s]+|[-–—:,.\s]+$/g, "")
    .trim();
  if (name === "" || name.length > 80) return null;
  // A bare number is the msisdn, not a name.
  if (/^[+0-9]+$/.test(name)) return null;
  return name;
}

/** Normalise a transaction id the same way the database does. */
export function normalizeTransactionId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const id = raw
    .replace(/[\s  ]/g, "")
    .replace(/[.,;:]+$/g, "")
    .toUpperCase();
  return id === "" ? null : id;
}

/**
 * French-language phrases that can never appear in a genuine incoming credit,
 * whichever operator sent it. Checked before any positive match is attempted.
 *
 * Deliberately NOT in here: "retrait", "transfert", "solde", "frais" — all
 * appear in MTN Cameroon's marketing tail that is glued onto real payment SMS.
 */
export const FRENCH_HARD_REJECTS: readonly RejectRule[] = [
  { re: /ne\s+partagez\s+pas/, reason: "otp_code" },
  { re: /\bne\s+communiquez\s+(?:jamais\s+)?(?:ce|votre)\b/, reason: "otp_code" },
  { re: /\bcode\s+(?:secret|pin|otp|de\s+verification|de\s+confirmation|de\s+validation)\b/, reason: "otp_code" },
  { re: /\b(?:votre\s+)?otp\b/, reason: "otp_code" },
  { re: /\bmot\s+de\s+passe\b/, reason: "otp_code" },
  { re: /rembours/, reason: "refund_or_reversal" }, // rembourse / remboursé / remboursement
  { re: /\bannul(?:e|ee|ation)\b/, reason: "refund_or_reversal" },
  { re: /\breversal\b|\breverse(?:d|ment)?\b/, reason: "refund_or_reversal" },
  { re: /a\s+ete\s+debite/, reason: "outgoing_transfer" },
  { re: /debite\s+de\s+votre\s+compte/, reason: "outgoing_transfer" },
  { re: /vous\s+avez\s+(?:transfere|envoye|paye)/, reason: "outgoing_transfer" },
  { re: /vous\s+avez\s+effectue\s+(?:un\s+)?(?:paiement|transfert|retrait)/, reason: "outgoing_transfer" },
  { re: /vous\s+avez\s+retire/, reason: "withdrawal" },
];

/**
 * Softer French hints, only consulted once no positive payment pattern has
 * matched — purely to label the rejection usefully for the admin log.
 */
export const FRENCH_SOFT_HINTS: readonly RejectRule[] = [
  { re: /\bretrait\b/, reason: "withdrawal" },
  { re: /credit\s+de\s+communication|achat\s+(?:de\s+)?credit|forfait|airtime|recharge/, reason: "airtime_or_bill" },
  { re: /votre\s+solde\s+est|solde\s+disponible|consultation\s+du\s+solde/, reason: "balance_notice" },
  { re: /promo|offre|gagnez|bonus\s+de\s+bienvenue|disponible\s+sur\s+la/, reason: "marketing" },
  { re: /prix\s+cass|momo\s+app|\*126#|hors\s+taxe/, reason: "marketing" },
];
