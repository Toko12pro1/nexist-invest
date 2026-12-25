import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyForwarderSignature } from "@/lib/sms/signature";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * "The forwarder is still alive." The Android app pings this every 15 minutes
 * with the same HMAC signature as /api/sms. Admin > Payments turns the last
 * ping into "Forwarder last seen X minutes ago", which is the only way the
 * owner would notice a phone that is off, out of credit or out of battery.
 */

type Heartbeat = {
  deviceId?: unknown;
  appVersion?: unknown;
  battery?: unknown;
  queuedCount?: unknown;
  note?: unknown;
};

function asInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === "string" && /^-?[0-9]+$/.test(value.trim())) return Number(value.trim());
  return null;
}

function asText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text === "" ? null : text.slice(0, max);
}

export async function POST(request: Request) {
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

  let payload: Heartbeat;
  try {
    payload = JSON.parse(rawBody) as Heartbeat;
  } catch {
    return NextResponse.json({ ok: true, handled: false, reason: "invalid_json" });
  }

  const deviceId = asText(payload.deviceId, 128);
  if (!deviceId) {
    return NextResponse.json({ ok: true, handled: false, reason: "missing_device_id" });
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ ok: false, error: "service_role_not_configured" }, { status: 503 });
  }

  const battery = asInt(payload.battery);
  const queued = asInt(payload.queuedCount);

  const { error } = await admin.rpc("sms_record_heartbeat", {
    p_device_id: deviceId,
    p_app_version: asText(payload.appVersion, 40),
    p_battery: battery !== null && battery >= 0 && battery <= 100 ? battery : null,
    p_queued_count: queued !== null && queued >= 0 ? queued : null,
    p_note: asText(payload.note, 200),
  });

  if (error) {
    console.error("[api/sms/heartbeat] sms_record_heartbeat failed:", error.message);
    return NextResponse.json({ ok: false, error: "heartbeat_failed" }, { status: 500 });
  }

  // The heartbeat is the only thing that runs on a schedule (every 15 min), so
  // it also moves payments nobody matched within 30 minutes to 'review'. A
  // failure here must not make the phone retry its heartbeat.
  const { error: flagError } = await admin.rpc("sms_flag_stale_payments", { p_minutes: 30 });
  if (flagError) {
    console.error("[api/sms/heartbeat] sms_flag_stale_payments failed:", flagError.message);
  }

  return NextResponse.json({ ok: true, handled: true });
}
