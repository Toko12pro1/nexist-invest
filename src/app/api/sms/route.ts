import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { countryFromPayload, getCountrySmsConfig, parseForwardedSms } from "@/lib/sms/parsers";
import { checkMerchant, loadPaymentMethods } from "@/lib/sms/merchants";
import { merchantMsisdns, verifyForwarderSignature } from "@/lib/sms/signature";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The owner's Android SMS forwarder POSTs every Mobile Money notification here,
 * HMAC-signed (see src/lib/sms/signature.ts for the exact contract the app must
 * implement).
 *
 * Body: {"deviceId","sender","body","receivedAt","simSlot"?,"country"?}
 * `country` is the ISO2 of the SIM that received the SMS (APK 1.2.0+); when it
 * is missing the SMS is treated as Cameroonian, so older APKs keep working.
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
};

function ignored(reason: string) {
  return NextResponse.json({ ok: true, handled: false, reason });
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
  if (body.trim() === "") return ignored("empty_body");

  const country = countryFromPayload(payload.country);
  if (country === null) return ignored("invalid_country");

  const parsed = parseForwardedSms(country, sender, body);
  if (parsed === null) return ignored("empty_body");
  if (parsed.kind === "rejected") {
    // Unsupported country, unknown sender, refunds, OTP codes, outgoing
    // transfers, marketing… never credited.
    return ignored(parsed.rejectedReason);
  }

  const config = getCountrySmsConfig(country);
  if (config === null) return ignored("unsupported_country");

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
    if (merchant.retry) {
      return NextResponse.json({ ok: false, error: merchant.reason }, { status: 503 });
    }
    return ignored(merchant.reason);
  }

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
