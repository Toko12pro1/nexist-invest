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
 */

import {
  FRENCH_HARD_REJECTS,
  FRENCH_SOFT_HINTS,
  francsToCents,
  normalizeTransactionId,
  reject,
  tidyName,
  toE164Msisdn,
  type OperatorParser,
  type SmsParseResult,
} from "./shared";

/** Cameroon has no DST; local time in these SMS is UTC+01:00. */
const CM_UTC_OFFSET = "+01:00";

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
  parse: parseOrange,
};
