import { createHmac, timingSafeEqual } from "crypto";

/**
 * SERVER-ONLY. Shared HMAC check for the two endpoints the owner's Android SMS
 * forwarder talks to (/api/sms and /api/sms/heartbeat). Never import from a
 * client component — it reads `SMS_FORWARDER_SECRET`.
 *
 * The contract, as implemented by the Android app (android/.../Http.kt — the
 * app is the source of truth):
 *
 *   POST /api/sms
 *   x-nexis-timestamp: 1766268266         (unix seconds; ms also accepted)
 *   x-nexis-signature: <hex>              (optionally "sha256=<hex>")
 *   Content-Type: application/json
 *
 *   signature = HMAC_SHA256(
 *     key     = SMS_FORWARDER_SECRET,
 *     message = "<x-nexis-timestamp>." + <raw request body, byte for byte>
 *   ) as lowercase hex
 *
 * The timestamp is signed and must be within ±5 minutes of server time, so a
 * captured request cannot be replayed later. Credits are also idempotent on
 * (provider, transaction_id) in `sms_record_payment`.
 */

const MAX_SKEW_MS = 5 * 60 * 1000;

export type SignatureCheck =
  | { ok: true }
  | { ok: false; status: number; error: string };

export function verifyForwarderSignature(
  rawBody: string,
  timestampHeader: string | null,
  signatureHeader: string | null
): SignatureCheck {
  const secret = process.env.SMS_FORWARDER_SECRET;

  // Not configured yet: a genuine server fault, so the phone should retry later
  // rather than drop the payment.
  if (!secret) return { ok: false, status: 503, error: "forwarder_not_configured" };

  if (!timestampHeader || !signatureHeader) {
    return { ok: false, status: 401, error: "missing_signature" };
  }

  if (!/^[0-9]{1,20}$/.test(timestampHeader.trim())) {
    return { ok: false, status: 401, error: "bad_timestamp" };
  }

  const value = Number(timestampHeader.trim());
  if (!Number.isFinite(value) || value <= 0) {
    return { ok: false, status: 401, error: "bad_timestamp" };
  }

  // Accept seconds or milliseconds; anything below ~1e11 is seconds.
  const sentAtMs = value < 1e11 ? value * 1000 : value;
  if (Math.abs(Date.now() - sentAtMs) > MAX_SKEW_MS) {
    return { ok: false, status: 401, error: "stale_timestamp" };
  }

  const expected = createHmac("sha256", secret)
    .update(`${timestampHeader.trim()}.${rawBody}`, "utf8")
    .digest("hex");

  const provided = signatureHeader.trim().toLowerCase().replace(/^sha256=/, "");

  // Compare the hex *text* so a malformed signature can never shorten the
  // buffer and make timingSafeEqual throw.
  if (provided.length !== expected.length) {
    return { ok: false, status: 401, error: "bad_signature" };
  }

  const same = timingSafeEqual(Buffer.from(provided, "utf8"), Buffer.from(expected, "utf8"));
  if (!same) return { ok: false, status: 401, error: "bad_signature" };

  return { ok: true };
}

/**
 * OPTIONAL extra allowlist of merchant numbers, E.164, from env. The real list
 * is payment_methods.account_number (see merchants.ts); when this is set, a
 * printed recipient must be in both. Bare 8-9 digit entries are read as +237.
 */
export function merchantMsisdns(): string[] {
  return (process.env.MERCHANT_MSISDNS ?? "")
    .split(",")
    .map((entry: string) => entry.trim())
    .filter((entry: string) => entry !== "")
    .map((entry: string) => {
      const digits = entry.replace(/\D/g, "");
      if (digits === "") return "";
      if (digits.length === 8 || digits.length === 9) return `+237${digits}`;
      return `+${digits.replace(/^00/, "")}`;
    })
    .filter((entry: string) => entry !== "");
}
