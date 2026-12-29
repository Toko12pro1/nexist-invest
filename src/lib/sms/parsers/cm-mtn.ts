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
 * Three parts, and only two of them are MTN's:
 *   prefix  "Vous avez recu ... Message de l'expediteur:"           (MTN)
 *   note    whatever the PAYER typed with the transfer, here empty   (payer)
 *   suffix  "Votre nouveau solde ... Frais ... Transaction ID: ..."  (MTN)
 *           followed by MTN's marketing tail.
 * The payer can type anything in the note, including "annule", "OTP" or a
 * whole fake "Votre nouveau solde est de ... Transaction ID: 999". So the note
 * is cut out before any rule runs (`splitMtn`): the amount and payer come from
 * the prefix, the balance, fees and transaction id from the suffix, and the
 * rejection keywords are tested on prefix + suffix only. The suffix is found
 * from the END (MTN writes it after the note): the last "Transaction ID", then
 * MTN's fixed "Frais" / "nouveau solde" lines just before it.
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

/** "Message de l'expediteur:" — MTN's label for the payer's free-text note. */
const NOTE_LABEL_RE = /message\s+de\s+l\s*['’`´]?\s*exp[eé]diteur\s*:?/i;

const MONEY = String.raw`[0-9][0-9\s.,]*?\s*(?:xaf|fcfa|f\s*cfa)\b`;

/**
 * MTN's fixed lines that sit between the payer's note and the last
 * "Transaction ID", each anchored at the end of the text before it. Each is
 * cut at most once, so a note ending in a look-alike line stays in the note.
 */
const SUFFIX_LINES: readonly RegExp[] = [
  /[\s.,;:]*financial\s*$/i,
  new RegExp(String.raw`[\s.,;:]*financial\s*transaction\s*id\s*:?\s*[A-Za-z0-9]+[\s.,;]*$`, "i"),
  new RegExp(String.raw`[\s.,;:]*frais\s*:?\s*${MONEY}[\s.,;]*$`, "i"),
  new RegExp(String.raw`[\s.,;:]*(?:votre\s+)?nouveau\s+solde\s*(?:est\s+)?(?:de\s*)?:?\s*${MONEY}[\s.,;]*$`, "i"),
];

export type MtnParts = {
  /** MTN's opening ("Vous avez recu ..."), up to and including the note label. The whole SMS when there is no label. */
  prefix: string;
  /** What the payer typed; null when the SMS has no note label. */
  note: string | null;
  /** MTN's closing lines (balance, fees, transaction id) and marketing tail; "" when there is no label. */
  suffix: string;
};

/** Cut an MTN SMS into MTN's text and the payer's note (see the header comment). */
export function splitMtn(clean: string): MtnParts {
  const label = NOTE_LABEL_RE.exec(clean);
  if (!label) return { prefix: clean, note: null, suffix: "" };

  const labelEnd = label.index + label[0].length;
  const prefix = clean.slice(0, labelEnd);
  const rest = clean.slice(labelEnd);

  // MTN writes its transaction id after the note: the last one is MTN's.
  const idLabel = /transaction\s*id/gi;
  let lastId = -1;
  let match: RegExpExecArray | null;
  while ((match = idLabel.exec(rest)) !== null) lastId = match.index;

  // No transaction id after the label: everything there is unbounded payer
  // text. The parse then fails on the missing id, which is the safe outcome.
  if (lastId < 0) return { prefix, note: rest.trim(), suffix: "" };

  let head = rest.slice(0, lastId);
  const used: boolean[] = SUFFIX_LINES.map(() => false);
  for (let pass = 0; pass < SUFFIX_LINES.length; pass++) {
    let cut = false;
    SUFFIX_LINES.forEach((line: RegExp, i: number) => {
      if (used[i]) return;
      const m = line.exec(head);
      if (m) {
        head = head.slice(0, m.index);
        used[i] = true;
        cut = true;
      }
    });
    if (!cut) break;
  }

  return {
    prefix,
    note: head.replace(/^[\s.,;:]+|[\s.,;:]+$/g, ""),
    suffix: rest.slice(head.length),
  };
}

/** The SMS without the payer's note: what hard rejects and soft hints are tested on. */
function mtnOperatorText(clean: string): string {
  const parts = splitMtn(clean);
  return parts.note === null ? clean : `${parts.prefix} ${parts.suffix}`;
}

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
 * message carries both. Pass MTN's own text (the suffix), never the note.
 */
function mtnTransactionId(text: string): string | null {
  const re = /transaction\s*id\s*:?\s*([A-Za-z0-9]{6,24})/gi;
  let fallback: string | null = null;
  let match: RegExpExecArray | null;

  while ((match = re.exec(text)) !== null) {
    const before = text.slice(Math.max(0, match.index - 14), match.index);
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
  const parts = splitMtn(clean);
  // Where MTN prints the amount and payer, and where it prints the rest.
  const head = parts.note === null ? clean : parts.prefix;
  const tail = parts.note === null ? clean : parts.suffix;

  // "Vous avez recu 500 XAF de CLIENT TEST SARL (237699000003) ..."
  const withPayer = head.match(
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
    const amountOnly = head.match(
      /vous\s+avez\s+re[cç]u\s+([0-9][0-9\s.,]*?)\s*(?:xaf|fcfa|f\s*cfa)\b/i
    );
    if (!amountOnly) return reject("mtn_momo", "unrecognised_format", null, mtnFacts(clean));

    amountRaw = amountOnly[1];

    const inParens = head.match(/\(\s*(\+?\d{8,15})\s*\)/);
    const bare = head.match(/\bde\s+(?:la\s+part\s+de\s+)?(\+?237\d{9}|\d{9})\b/i);
    payerMsisdn = toE164Msisdn(inParens ? inParens[1] : bare ? bare[1] : null);

    const named = head.match(/\bde\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’.\- ]{1,60}?)\s*(?:\(|sur\s+votre|$)/i);
    payerName = tidyName(named ? named[1] : null);
  }

  const amountCents = francsToCents(amountRaw);
  if (amountCents === null) return reject("mtn_momo", "missing_amount", amountRaw, mtnFacts(clean));

  const transactionId = mtnTransactionId(tail);
  if (!transactionId) return reject("mtn_momo", "missing_transaction_id", null, mtnFacts(clean));

  return {
    kind: "payment",
    provider: "mtn_momo",
    transactionId,
    amountCents,
    netAmountCents: null,
    feeCents: printedFeeCents(tail),
    balanceAfterCents: newBalanceCents(tail),
    payerMsisdn,
    payerName,
    // MTN says "sur votre compte Mobile Money" without printing the number: the
    // SMS arrived on the owner's own handset, so the recipient is implicit.
    recipientMsisdn: null,
    occurredAt: mtnOccurredAt(head),
    smsSender,
  };
}

/**
 * Facts from an MTN SMS that is not a credit, so its balance keeps the chain
 * continuous. The amount is read only from MTN's own "Vous avez transfere /
 * envoye / paye / retire / recu <amount>" opening (the phrases FRENCH_HARD_REJECTS
 * already knows); anything else leaves it null.
 */
function mtnFacts(clean: string): OperatorFacts {
  const parts = splitMtn(clean);
  const head = parts.note === null ? clean : parts.prefix;
  const tail = parts.note === null ? clean : parts.suffix;
  const amount = head.match(
    /vous\s+avez\s+(?:transf[eé]r[eé]|envoy[eé]|pay[eé]|retir[eé]|re[cç]u)\s+([0-9][0-9\s.,]*?)\s*(?:xaf|fcfa|f\s*cfa)\b/i
  );
  return {
    transactionId: mtnTransactionId(tail),
    amountCents: amount ? francsToCents(amount[1]) : null,
    feeCents: printedFeeCents(tail),
    balanceAfterCents: newBalanceCents(tail),
    occurredAt: mtnOccurredAt(head),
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
  operatorText: mtnOperatorText,
  facts: mtnFacts,
  parse: parseMtn,
};
