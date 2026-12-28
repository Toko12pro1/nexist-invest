import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  countryFromPayload,
  getCountrySmsConfig,
  parseForwardedSms,
  type ParsedPayment,
} from "@/lib/sms/parsers";
import { checkMerchant, loadPaymentMethods } from "@/lib/sms/merchants";
import { merchantMsisdns, verifyForwarderSignature } from "@/lib/sms/signature";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The owner's Android SMS forwarder POSTs every Mobile Money notification here,
 * HMAC-signed (see src/lib/sms/signature.ts for the exact contract the app must
 * implement).
 *
 * Body: {"deviceId","sender","body","receivedAt","simSlot"?,"country"?,"test"?}
 * `country` is the ISO2 of the SIM that received the SMS (APK 1.2.0+); when it
 * is missing the SMS is treated as Cameroonian, so older APKs keep working.
 * `test: true` (the app's "Send test" button, APK 1.2.1+) is a dry run: the SMS
 * is parsed and checked against the merchant numbers, and the answer says what
 * would happen, but NOTHING is recorded or credited. The transaction ids of the
 * app's built-in samples are never recorded either, so a test sent by an older
 * APK cannot become a payment somebody could claim.
 * Parsers come from the registry in src/lib/sms/parsers; merchant numbers from
 * payment_methods (src/lib/sms/merchants.ts).
 *
 * Status codes are a contract with the phone's retry queue:
 *   200  handled — stop retrying (credited, duplicate, or deliberately ignored)
 *   401  bad or stale signature — stop retrying, the secret is wrong
 *   503 / 500  genuine server fault — KEEP retrying, no payment is lost
 *
 * Nothing here logs the message body or any secret.
 */

type ForwardedSms = {
  sender?: unknown;
  body?: unknown;
  deviceId?: unknown;
  country?: unknown;
  test?: unknown;
};

/**
 * Transaction ids of the sample SMS built into the forwarder app
 * (android/.../Samples.kt), normalised like the parsers do. Never a real payment.
 */
const SAMPLE_TRANSACTION_IDS: readonly string[] = ["12345678901", "PP260101.1200.T00001"];

function isSampleTransaction(transactionId: string): boolean {
  const normalised = transactionId.replace(/\s+/g, "").toUpperCase();
  return SAMPLE_TRANSACTION_IDS.indexOf(normalised) >= 0;
}

function ignored(reason: string) {
  return NextResponse.json({ ok: true, handled: false, reason });
}

/** Answer to a "Send test" dry run: what would have happened, nothing stored. */
function testResult(result: string, parsed?: ParsedPayment) {
  return NextResponse.json({
    ok: true,
    handled: false,
    test: true,
    result,
    ...(parsed
      ? { provider: parsed.provider, transactionId: parsed.transactionId, amountCents: parsed.amountCents }
      : {}),
  });
}

export async function POST(request: Request) {
  // Read the body exactly once, as text, because the signature covers the raw
  // bytes. Parsing it first would make the check meaningless.
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json({ ok: false, error: "unreadable_body" }, { status: 400 });
  }

  const check = verifyForwarderSignature(
    rawBody,
    request.headers.get("x-nexis-timestamp"),
    request.headers.get("x-nexis-signature")
  );
  if (!check.ok) {
    return NextResponse.json({ ok: false, error: check.error }, { status: check.status });
  }

  let payload: ForwardedSms;
  try {
    payload = JSON.parse(rawBody) as ForwardedSms;
  } catch {
    // The phone's own bug — retrying will not fix it.
    return ignored("invalid_json");
  }
  if (payload === null || typeof payload !== "object") return ignored("invalid_json");

  const sender = typeof payload.sender === "string" ? payload.sender : "";
  const body = typeof payload.body === "string" ? payload.body : "";
  // Only a literal true: anything else is a real SMS.
  const isTest = payload.test === true;
  if (body.trim() === "") return isTest ? testResult("empty_body") : ignored("empty_body");

  const country = countryFromPayload(payload.country);
  if (country === null) return isTest ? testResult("invalid_country") : ignored("invalid_country");

  const parsed = parseForwardedSms(country, sender, body);
  if (parsed === null) return isTest ? testResult("empty_body") : ignored("empty_body");
  if (parsed.kind === "rejected") {
    // Unsupported country, unknown sender, refunds, OTP codes, outgoing
    // transfers, marketing… never credited.
    return isTest ? testResult(parsed.rejectedReason) : ignored(parsed.rejectedReason);
  }

  const config = getCountrySmsConfig(country);
  if (config === null) return isTest ? testResult("unsupported_country") : ignored("unsupported_country");

  // The app's sample text sent as a real SMS (APK 1.2.0 and older had no test flag).
  if (!isTest && isSampleTransaction(parsed.transactionId)) return ignored("sample_transaction_id");

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ ok: false, error: "service_role_not_configured" }, { status: 503 });
  }

  const methods = await loadPaymentMethods(admin);
  if (methods === null) {
    return NextResponse.json({ ok: false, error: "merchant_numbers_unavailable" }, { status: 503 });
  }

  const merchant = checkMerchant({
    parsed,
    country,
    toE164: (value: string) => config.toE164(value),
    methods,
    envAllowlist: merchantMsisdns(),
  });
  if (!merchant.ok) {
    // A test is answered at once: nothing is queued on the phone for it.
    if (isTest) return testResult(merchant.reason, parsed);
    if (merchant.retry) {
      return NextResponse.json({ ok: false, error: merchant.reason }, { status: 503 });
    }
    return ignored(merchant.reason);
  }

  // Dry run: everything checked, nothing recorded.
  if (isTest) return testResult("would_record", parsed);

  const { data, error } = await admin.rpc("sms_record_payment", {
    p_provider: parsed.provider,
    p_transaction_id: parsed.transactionId,
    p_amount_cents: parsed.amountCents,
    p_payer_msisdn: parsed.payerMsisdn,
    p_payer_name: parsed.payerName,
    p_recipient_msisdn: parsed.recipientMsisdn,
    p_occurred_at: parsed.occurredAt,
    p_raw_body: body,
    p_sms_sender: parsed.smsSender,
  });

  if (error) {
    // Log the database's own message only — never the SMS body or the secret.
    console.error("[api/sms] sms_record_payment failed:", error.message);
    return NextResponse.json({ ok: false, error: "record_failed" }, { status: 500 });
  }

  const result = (data ?? {}) as { status?: string };

  // Deliberately terse: the phone has no business knowing who was credited.
  return NextResponse.json({ ok: true, handled: true, status: result.status ?? "unknown" });
}
