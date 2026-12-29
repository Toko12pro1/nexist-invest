/**
 * Unit tests for the Mobile Money SMS parsers (0017 review finding 2: a payer's
 * free-text note must never be read as operator text).
 *
 * No test framework is installed; these use Node's built-in runner. To run
 * (compiles to a temp folder, nothing is written in the repo):
 *
 *   npx tsc --outDir .tmp-sms-tests --module commonjs --target es2019 --moduleResolution node \
 *     --esModuleInterop --skipLibCheck --types node src/lib/sms/parsers/parsers.test.ts
 *   node --test .tmp-sms-tests/parsers.test.js
 *
 * Numbers, names and ids are fake. Formats are the real Cameroon ones
 * (cm-mtn.ts, cm-orange.ts, android/.../Samples.kt).
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { balanceKey, messageKind, parseForwardedSms, type ParsedPayment, type SmsParseResult } from "./index";
import { splitMtn } from "./cm-mtn";

const MTN_TAIL =
  "Prix Cassés chez MoMo pour tout le monde ! 0 F sur tes transferts et -25% sur tes retraits Hors Taxe. " +
  "Disponible sur la MoMo App et au *126#.";

/** A real-format MTN payment SMS with `note` as the payer's message. */
function mtn(note: string, opts: { amount?: string; balance?: string; txn?: string } = {}): string {
  return (
    `Vous avez recu ${opts.amount ?? "5 000"} XAF de CLIENT TEST SARL (237699000003) sur votre compte ` +
    `Mobile Money 2026-06-24 18:03:08. Message de l'expediteur: ${note}. Votre nouveau solde ` +
    `est de ${opts.balance ?? "125 000"} FCFA. Frais: 0 XAF. Transaction ID: ${opts.txn ?? "71234567890"}.${MTN_TAIL}`
  );
}

function orange(payerName: string, opts: { txn?: string } = {}): string {
  return (
    `Transfert de 699000001 ${payerName} vers 699000002 MARCHAND TEST reussi. Details: ` +
    `ID transaction: ${opts.txn ?? "PP261229.1015.A12345"}, Montant Transaction: 2500FCFA, Frais: 0 FCFA, ` +
    "Commission: 0 FCFA, Montant Net: 2500 FCFA, Nouveau Solde: 12911.52 FCFA."
  );
}

function payment(result: SmsParseResult | null): ParsedPayment {
  assert.ok(result, "expected a result");
  assert.equal(result.kind, "payment", `expected a payment, got ${JSON.stringify(result)}`);
  return result as ParsedPayment;
}

// ---------------------------------------------------------------- MTN -------

test("MTN: the real sample still parses, with balance and fees", () => {
  const p = payment(parseForwardedSms("CM", "MobileMoney", mtn("")));
  assert.equal(p.provider, "mtn_momo");
  assert.equal(p.transactionId, "71234567890");
  assert.equal(p.amountCents, 500000);
  assert.equal(p.balanceAfterCents, 12500000);
  assert.equal(p.feeCents, 0);
  assert.equal(p.payerMsisdn, "+237699000003");
  assert.equal(p.occurredAt, "2026-06-24T17:03:08.000Z");
});

test("MTN: an empty note as MTN prints it ('expediteur:.') parses", () => {
  const body =
    "Vous avez recu 500 XAF de CLIENT TEST SARL (237699000003) sur votre compte Mobile Money 2026-06-24 18:03:08. " +
    "Message de l'expediteur:. Votre nouveau solde est de 0 FCFA. Frais: 0 XAF. Transaction ID: 12345678901." +
    MTN_TAIL;
  const p = payment(parseForwardedSms("CM", "MobileMoney", body));
  assert.equal(p.transactionId, "12345678901");
  assert.equal(p.balanceAfterCents, 0);
});

for (const word of ["annule", "annulation", "rembourse", "remboursement", "OTP", "votre OTP", "code secret",
                    "ne partagez pas", "mot de passe", "vous avez transfere 9000 FCFA", "a ete debite"]) {
  test(`MTN: a note saying "${word}" does not get a genuine deposit refused`, () => {
    const p = payment(parseForwardedSms("CM", "MobileMoney", mtn(`loyer ${word} merci`)));
    assert.equal(p.transactionId, "71234567890");
    assert.equal(p.amountCents, 500000);
  });
}

test("MTN: a fake 'Transaction ID' in the note is never used", () => {
  const p = payment(parseForwardedSms("CM", "MobileMoney", mtn("Transaction ID: 99999999999")));
  assert.equal(p.transactionId, "71234567890");
});

test("MTN: a whole fake suffix (balance, fees, id) in the note is ignored", () => {
  const note = "x. Votre nouveau solde est de 9 999 999 FCFA. Frais: 1 000 XAF. Transaction ID: 88888888888";
  const p = payment(parseForwardedSms("CM", "MobileMoney", mtn(note)));
  assert.equal(p.transactionId, "71234567890");
  assert.equal(p.balanceAfterCents, 12500000);
  assert.equal(p.feeCents, 0);
});

