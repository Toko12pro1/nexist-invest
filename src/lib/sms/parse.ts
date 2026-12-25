/**
 * Mobile Money SMS parser — pure, dependency-free, no I/O.
 *
 * The owner's phone receives payment notifications from MTN MoMo (sender
 * "MobileMoney") and Orange Money (sender "OrangeMoney"). A companion Android
 * app forwards each one to /api/sms, which runs it through
 * `parseMobileMoneySms()` before anything touches a wallet.
 *
 * The rule this file enforces: only a clearly INCOMING, SUCCESSFUL payment is
 * ever reported as a payment. Refunds, OTP codes, outgoing transfers,
 * withdrawals, airtime purchases, balance notices and marketing all come back
 * as a rejection with a reason.
 *
 * The real message formats (numbers, names and ids replaced with fake ones):
 *
 *   Orange Money
 *     "Transfert de 699000001 PAYEUR TEST vers 699000002 MARCHAND TEST reussi. Details:
 *      ID transaction: PP260101.1200.T00001, Montant Transaction: 500FCFA,
 *      Frais: 0 FCFA, Commission: 0 FCFA, Montant Net: 500 FCFA,
 *      Nouveau Solde: 911.52 FCFA."
 *
 *   MTN MoMo
 *     "Vous avez recu 500 XAF de CLIENT TEST SARL (237699000003) sur
 *      votre compte Mobile Money 2026-06-24 18:03:08. Message de
 *      l'expediteur:. Votre nouveau solde est de 0 FCFA. Frais: 0 XAF.
 *      Transaction ID: 12345678901.Prix Cassés chez MoMo pour tout le monde !
 *      0 F sur tes transferts et -25% sur tes retraits Hors Taxe. ..."
 *
 * Note the traps the regexes below are written around: Orange writes
 * "500FCFA" with no space; MTN glues marketing straight onto the transaction id
 * with a full stop and no space ("12345678901.Prix Cassés…"); that same
 * marketing tail contains the words "transferts" and "retraits", so rejection
 * keywords must never be tested before a positive match has been tried.
 */

export type SmsProvider = "mtn_momo" | "orange_money";

export type SmsRejectReason =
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
  /** Francs × 100. "Montant Transaction" for Orange, the received amount for MTN. */
  amountCents: number;
  /** Orange "Montant Net" when present, otherwise null. Informational. */
  netAmountCents: number | null;
  /** E.164, e.g. "+237699000003". */
  payerMsisdn: string | null;
  payerName: string | null;
  /** The merchant number the money landed on; null when the SMS doesn't say. */
  recipientMsisdn: string | null;
  /** ISO 8601 string, or null when the SMS carries no usable timestamp. */
  occurredAt: string | null;
  smsSender: string;
};

/** Anything that must never be credited. */
export type RejectedSms = {
  kind: "rejected";
  provider: SmsProvider | null;
  rejectedReason: SmsRejectReason;
  detail: string | null;
};

export type SmsParseResult = ParsedPayment | RejectedSms;

/** Cameroon has no DST; local time in these SMS is UTC+01:00. */
const WAT_OFFSET = "+01:00";

const MTN_SENDERS = ["mobilemoney", "momo", "mtn", "mtnmomo", "mtnmobilemoney"];
const ORANGE_SENDERS = ["orangemoney", "orange", "om", "orangemoneycm"];

