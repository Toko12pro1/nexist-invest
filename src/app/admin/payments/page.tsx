"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDateTime, statusColor } from "@/lib/utils";
import { formatPhone } from "@/lib/phone";
import { EmptyState, FilterTabs } from "../_components/ui";

/**
 * Admin > Payments — every Mobile Money SMS the owner's phone forwarded.
 *
 * The heartbeat strip at the top is the important part: if the phone stops
 * forwarding, deposits silently stop arriving, and nothing else in the app
 * would show it.
 */

type SmsPaymentRow = {
  id: string;
  provider: string;
  transaction_id: string;
  amount_cents: number;
  payer_msisdn: string | null;
  payer_name: string | null;
  occurred_at: string | null;
  received_at: string;
  status: string;
  matched_user_id: string | null;
  note: string | null;
  profiles: { phone: string | null; full_name: string | null } | null;
};

type HeartbeatRow = {
  device_id: string;
  last_seen_at: string;
  app_version: string | null;
  battery: number | null;
  queued_count: number | null;
};

/**
 * The phone sends a heartbeat every 15 minutes (Android's minimum, and
 * WorkManager may run it a little late), so a device is only stale once it
 * has missed two in a row.
 */
const STALE_MINUTES = 30;

const PROVIDER_LABEL: Record<string, string> = {
  mtn_momo: "MTN MoMo",
  orange_money: "Orange Money",
};

/** 'review' and 'unmatched' both mean "money in, nobody credited yet". */
function paymentBadge(status: string): string {
  if (status === "credited") return "badge-success";
  if (status === "review") return "badge-warning";
  if (status === "rejected") return "badge-danger";
  if (status === "unmatched") return "badge-neutral";
  return statusColor(status);
}

function minutesSince(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
}

