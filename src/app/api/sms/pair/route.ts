import { createHmac } from "crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadForwarderOperators, type ForwarderOperator } from "@/lib/sms/operators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * "Connect a phone": the SMS forwarder app trades a one-time pairing code for
 * its settings, so the owner never types the server URL or the secret.
 *
 *   POST /api/sms/pair   (public, no session, no signature: the code IS the proof)
 *   {"code":"K7P2 9XQM","deviceId":"…","appVersion":"1.3.0"}
 *
 *   200 {"ok":true,"secret":"…","serverUrl":"https://…","operators":[…],"heartbeatMinutes":15}
 *   404 {"ok":false,"error":"invalid_code"}   unknown code (400 when missing or malformed)
 *   400 {"ok":false,"error":"expired"}        older than 10 minutes, or replaced by a newer code
 *   400 {"ok":false,"error":"used"}           already redeemed (by any phone)
 *   400 {"ok":false,"error":"bad_request"}    body is not JSON, or deviceId/appVersion are wrong
 *   429 {"ok":false,"error":"rate_limited"}   10 failed attempts from this address in 10 minutes
 *   503 {"ok":false,"error":"not_configured"} secret, service-role key or migration 0020 missing
 *   500 {"ok":false,"error":"server_error"}   database fault; the code was not used up
 *
 * Codes are made in Admin > Payments (admin_create_forwarder_pairing_code) and
 * redeemed by forwarder_redeem_pairing_code (migration 0020), which records
 * every attempt against a peppered hash of the client address. The secret is
 * returned only on success, nothing is cached, and nothing here is logged
 * except the database's own error message.
 */

const HEARTBEAT_MINUTES = 15;
const MAX_BODY_BYTES = 2048;

type PairError =
  | "invalid_code"
  | "expired"
  | "used"
  | "rate_limited"
  | "bad_request"
  | "not_configured"
  | "server_error";

const NO_STORE: Record<string, string> = {
  "Cache-Control": "no-store, max-age=0",
  Pragma: "no-cache",
};

const STATUS: Record<PairError, number> = {
  invalid_code: 404,
  expired: 400,
  used: 400,
  rate_limited: 429,
  bad_request: 400,
  not_configured: 503,
  server_error: 500,
};

function fail(error: PairError, status: number = STATUS[error]) {
  return NextResponse.json({ ok: false, error }, { status, headers: NO_STORE });
}

/** PostgREST: no function with these argument names (migration 0020 has not run). */
function isMissingFunction(error: { code?: string; message?: string } | null): boolean {
  return !!error && (error.code === "PGRST202" || /could not find the function/i.test(error.message ?? ""));
}

/**
 * Peppered hash of the caller's address, for the rate limit. The first
 * x-forwarded-for entry is the client as the host's proxy saw it; without one,
 * every caller shares the "unknown" bucket. The IP itself is never stored.
 */
function clientIpHash(request: Request, pepper: string): string {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  const ip = forwarded.split(",")[0].trim().slice(0, 64) || "unknown";
  return createHmac("sha256", pepper).update(`forwarder-pair:${ip}`, "utf8").digest("hex");
}

/**
 * The address the phone just reached, as the outside world sees it. Behind a
 * TLS-terminating proxy (any host but Vercel) request.url can say http://
 * while the phone used https://, and the app refuses a plain-http serverUrl,
 * so the proxy's x-forwarded-proto / x-forwarded-host win when present.
 */
function publicOrigin(request: Request): string {
  const url = new URL(request.url);
  const proto = (request.headers.get("x-forwarded-proto") ?? "").split(",")[0].trim().toLowerCase();
  const host = (request.headers.get("x-forwarded-host") ?? "").split(",")[0].trim();
  const protocol = proto === "https" || proto === "http" ? `${proto}:` : url.protocol;
  const authority = /^[A-Za-z0-9.-]+(:[0-9]{1,5})?$/.test(host) ? host : url.host;
  return `${protocol}//${authority}`;
}

export async function POST(request: Request) {
  const secret = process.env.SMS_FORWARDER_SECRET;
  const admin = createAdminClient();
  if (!secret || !admin) return fail("not_configured");

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return fail("bad_request");
  }
  if (rawBody.length > MAX_BODY_BYTES) return fail("bad_request");

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return fail("bad_request");
  }
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) return fail("bad_request");
  const body = payload as { code?: unknown; deviceId?: unknown; appVersion?: unknown };

  // The database normalises (upper case, no spaces or dashes); this only
  // keeps junk out of it.
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (code === "" || code.length > 32) return fail("invalid_code", 400);

  const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
  if (deviceId === "" || deviceId.length > 128) return fail("bad_request");

  const appVersion = body.appVersion;
  if (
    appVersion !== undefined &&
    appVersion !== null &&
    !(typeof appVersion === "string" && appVersion.length <= 64) &&
    !(typeof appVersion === "number" && Number.isFinite(appVersion))
  ) {
    return fail("bad_request");
  }

  const { data, error } = await admin.rpc("forwarder_redeem_pairing_code", {
    p_code: code,
    p_device_id: deviceId,
    p_ip_hash: clientIpHash(request, secret),
  });

  if (error) {
    if (isMissingFunction(error)) return fail("not_configured");
    console.error("[api/sms/pair] forwarder_redeem_pairing_code failed:", error.message);
    return fail("server_error");
  }

  const result = (data ?? {}) as { ok?: unknown; error?: unknown };
  if (result.ok !== true) {
    const reason = result.error;
    if (reason === "rate_limited" || reason === "expired" || reason === "used" || reason === "invalid_code") {
      return fail(reason);
    }
    return fail("invalid_code");
  }

  // Paired. The code is spent, so a failed operator read must not fail the
  // pairing: the first heartbeat reply brings the list.
  const operators: ForwarderOperator[] = (await loadForwarderOperators(admin)) ?? [];

  return NextResponse.json(
    {
      ok: true,
      secret,
      serverUrl: publicOrigin(request),
      operators,
      heartbeatMinutes: HEARTBEAT_MINUTES,
    },
    { headers: NO_STORE }
  );
}