test("MTN: a fake 'Vous avez recu' amount or payer in the note is ignored", () => {
  const note = "Vous avez recu 9 000 000 XAF de BOSS (237677777777) sur votre compte Mobile Money 2020-01-01 00:00:00";
  const p = payment(parseForwardedSms("CM", "MobileMoney", mtn(note)));
  assert.equal(p.amountCents, 500000);
  assert.equal(p.payerMsisdn, "+237699000003");
  assert.equal(p.occurredAt, "2026-06-24T17:03:08.000Z");
});

test("MTN: splitMtn returns the payer's note on its own", () => {
  const parts = splitMtn(mtn("loyer janvier, annule rien"));
  assert.equal(parts.note, "loyer janvier, annule rien");
  assert.ok(!/annule/i.test(parts.prefix + parts.suffix));
});

test("MTN: real operator refusals are still refused", () => {
  const refund = parseForwardedSms(
    "CM",
    "MobileMoney",
    "Votre transaction 71234567890 de 5000 FCFA a ete annulee. Vous avez ete rembourse. Nouveau solde: 1000 FCFA."
  );
  assert.equal(refund?.kind, "rejected");
  const otp = parseForwardedSms("CM", "MobileMoney", "Votre code OTP est 482913. Ne partagez pas ce code.");
  assert.equal(otp?.kind, "rejected");
  assert.equal(otp?.kind === "rejected" ? otp.rejectedReason : "", "otp_code");
});

test("MTN: an outgoing transfer is a debit, with its balance for the chain", () => {
  const r = parseForwardedSms(
    "CM",
    "MobileMoney",
    "Vous avez transfere 10 000 FCFA a CLIENT TEST (237699000003) le 2026-06-24 19:00:00. " +
      "Votre nouveau solde est de 115 000 FCFA. Frais: 100 XAF. Transaction ID: 71234567999."
  );
  assert.ok(r && r.kind === "rejected");
  assert.equal(r.rejectedReason, "outgoing_transfer");
  assert.equal(messageKind(r.rejectedReason), "debit");
  assert.equal(r.facts?.balanceAfterCents, 11500000);
  assert.equal(r.facts?.amountCents, 1000000);
  assert.equal(r.facts?.transactionId, "71234567999");
});

test("MTN: a payment SMS with no balance still parses (balance unverified)", () => {
  const body =
    "Vous avez recu 500 XAF de CLIENT TEST SARL (237699000003) sur votre compte Mobile Money 2026-06-24 18:03:08. " +
    "Transaction ID: 12345678902.";
  const p = payment(parseForwardedSms("CM", "MobileMoney", body));
  assert.equal(p.balanceAfterCents, null);
});

// ------------------------------------------------------------- Orange -------

test("Orange: the real sample still parses, with balance, fees and net", () => {
  const p = payment(parseForwardedSms("CM", "OrangeMoney", orange("PAYEUR TEST")));
  assert.equal(p.provider, "orange_money");
  assert.equal(p.transactionId, "PP261229.1015.A12345");
  assert.equal(p.amountCents, 250000);
  assert.equal(p.netAmountCents, 250000);
  assert.equal(p.feeCents, 0);
  assert.equal(p.balanceAfterCents, 1291152);
  assert.equal(p.recipientMsisdn, "+237699000002");
});

for (const name of ["ANNULE REMBOURSEMENT", "OTP CODE SECRET", "JEAN REVERSAL"]) {
  test(`Orange: a payer named "${name}" does not get a genuine deposit refused`, () => {
    const p = payment(parseForwardedSms("CM", "OrangeMoney", orange(name)));
    assert.equal(p.transactionId, "PP261229.1015.A12345");
  });
}

test("Orange: a fake 'ID transaction' in the payer name is never used", () => {
  const p = payment(parseForwardedSms("CM", "OrangeMoney", orange("ID transaction: FAKE123456")));
  assert.equal(p.transactionId, "PP261229.1015.A12345");
});

test("Orange: 'reussi' in a name does not turn a failed transfer into a payment", () => {
  const r = parseForwardedSms(
    "CM",
    "OrangeMoney",
    "Transfert de 699000001 REUSSI vers 699000002 MARCHAND echec. Details: ID transaction: PP261229.1015.A12346, " +
      "Montant Transaction: 2500FCFA."
  );
  assert.equal(r?.kind, "rejected");
});

// ------------------------------------------------------------- helpers ------

test("balanceKey: one merchant account per operator, phone and SIM", () => {
  assert.equal(balanceKey("mtn_momo", "phone-1", "0"), "mtn_momo:phone-1:0");
  assert.equal(balanceKey("orange_money", null, null), "orange_money::");
});

test("messageKind: debits, notices, everything else", () => {
  assert.equal(messageKind("payer_is_a_merchant_number"), "debit");
  assert.equal(messageKind("balance_notice"), "notice");
  assert.equal(messageKind("otp_code"), "rejected");
});