function describeAge(minutes: number): string {
  if (minutes < 1) return "just now";
  if (minutes === 1) return "1 minute ago";
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours === 1) return "1 hour ago";
  if (hours < 24) return `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

export default function AdminPaymentsPage() {
  const [payments, setPayments] = useState<SmsPaymentRow[]>([]);
  const [devices, setDevices] = useState<HeartbeatRow[]>([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const supabase = createClient();

    let query = supabase
      .from("sms_payments")
      .select(
        "id, provider, transaction_id, amount_cents, payer_msisdn, payer_name, occurred_at, received_at, status, matched_user_id, note, profiles(phone, full_name)"
      )
      .order("received_at", { ascending: false })
      .limit(200);

    if (filter !== "all") query = query.eq("status", filter);

    const [paymentsResult, heartbeatResult] = await Promise.all([
      query,
      supabase
        .from("sms_device_heartbeats")
        .select("device_id, last_seen_at, app_version, battery, queued_count")
        .order("last_seen_at", { ascending: false })
        .limit(20),
    ]);

    setPayments((paymentsResult.data ?? []) as unknown as SmsPaymentRow[]);
    setDevices((heartbeatResult.data ?? []) as HeartbeatRow[]);
    setLoading(false);
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  // Newest first, so devices[0] is the phone that checked in most recently.
  const heartbeat: HeartbeatRow | null = devices[0] ?? null;
  const staleMinutes = heartbeat ? minutesSince(heartbeat.last_seen_at) : null;
  const forwarderHealthy = staleMinutes !== null && staleMinutes < STALE_MINUTES;
  const staleDevices = devices.filter(
    (device: HeartbeatRow) => minutesSince(device.last_seen_at) >= STALE_MINUTES
  );

  return (
    <div>
      <div className="page-header">
        <h1>Payments</h1>
        <p>Mobile Money payment SMS forwarded from the merchant phone.</p>
      </div>

      {/* Forwarder health */}
      <div
        className={`card mb-6 flex flex-wrap items-center justify-between gap-4 border ${
          forwarderHealthy ? "border-emerald-200 bg-emerald-50/60" : "border-red-200 bg-red-50/60"
        }`}
      >
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${
              forwarderHealthy ? "bg-emerald-600" : "bg-red-600"
            }`}
          />
          <div>
            <p className={`text-sm font-semibold ${forwarderHealthy ? "text-emerald-900" : "text-red-900"}`}>
              {staleMinutes === null
                ? "Forwarder has never checked in"
                : `Forwarder last seen ${describeAge(staleMinutes)}`}
            </p>
            <p className={`text-xs ${forwarderHealthy ? "text-emerald-800/80" : "text-red-800/80"}`}>
              {staleMinutes === null
                ? "No heartbeat received yet — deposits will not credit automatically."
                : forwarderHealthy
                  ? "Payments are being forwarded normally."
                  : `No heartbeat for over ${STALE_MINUTES} minutes — check the phone is on, charged and online.`}
            </p>
          </div>
        </div>

        {heartbeat && (
          <dl className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-metal-600">
            <div>
              <dt className="inline font-medium text-metal-500">Device: </dt>
              <dd className="inline font-mono">{heartbeat.device_id}</dd>
            </div>
            {heartbeat.app_version && (
              <div>
                <dt className="inline font-medium text-metal-500">App: </dt>
                <dd className="inline">{heartbeat.app_version}</dd>
              </div>
            )}
            {heartbeat.battery !== null && (
              <div>
                <dt className="inline font-medium text-metal-500">Battery: </dt>
                <dd className="inline">{heartbeat.battery}%</dd>
              </div>
            )}
            {heartbeat.queued_count !== null && (
              <div>
                <dt className="inline font-medium text-metal-500">Queued: </dt>
                <dd className="inline">{heartbeat.queued_count}</dd>
              </div>
            )}
          </dl>
        )}
      </div>

      {staleDevices.length > 0 && (
        <div className="card mb-6 border border-amber-200 bg-amber-50/60">
          <p className="text-sm font-semibold text-amber-900">
            Stale devices ({staleDevices.length}) — no heartbeat for over {STALE_MINUTES} minutes
          </p>
          <ul className="mt-2 space-y-1 text-xs text-amber-900/90">
            {staleDevices.map((device: HeartbeatRow) => (
              <li key={device.device_id} className="flex flex-wrap gap-x-4">
                <span className="font-mono">{device.device_id}</span>
                <span>last seen {describeAge(minutesSince(device.last_seen_at))}</span>
                {device.battery !== null && <span>battery {device.battery}%</span>}
                {device.queued_count !== null && <span>{device.queued_count} queued</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <FilterTabs
        options={["all", "unmatched", "review", "credited", "rejected"]}
        value={filter}
        onChange={setFilter}
      />

      {loading ? (
        <EmptyState>Loading payments…</EmptyState>
      ) : payments.length === 0 ? (
        <EmptyState>No payment SMS matching this filter.</EmptyState>
      ) : (
        <div className="card p-0! table-container">
          <table>
            <thead>
              <tr>
                <th>Received</th>
                <th>Provider</th>
                <th>Payer</th>
                <th className="text-right">Amount</th>
                <th>Transaction ID</th>
                <th>Status</th>
                <th>Credited to</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((payment: SmsPaymentRow) => (
                <tr key={payment.id}>
                  <td className="whitespace-nowrap text-metal-600">
                    {formatDateTime(payment.received_at)}
                  </td>
                  <td className="whitespace-nowrap">
                    {PROVIDER_LABEL[payment.provider] ?? payment.provider}
                  </td>
                  <td>
                    <div className="font-medium text-metal-900">{payment.payer_name || "—"}</div>
                    <div className="text-xs tabular-nums whitespace-nowrap text-metal-500">
                      {formatPhone(payment.payer_msisdn) || "—"}
                    </div>
                  </td>
                  <td className="text-right whitespace-nowrap tabular-nums font-semibold text-metal-900">
                    {formatMoney(payment.amount_cents)}
                  </td>
                  <td>
                    <span className="rounded bg-metal-50 px-1.5 py-0.5 font-mono text-xs text-metal-700 ring-1 ring-metal-100">
                      {payment.transaction_id}
                    </span>
                  </td>
                  <td>
                    <span className={`${paymentBadge(payment.status)} capitalize`}>{payment.status}</span>
                    {payment.note && <div className="mt-1 text-xs text-metal-500">{payment.note}</div>}
                  </td>
                  <td>
                    {payment.matched_user_id ? (
                      <>
                        <div className="font-medium text-metal-900">
                          {payment.profiles?.full_name || "—"}
                        </div>
                        <div className="text-xs tabular-nums whitespace-nowrap text-metal-500">
                          {formatPhone(payment.profiles?.phone) || "—"}
                        </div>
                      </>
                    ) : (
                      <span className="text-metal-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
