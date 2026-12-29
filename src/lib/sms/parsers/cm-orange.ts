/**
 * Orange Money, Cameroon — provider code 'orange_money'.
 *
 * Real message format (numbers, names and ids replaced with fake ones):
 *
 *   "Transfert de 699000001 PAYEUR TEST vers 699000002 MARCHAND TEST reussi. Details:
 *    ID transaction: PP260101.1200.T00001, Montant Transaction: 500FCFA,
 *    Frais: 0 FCFA, Commission: 0 FCFA, Montant Net: 500 FCFA,
 *    Nouveau Solde: 911.52 FCFA."
 *
 * Trap: Orange writes "500FCFA" with no space. Orange prints both numbers, so
 * the server also checks the money landed ON one of the merchant numbers.
 *
 * The two names are the only text in this SMS that is not Orange's own, so
 * they are blanked out (`splitOrange`) before any rejection keyword is tested,
 * and every field (id, amounts, balance) is read from the "Details" part AFTER
 * the "Transfert de ... reussi" header: a name such as "ANNULE" or
 * "ID transaction: FAKE1" can neither reject a payment nor choose its id.
 */

import {
  FRENCH_HARD_REJECTS,
  FRENCH_SOFT_HINTS,
  emptyFacts,
  francsToCents,
  labelledAmountCents,
  newBalanceCents,
  normalizeTransactionId,
  printedFeeCents,
  reject,
  tidyName,
  toE164Msisdn,
  type OperatorFacts,
  type OperatorParser,
  type SmsParseResult,
} from "./shared";

/** Cameroon has no DST; local time in these SMS is UTC+01:00. */
const CM_UTC_OFFSET = "+01:00";

/** "Transfert de <payer> <NAME> vers <recipient> <NAME> reussi" — group 5 is what ended the header. */
const HEADER_RE =
  /transfert\s+de\s+(\+?\d{8,15})\s+(.*?)\s+vers\s+(\+?\d{8,15})\s*(.*?)\s*(\br[eé]ussi\b|\b[eé]chec\b|[.,]|$)/i;

export type OrangeParts = {
  header: RegExpExecArray | null;
  /** The SMS with both names blanked out. */
  operatorText: string;
  /** Everything after the header: where Orange prints the id, amounts and balance. The whole SMS when there is no header. */
  details: string;
};

export function splitOrange(clean: string): OrangeParts {
  const header = HEADER_RE.exec(clean);
  if (!header) return { header: null, operatorText: clean, details: clean };
  const end = header.index + header[0].length;
  return {
    header,
    operatorText: `${clean.slice(0, header.index)}Transfert de ${header[1]} vers ${header[3]} ${header[5]}${clean.slice(end)}`,
    details: clean.slice(end),
  };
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
  const iso = `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:00${CM_UTC_OFFSET}`;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

function orangeTransactionId(details: string): string | null {
  const idMatch = details.match(/id\s*(?:de\s*)?transaction\s*:?\s*([A-Za-z0-9][A-Za-z0-9._-]*)/i);
  const id = normalizeTransactionId(idMatch ? idMatch[1] : null);
  return id && id.length >= 6 ? id : null;
}

function parseOrange(clean: string, smsSender: string): SmsParseResult {
  const { header, operatorText, details } = splitOrange(clean);
  if (!header) return reject("orange_money", "unrecognised_format", null, orangeFacts(clean));

  // Orange's word, not a name's.
  if (!/\br[eé]ussi\b/i.test(operatorText)) {
    return reject("orange_money", "not_successful", null, orangeFacts(clean));
  }

  const payerMsisdn = toE164Msisdn(header[1]);
  const payerName = tidyName(header[2]);
  const recipientMsisdn = toE164Msisdn(header[3]);

  if (payerMsisdn && recipientMsisdn && payerMsisdn === recipientMsisdn) {
    return reject("orange_money", "self_transfer", payerMsisdn, orangeFacts(clean));
  }

  // "Montant Transaction: 500FCFA" — note the missing space before FCFA.
  const amountMatch = details.match(
    /montant\s+transaction\s*:?\s*([0-9][0-9\s.,]*?)\s*(?:fcfa|f\s*cfa|xaf)/i
  );
  if (!amountMatch) return reject("orange_money", "missing_amount", null, orangeFacts(clean));

  const amountCents = francsToCents(amountMatch[1]);
  if (amountCents === null) return reject("orange_money", "missing_amount", amountMatch[1], orangeFacts(clean));

  const netAmountCents = labelledAmountCents(details, String.raw`montant\s+net`);

  const transactionId = orangeTransactionId(details);
  if (!transactionId) return reject("orange_money", "missing_transaction_id", null, orangeFacts(clean));

  return {
    kind: "payment",
    provider: "orange_money",
    transactionId,
    amountCents,
    netAmountCents: netAmountCents === 0 ? null : netAmountCents,
    feeCents: printedFeeCents(details),
    balanceAfterCents: newBalanceCents(details),
    payerMsisdn,
    payerName,
    recipientMsisdn,
    occurredAt: orangeOccurredAt(transactionId),
    smsSender,
  };
}

/** Facts from an Orange SMS that is not a credit (only Orange's own labels are read). */
function orangeFacts(clean: string): OperatorFacts {
  const { details } = splitOrange(clean);
  const facts = emptyFacts();
  facts.transactionId = orangeTransactionId(details);
  const amount = details.match(/montant(?:\s+transaction)?\s*:?\s*([0-9][0-9\s.,]*?)\s*(?:fcfa|f\s*cfa|xaf)/i);
  facts.amountCents = amount ? francsToCents(amount[1]) : null;
  facts.feeCents = printedFeeCents(details);
  facts.balanceAfterCents = newBalanceCents(details);
  facts.occurredAt = facts.transactionId ? orangeOccurredAt(facts.transactionId) : null;
  return facts;
}

/**
 * If Orange rotates its sender id, add the new one here (written as
 * `senderKey()` produces it: lower-case a-z0-9 only).
 */
export const cmOrange: OperatorParser = {
  provider: "orange_money",
  operator: "orange_money",
  senders: ["orangemoney", "orange", "om", "orangemoneycm"],
  defaultSender: "OrangeMoney",
  hardRejects: FRENCH_HARD_REJECTS,
  softHints: FRENCH_SOFT_HINTS,
  operatorText: (clean: string) => splitOrange(clean).operatorText,
  facts: orangeFacts,
  parse: parseOrange,
};
