"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import qrcode from "qrcode-generator";
import { createClient } from "@/lib/supabase/client";

/**
 * Admin > Payments: "Connect a phone". Creates a one-time pairing code
 * (admin_create_forwarder_pairing_code, migration 0020) and shows it as text
 * and as a QR code for the Nexis SMS Forwarder app, which trades it at
 * POST /api/sms/pair for the server address and the shared secret.
 *
 * QR content, exactly: {"v":1,"url":"<this site's origin>","code":"<CODE>"}.
 * The code is shown here once and stored nowhere (the database keeps a hash).
 */

const CODE_MINUTES = 10;
/** While a code is on screen, reload the phone list this often. */
const REFRESH_MS = 10_000;

type Pairing = { code: string; deadline: number; qrValue: string };

/** Dark modules drawn as one SVG path, with the 4-module quiet zone. */
export function PairingQr({ value, size = 192 }: { value: string; size?: number }) {
  const { path, extent } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(value, "Byte");
    qr.make();
    const count = qr.getModuleCount();
    let d = "";
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (qr.isDark(row, col)) d += `M${col + 4} ${row + 4}h1v1h-1z`;
      }
    }
    return { path: d, extent: count + 8 };
  }, [value]);

  return (
    <svg
      role="img"
      aria-label="QR code to scan with the Nexis SMS Forwarder app"
      viewBox={`0 0 ${extent} ${extent}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className="block h-auto max-w-full"
    >
      <rect width={extent} height={extent} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}

/** "K7P29XQM" -> "K7P2 9XQM" */
function spaced(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)} ${code.slice(4)}` : code;
}

function countdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
}

export function ConnectPhoneCard({ onRefresh, children }: { onRefresh: () => void; children?: ReactNode }) {
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());

  const refreshRef = useRef(onRefresh);
  useEffect(() => {
    refreshRef.current = onRefresh;
  }, [onRefresh]);

  const remaining = pairing ? pairing.deadline - now : 0;
  const expired = pairing !== null && remaining <= 0;
  const live = pairing !== null && !expired;

  // Tick the countdown and keep the phone list fresh while a code is live.
  useEffect(() => {
    if (!live) return;
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    const refresh = window.setInterval(() => refreshRef.current(), REFRESH_MS);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(refresh);
    };
  }, [live]);

  async function createCode() {
    setBusy(true);
    setError("");
    const supabase = createClient();
    const { data, error: rpcError } = await supabase.rpc("admin_create_forwarder_pairing_code");
    setBusy(false);
    if (rpcError) {
      setError(
        /could not find the function/i.test(rpcError.message)
          ? "The database is not ready for pairing codes yet: run migration 0020_forwarder_pairing.sql in Supabase."
          : rpcError.message
      );
      return;
    }
    const result = (data ?? {}) as { code?: unknown; expires_at?: unknown };
    if (typeof result.code !== "string" || result.code === "") {
      setError("The server did not return a code. Try again.");
      return;
    }
    const received = Date.now();
    // Trust the server's expiry unless this computer's clock is clearly off.
    const serverMs = typeof result.expires_at === "string" ? new Date(result.expires_at).getTime() - received : NaN;
    const ttl = Number.isFinite(serverMs) && serverMs > 0 && serverMs <= (CODE_MINUTES + 1) * 60_000
      ? serverMs
      : CODE_MINUTES * 60_000;
    setNow(received);
    setPairing({
      code: result.code,
      deadline: received + ttl,
      qrValue: JSON.stringify({ v: 1, url: window.location.origin, code: result.code }),
    });
  }

  return (
    <section aria-labelledby="connect-phone-title" className="card mb-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-xl">
          <h2 id="connect-phone-title" className="scroll-mt-20 text-base font-semibold text-metal-900">
            Connect a phone
          </h2>
          <p className="mt-1 text-sm text-metal-500">
            The phone that receives the Mobile Money SMS forwards them to this site. Pair it with a one-time code:
            there is no address or password to type.
          </p>
        </div>
        <button
          type="button"
          onClick={createCode}
          disabled={busy}
          className="btn-primary text-sm py-2.5! px-4!"
        >
          {busy ? "Creating…" : live ? "Create a new code" : "Create pairing code"}
        </button>
      </div>

      {error && (
        <div role="alert" className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          Could not create a code: {error}
        </div>
      )}

      {pairing && (
        <div className="mt-5 grid gap-6 rounded-xl border border-metal-100 bg-metal-50 p-4 sm:grid-cols-[auto_1fr] sm:items-center">
          <div
            className={`justify-self-center rounded-lg bg-white p-2 ring-1 ring-metal-200 sm:justify-self-start ${
              expired ? "opacity-25" : ""
            }`}
          >
            <PairingQr value={pairing.qrValue} />
          </div>

          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-metal-500">Pairing code</p>
            <p
              className={`mt-1 font-mono text-3xl font-semibold tracking-[0.2em] sm:text-4xl ${
                expired ? "text-metal-400 line-through" : "text-metal-900"
              }`}
            >
              {spaced(pairing.code)}
            </p>
            <p className={`mt-2 text-sm font-medium tabular-nums ${expired ? "text-red-700" : "text-metal-700"}`}>
              {expired ? "This code has expired. Create a new one." : `Expires in ${countdown(remaining)}`}
            </p>
            <p className="sr-only" aria-live="polite">
              {expired ? "The pairing code has expired." : ""}
            </p>

            <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm text-metal-700">
              <li>Install the Nexis SMS Forwarder app on the phone that receives the Mobile Money SMS.</li>
              <li>Open it and tap Scan code (or type the code).</li>
              <li>Wait for the green tick.</li>
            </ol>
            <p className="mt-3 text-xs text-metal-500">
              A code works once, for {CODE_MINUTES} minutes. Creating a new code ends this one. The phone appears in
              the list below at its first check-in.
            </p>
          </div>
        </div>
      )}

      {children && <div className="mt-6">{children}</div>}
    </section>
  );
}
