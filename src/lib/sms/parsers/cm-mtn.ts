/**
 * MTN Mobile Money, Cameroon — provider code 'mtn_momo'.
 *
 * Real message format (numbers, names and ids replaced with fake ones):
 *
 *   "Vous avez recu 500 XAF de CLIENT TEST SARL (237699000003) sur
 *    votre compte Mobile Money 2026-06-24 18:03:08. Message de
 *    l'expediteur:. Votre nouveau solde est de 0 FCFA. Frais: 0 XAF.
 *    Transaction ID: 12345678901.Prix Cassés chez MoMo pour tout le monde !
 *    0 F sur tes transferts et -25% sur tes retraits Hors Taxe. ..."
 *
 * Traps the regexes are written around: MTN glues marketing straight onto the
 * transaction id with a full stop and no space ("12345678901.Prix Cassés…"),
 * and that marketing tail contains the words "transferts" and "retraits", so
 * rejection keywords must never be tested before a positive match has been
 * tried (see FRENCH_HARD_REJECTS for the few that are safe to test first).
 *
 * MTN never prints the recipient number ("sur votre compte Mobile Money"), so
 * the sender id is the only proof the message is genuine — see index.ts.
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

/** MTN prints "2026-06-24 18:03:08". */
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

  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? "00"}${CM_UTC_OFFSET}`;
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

/**
 * If MTN rotates its sender id, add the new one here (written as `senderKey()`
 * produces it: lower-case a-z0-9 only).
 */
export const cmMtn: OperatorParser = {
  provider: "mtn_momo",
  operator: "mtn_momo",
  senders: ["mobilemoney", "momo", "mtn", "mtnmomo", "mtnmobilemoney"],
  defaultSender: "MobileMoney",
  hardRejects: FRENCH_HARD_REJECTS,
  softHints: FRENCH_SOFT_HINTS,
  parse: parseMtn,
};
