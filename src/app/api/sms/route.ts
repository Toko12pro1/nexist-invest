import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseMobileMoneySms } from "@/lib/sms/parse";
import { merchantMsisdns, verifyForwarderSignature } from "@/lib/sms/signature";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The owner's Android SMS forwarder POSTs every MTN MoMo / Orange Money
 * notification here, HMAC-signed (see src/lib/sms/signature.ts for the exact
 * contract the app must implement).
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

  const sender = typeof payload.sender === "string" ? payload.sender : "";
  const body = typeof payload.body === "string" ? payload.body : "";
  if (body.trim() === "") return ignored("empty_body");

  const parsed = parseMobileMoneySms(sender, body);
  if (parsed === null) return ignored("empty_body");
  if (parsed.kind === "rejected") {
    // Refunds, OTP codes, outgoing transfers, marketing… never credited.
    return ignored(parsed.rejectedReason);
  }

  const merchants = merchantMsisdns();
  if (merchants.length === 0) {
    // Without the owner's own numbers we cannot tell incoming money from
    // outgoing, so refuse to guess — and make the phone retry once it's set.
    return NextResponse.json(
      { ok: false, error: "merchant_numbers_not_configured" },
      { status: 503 }
    );
  }

  // Orange prints both numbers, so money must have landed ON one of ours.
  if (parsed.recipientMsisdn !== null && merchants.indexOf(parsed.recipientMsisdn) < 0) {
    return ignored("recipient_not_a_merchant_number");
  }

  // …and it must not have come FROM one of ours: that would be the owner
  // sending money out, which the SMS phrases exactly like money coming in.
  if (parsed.payerMsisdn !== null && merchants.indexOf(parsed.payerMsisdn) >= 0) {
    return ignored("payer_is_a_merchant_number");
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ ok: false, error: "service_role_not_configured" }, { status: 503 });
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