/** Lower-cased and stripped of accents, so "reçu", "recu" and "REÇU" all match. */
function flatten(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/** Collapse newlines and runs of whitespace so one regex can span the message. */
function collapse(text: string): string {
  return text.replace(/[\s  ]+/g, " ").trim();
}

/**
 * Francs (possibly with separators) → cents.
 * "500" → 50000, "1 000" → 100000, "911.52" → 91152, "1.000" → 100000.
 * A single '.' or ',' followed by one or two digits is a decimal separator;
 * anything else is a thousands separator and is dropped.
 */
export function francsToCents(raw: string): number | null {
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
  if (!Number.isSafeInteger(cents) || cents <= 0) return null;
  return cents;
}

/**
 * Any Cameroon-shaped number → E.164.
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

function reject(
  provider: SmsProvider | null,
  rejectedReason: SmsRejectReason,
  detail: string | null = null
): RejectedSms {
  return { kind: "rejected", provider, rejectedReason, detail };
}

function tidyName(raw: string | null | undefined): string | null {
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
 * The sender id is the only proof that a message really came from the operator.
 * An MTN notification carries no recipient number ("sur votre compte Mobile
 * Money"), so if we also accepted any unknown sender we would credit anything
 * that merely *looks* like a payment — including an SMS a stranger typed and
 * sent to the owner's phone. So the allow-list is authoritative: a
 * payment-shaped body from an unrecognised sender is refused, not credited.
 *
 * The match is exact (after lower-casing and dropping punctuation): a sender
 * that merely *contains* "orange" or "momo" is an unknown sender. If an
 * operator rotates its sender id, add the new one to the lists above.
 */
function classifySender(sender: string): SmsProvider | null {
  const key = flatten(sender).replace(/[^a-z0-9]/g, "");
  if (key === "") return null;

  if (MTN_SENDERS.indexOf(key) >= 0) return "mtn_momo";
  if (ORANGE_SENDERS.indexOf(key) >= 0) return "orange_money";

  return null;
}

/**
 * Phrases that can never appear in a genuine incoming credit, whichever
 * operator sent it. Checked before any positive match is attempted.
 *
 * Deliberately NOT in here: "retrait", "transfert", "solde", "frais" — all
 * three appear in MTN's marketing tail that is glued onto real payment SMS.
 */
const HARD_REJECTS: Array<{ re: RegExp; reason: SmsRejectReason }> = [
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
 * Softer hints, only consulted once no positive payment pattern has matched —
 * purely to label the rejection usefully for the admin log.
 */
const SOFT_HINTS: Array<{ re: RegExp; reason: SmsRejectReason }> = [
  { re: /\bretrait\b/, reason: "withdrawal" },
  { re: /credit\s+de\s+communication|achat\s+(?:de\s+)?credit|forfait|airtime|recharge/, reason: "airtime_or_bill" },
  { re: /votre\s+solde\s+est|solde\s+disponible|consultation\s+du\s+solde/, reason: "balance_notice" },
  { re: /promo|offre|gagnez|bonus\s+de\s+bienvenue|disponible\s+sur\s+la/, reason: "marketing" },
  { re: /prix\s+cass|momo\s+app|\*126#|hors\s+taxe/, reason: "marketing" },
];

/** MTN prints "2026-06-24 18:03:08"; Orange encodes the date in its id. */
function mtnOccurredAt(clean: string): string | null {
  const m = clean.match(/(\d{4})-(\d{2})-(\d{2})[\sT]+(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;

  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6] ?? "0");
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;

  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? "00"}${WAT_OFFSET}`;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

/**
 * Orange ids look like "PP260101.1200.T00001" = PP + yymmdd + "." + HHMM.
 * Decoded best-effort only: anything that doesn't validate yields null and the
 * database falls back to received_at.
 */
function orangeOccurredAt(transactionId: string): string | null {
  const m = transactionId.match(/^[A-Z]{2}(\d{2})(\d{2})(\d{2})\.(\d{2})(\d{2})\./);
  if (!m) return null;

  const year = 2000 + Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (hour > 23 || minute > 59) return null;
  if (year < 2020 || year > 2100) return null;

  const pad = (n: number) => String(n).padStart(2, "0");
  const iso = `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:00${WAT_OFFSET}`;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

/**
 * MTN's "Transaction ID: 12345678901.Prix Cassés…" — stop at the full stop, and
 * prefer the plain "Transaction ID" over "Financial Transaction Id" when a
 * message carries both.
 */
function mtnTransactionId(clean: string): string | null {
  const re = /transaction\s*id\s*:?\s*([A-Za-z0-9]{6,24})/gi;
  let fallback: string | null = null;
  let match: RegExpExecArray | null;

  while ((match = re.exec(clean)) !== null) {
    const before = clean.slice(Math.max(0, match.index - 14), match.index);
    const id = normalizeTransactionId(match[1]);
    if (!id) continue;
    if (/financial\s*$/i.test(before)) {
      if (fallback === null) fallback = id;
      continue;
    }
    return id;
  }
  return fallback;
}

function parseMtn(clean: string, smsSender: string): SmsParseResult {
  // "Vous avez recu 500 XAF de CLIENT TEST SARL (237699000003) ..."
  const withPayer = clean.match(
    /vous\s+avez\s+re[cç]u\s+([0-9][0-9\s.,]*?)\s*(?:xaf|fcfa|f\s*cfa|fr?\b)\s+de\s+(.*?)\s*\(\s*(\+?\d{8,15})\s*\)/i
  );

  let amountRaw: string | null = null;
  let payerName: string | null = null;
  let payerMsisdn: string | null = null;

  if (withPayer) {
    amountRaw = withPayer[1];
    payerName = tidyName(withPayer[2]);
    payerMsisdn = toE164Msisdn(withPayer[3]);
  } else {
    // Same message without the parenthesised number.
    const amountOnly = clean.match(
      /vous\s+avez\s+re[cç]u\s+([0-9][0-9\s.,]*?)\s*(?:xaf|fcfa|f\s*cfa)\b/i
    );
    if (!amountOnly) return reject("mtn_momo", "unrecognised_format");

    amountRaw = amountOnly[1];

    const inParens = clean.match(/\(\s*(\+?\d{8,15})\s*\)/);
    const bare = clean.match(/\bde\s+(?:la\s+part\s+de\s+)?(\+?237\d{9}|\d{9})\b/i);
    payerMsisdn = toE164Msisdn(inParens ? inParens[1] : bare ? bare[1] : null);

    const named = clean.match(/\bde\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’.\- ]{1,60}?)\s*(?:\(|sur\s+votre|$)/i);
    payerName = tidyName(named ? named[1] : null);
  }

  const amountCents = francsToCents(amountRaw);
  if (amountCents === null) return reject("mtn_momo", "missing_amount", amountRaw);

  const transactionId = mtnTransactionId(clean);
  if (!transactionId) return reject("mtn_momo", "missing_transaction_id");

  return {
    kind: "payment",
    provider: "mtn_momo",
    transactionId,
    amountCents,
    netAmountCents: null,
    payerMsisdn,
    payerName,
    // MTN says "sur votre compte Mobile Money" without printing the number: the
    // SMS arrived on the owner's own handset, so the recipient is implicit.
    recipientMsisdn: null,
    occurredAt: mtnOccurredAt(clean),
    smsSender,
  };
}

function parseOrange(clean: string, smsSender: string): SmsParseResult {
  // "Transfert de 699000001 PAYEUR TEST vers 699000002 MARCHAND TEST reussi. Details: ..."
  const header = clean.match(
    /transfert\s+de\s+(\+?\d{8,15})\s+(.*?)\s+vers\s+(\+?\d{8,15})\s*(.*?)\s*(?:\br[eé]ussi\b|\b[eé]chec\b|[.,]|$)/i
  );
  if (!header) return reject("orange_money", "unrecognised_format");

  if (!/\br[eé]ussi\b/i.test(clean)) {
    return reject("orange_money", "not_successful");
  }

  const payerMsisdn = toE164Msisdn(header[1]);
  const payerName = tidyName(header[2]);
  const recipientMsisdn = toE164Msisdn(header[3]);

  if (payerMsisdn && recipientMsisdn && payerMsisdn === recipientMsisdn) {
    return reject("orange_money", "self_transfer", payerMsisdn);
  }

  // "Montant Transaction: 500FCFA" — note the missing space before FCFA.
  const amountMatch = clean.match(
    /montant\s+transaction\s*:?\s*([0-9][0-9\s.,]*?)\s*(?:fcfa|f\s*cfa|xaf)/i
  );
  if (!amountMatch) return reject("orange_money", "missing_amount");

  const amountCents = francsToCents(amountMatch[1]);
  if (amountCents === null) return reject("orange_money", "missing_amount", amountMatch[1]);

  const netMatch = clean.match(
    /montant\s+net\s*:?\s*([0-9][0-9\s.,]*?)\s*(?:fcfa|f\s*cfa|xaf)/i
  );
  const netAmountCents = netMatch ? francsToCents(netMatch[1]) : null;

  const idMatch = clean.match(/id\s*(?:de\s*)?transaction\s*:?\s*([A-Za-z0-9][A-Za-z0-9._-]*)/i);
  const transactionId = normalizeTransactionId(idMatch ? idMatch[1] : null);
  if (!transactionId || transactionId.length < 6) {
    return reject("orange_money", "missing_transaction_id");
  }

  return {
    kind: "payment",
    provider: "orange_money",
    transactionId,
    amountCents,
    netAmountCents,
    payerMsisdn,
    payerName,
    recipientMsisdn,
    occurredAt: orangeOccurredAt(transactionId),
    smsSender,
  };
}

/**
 * Parse one forwarded SMS.
 *
 * Returns a `ParsedPayment` only for incoming, successful money. Everything
 * else comes back as `RejectedSms` with a `rejectedReason`. `null` means the
 * message was empty and there is nothing to decide about.
 */
export function parseMobileMoneySms(sender: string, body: string): SmsParseResult | null {
  if (typeof body !== "string" || body.trim() === "") return null;

  const clean = collapse(body);
  const flat = flatten(clean);
  const smsSender = (sender ?? "").trim();

  const provider = classifySender(smsSender);
  if (provider === null) {
    return reject(null, "unknown_sender", smsSender.slice(0, 32) || null);
  }

  // Unambiguous non-payments first. These phrases cannot co-occur with a real
  // credit, unlike "retrait"/"transfert" which MTN staples onto genuine ones.
  for (let i = 0; i < HARD_REJECTS.length; i += 1) {
    if (HARD_REJECTS[i].re.test(flat)) {
      return reject(provider, HARD_REJECTS[i].reason);
    }
  }

  const parsed =
    provider === "mtn_momo"
      ? parseMtn(clean, smsSender || "MobileMoney")
      : parseOrange(clean, smsSender || "OrangeMoney");

  if (parsed.kind === "payment") return parsed;

  // No positive match: label the rejection as precisely as we can.
  if (parsed.rejectedReason === "unrecognised_format") {
    for (let i = 0; i < SOFT_HINTS.length; i += 1) {
      if (SOFT_HINTS[i].re.test(flat)) {
        return reject(provider, SOFT_HINTS[i].reason);
      }
    }
  }

  return parsed;
}
