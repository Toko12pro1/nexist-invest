"use client";

import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDateTime, statusColor } from "@/lib/utils";
import { DEFAULT_COUNTRY, formatPhone, toE164 } from "@/lib/phone";
import { EmptyState, FieldHint, FilterTabs, rowBtn } from "../_components/ui";

/**
 * Admin > Payments — every Mobile Money SMS the owner's phone forwarded.
 *
 * The heartbeat strip at the top is the important part: if the phone stops
 * forwarding, deposits silently stop arriving, and nothing else in the app
 * would show it.
 *
 * Payments still waiting for an owner ('unmatched' / 'review') can be credited
 * to an account by hand (admin_credit_sms_payment) or rejected
 * (admin_reject_sms_payment). Payments above the automatic credit limit
 * (Settings) are held here: only an admin can credit them (0012).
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
  requires_admin: boolean | null;
  profiles: { phone: string | null; full_name: string | null } | null;
};

type HeartbeatRow = {
  device_id: string;
  last_seen_at: string;
  app_version: string | null;
  battery: number | null;
  queued_count: number | null;
};

type ClaimRow = {
  transaction_id: string;
  user_id: string;
  status: string;
  created_at: string;
  profiles: { phone: string | null; full_name: string | null } | null;
};

type AccountRow = { id: string; phone: string | null; full_name: string | null; frozen: boolean };

type Candidate = {
  userId: string;
  name: string | null;
  phone: string | null;
  /** Why this account is offered. */
  source: "payer" | "claim" | "lookup";
  detail?: string;
};

type Dialog =
  | { kind: "credit"; payment: SmsPaymentRow }
  | { kind: "reject"; payment: SmsPaymentRow };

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

function isWaiting(payment: SmsPaymentRow): boolean {
  return payment.status === "unmatched" || payment.status === "review";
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

/** "+225 07…" as typed, or a Cameroonian local number, to E.164. */
function lookupNumber(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.startsWith("+") || trimmed.startsWith("00")) {
    const digits = trimmed.replace(/\D/g, "").replace(/^00/, "");
    return /^\d{8,15}$/.test(digits) ? `+${digits}` : null;
  }
  return toE164(DEFAULT_COUNTRY.dial, trimmed);
}

export default function AdminPaymentsPage() {
  const [payments, setPayments] = useState<SmsPaymentRow[]>([]);
  const [devices, setDevices] = useState<HeartbeatRow[]>([]);
  const [claims, setClaims] = useState<ClaimRow[]>([]);
  const [payerAccounts, setPayerAccounts] = useState<AccountRow[]>([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [lookup, setLookup] = useState("");
  const [lookupResult, setLookupResult] = useState<AccountRow | null>(null);
  const [lookupError, setLookupError] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const supabase = createClient();

    let query = supabase
      .from("sms_payments")
      .select(
        "id, provider, transaction_id, amount_cents, payer_msisdn, payer_name, occurred_at, received_at, status, matched_user_id, note, requires_admin, profiles(phone, full_name)"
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

    const rows = (paymentsResult.data ?? []) as unknown as SmsPaymentRow[];
    setLoadError(paymentsResult.error ? paymentsResult.error.message : "");
    setPayments(rows);
    setDevices((heartbeatResult.data ?? []) as HeartbeatRow[]);

    // Who could this waiting money belong to? The account registered on the
    // payer number, and anyone who typed the transaction id.
    const waiting = rows.filter(isWaiting);
    const txnIds = Array.from(new Set(waiting.map((p: SmsPaymentRow) => p.transaction_id)));
    const payerNumbers = Array.from(
      new Set(waiting.map((p: SmsPaymentRow) => p.payer_msisdn).filter((n: string | null): n is string => !!n))
    );

    const [claimsResult, accountsResult] = await Promise.all([
      txnIds.length > 0
        ? supabase
            .from("sms_claims")
            .select("transaction_id, user_id, status, created_at, profiles(phone, full_name)")
            .in("transaction_id", txnIds)
            .order("created_at", { ascending: true })
        : Promise.resolve({ data: [] as unknown[], error: null }),
      payerNumbers.length > 0
        ? supabase.from("profiles").select("id, phone, full_name, frozen").in("phone", payerNumbers)
        : Promise.resolve({ data: [] as unknown[], error: null }),
    ]);

    setClaims((claimsResult.data ?? []) as unknown as ClaimRow[]);
    setPayerAccounts((accountsResult.data ?? []) as unknown as AccountRow[]);
    setLoading(false);
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!dialog) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) setDialog(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog, busy]);

  function payerAccount(payment: SmsPaymentRow): AccountRow | null {
    if (!payment.payer_msisdn) return null;
    return payerAccounts.find((a: AccountRow) => a.phone === payment.payer_msisdn) ?? null;
  }

  function claimsFor(payment: SmsPaymentRow): ClaimRow[] {
    return claims.filter((c: ClaimRow) => c.transaction_id === payment.transaction_id);
  }

  function candidatesFor(payment: SmsPaymentRow): Candidate[] {
    const out: Candidate[] = [];
    const owner = payerAccount(payment);
    if (owner) {
      out.push({
        userId: owner.id,
        name: owner.full_name,
        phone: owner.phone,
        source: "payer",
        detail: owner.frozen ? "Paid from this account's registered number · account frozen" : "Paid from this account's registered number",
      });
    }
    for (const claim of claimsFor(payment)) {
      if (out.some((c: Candidate) => c.userId === claim.user_id)) continue;
      out.push({
        userId: claim.user_id,
        name: claim.profiles?.full_name ?? null,
        phone: claim.profiles?.phone ?? null,
        source: "claim",
        detail: `Typed this transaction ID ${formatDateTime(claim.created_at)} (${claim.status})`,
      });
    }
    return out;
  }

  function openCredit(payment: SmsPaymentRow) {
    const candidates = candidatesFor(payment);
    setDialog({ kind: "credit", payment });
    setSelected(candidates.length > 0 ? candidates[0].userId : null);
    setLookup("");
    setLookupResult(null);
    setLookupError("");
    setReason("");
    setDialogError("");
  }

  function openReject(payment: SmsPaymentRow) {
    setDialog({ kind: "reject", payment });
    setReason("");
    setDialogError("");
  }

  async function findAccount() {
    setLookupError("");
    setLookupResult(null);
    const e164 = lookupNumber(lookup);
    if (!e164) {
      setLookupError("Enter the account's phone number, e.g. 6 90 00 00 01 or +225 07 00 00 00 01.");
      return;
    }
    const supabase = createClient();
    const { data, error } = await supabase
      .from("profiles")
      .select("id, phone, full_name, frozen")
      .eq("phone", e164)
      .maybeSingle();
    if (error) {
      setLookupError(error.message);
      return;
    }
    if (!data) {
      setLookupError(`No account uses ${formatPhone(e164)}.`);
      return;
    }
    const account = data as AccountRow;
    setLookupResult(account);
    setSelected(account.id);
  }

  async function confirmCredit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!dialog || dialog.kind !== "credit") return;
    if (!selected) {
      setDialogError("Choose the account to credit.");
      return;
    }
    setBusy(true);
    setDialogError("");
    const supabase = createClient();
    const { error } = await supabase.rpc("admin_credit_sms_payment", {
      p_payment_id: dialog.payment.id,
      p_user_id: selected,
      p_reason: reason.trim() || null,
    });
    setBusy(false);
    if (error) {
      setDialogError(error.message);
      return;
    }
    setNotice(`Credited ${formatMoney(dialog.payment.amount_cents)} (transaction ${dialog.payment.transaction_id}).`);
    setDialog(null);
    load();
  }

  async function confirmReject(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!dialog || dialog.kind !== "reject") return;
    if (reason.trim() === "") {
      setDialogError("Give a reason, e.g. \"Not on the operator statement\".");
      return;
    }
    setBusy(true);
    setDialogError("");
    const supabase = createClient();
    const { error } = await supabase.rpc("admin_reject_sms_payment", {
      p_payment_id: dialog.payment.id,
      p_reason: reason.trim(),
    });
    setBusy(false);
    if (error) {
      setDialogError(error.message);
      return;
    }
    setNotice(`Rejected transaction ${dialog.payment.transaction_id}. Nobody can claim it now.`);
    setDialog(null);
    load();
  }

  // Newest first, so devices[0] is the phone that checked in most recently.
  const heartbeat: HeartbeatRow | null = devices[0] ?? null;
  const staleMinutes = heartbeat ? minutesSince(heartbeat.last_seen_at) : null;
  const forwarderHealthy = staleMinutes !== null && staleMinutes < STALE_MINUTES;
  const staleDevices = devices.filter(
    (device: HeartbeatRow) => minutesSince(device.last_seen_at) >= STALE_MINUTES
  );
  const held = payments.filter((p: SmsPaymentRow) => isWaiting(p) && p.requires_admin);

  const dialogCandidates = dialog && dialog.kind === "credit" ? candidatesFor(dialog.payment) : [];
  const dialogOwner = dialog && dialog.kind === "credit" ? payerAccount(dialog.payment) : null;
  const allCandidates: Candidate[] =
    lookupResult && !dialogCandidates.some((c: Candidate) => c.userId === lookupResult.id)
      ? [
          ...dialogCandidates,
          {
            userId: lookupResult.id,
            name: lookupResult.full_name,
            phone: lookupResult.phone,
            source: "lookup",
            detail: lookupResult.frozen ? "Found by phone number · account frozen" : "Found by phone number",
          },
        ]
      : dialogCandidates;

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

      {held.length > 0 && (
        <div role="status" className="card mb-6 border border-amber-200 bg-amber-50/60">
          <p className="text-sm font-semibold text-amber-900">
            {held.length === 1 ? "1 payment is" : `${held.length} payments are`} above the automatic credit limit
          </p>
          <p className="mt-1 text-xs text-amber-900/90">
            Check each one on the operator account (statement or app) before crediting it. A payment SMS can be
            faked; a payment that is not on the statement should be rejected.
          </p>
        </div>
      )}

      {notice && (
        <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </div>
      )}

      <FilterTabs
        options={["all", "unmatched", "review", "credited", "rejected"]}
        value={filter}
        onChange={(value: string) => {
          setNotice("");
          setFilter(value);
        }}
      />

      {loadError && (
        <div role="alert" className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          Could not load payments: {loadError}
        </div>
      )}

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
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((payment: SmsPaymentRow) => {
                const waiting = isWaiting(payment);
                const owner = waiting ? payerAccount(payment) : null;
                const claimCount = waiting ? claimsFor(payment).length : 0;
                return (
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
                      {owner && (
                        <div className="text-xs text-metal-500">Registered: {owner.full_name || "account"}</div>
                      )}
                    </td>
                    <td className="text-right whitespace-nowrap tabular-nums font-semibold text-metal-900">
                      {formatMoney(payment.amount_cents)}
                    </td>
                    <td>
                      <span className="rounded bg-metal-50 px-1.5 py-0.5 font-mono text-xs text-metal-700 ring-1 ring-metal-100">
                        {payment.transaction_id}
                      </span>
                      {claimCount > 0 && (
                        <div className="mt-1 text-xs text-metal-500">
                          {claimCount === 1 ? "1 claim" : `${claimCount} claims`}
                        </div>
                      )}
                    </td>
                    <td>
                      <span className={`${paymentBadge(payment.status)} capitalize`}>{payment.status}</span>
                      {waiting && payment.requires_admin && (
                        <div className="mt-1 text-xs font-medium text-amber-800">Above limit: admin only</div>
                      )}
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
                    <td className="text-right">
                      {waiting ? (
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openCredit(payment)}
                            className={rowBtn("approve")}
                            aria-label={`Credit transaction ${payment.transaction_id}`}
                          >
                            Credit…
                          </button>
                          <button
                            type="button"
                            onClick={() => openReject(payment)}
                            className={rowBtn("danger")}
                            aria-label={`Reject transaction ${payment.transaction_id}`}
                          >
                            Reject…
                          </button>
                        </div>
                      ) : (
                        <span className="text-metal-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {dialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-metal-900/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="payment-dialog-title"
            className="card w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl"
          >
            <h2 id="payment-dialog-title" className="text-base font-semibold text-metal-900">
              {dialog.kind === "credit" ? "Credit" : "Reject"} {formatMoney(dialog.payment.amount_cents)} ·{" "}
              <span className="font-mono text-sm">{dialog.payment.transaction_id}</span>
            </h2>
            <p className="mt-1 text-sm text-metal-600">
              {PROVIDER_LABEL[dialog.payment.provider] ?? dialog.payment.provider} from{" "}
              {dialog.payment.payer_name || "unknown payer"}
              {dialog.payment.payer_msisdn ? ` (${formatPhone(dialog.payment.payer_msisdn)})` : ""}, received{" "}
              {formatDateTime(dialog.payment.received_at)}.
            </p>

            {dialog.kind === "credit" ? (
              <form onSubmit={confirmCredit} className="mt-4 space-y-4" noValidate>
                <p className="text-sm text-metal-700">
                  First check that this money is really on the operator account. Then choose who receives it.
                </p>

                <fieldset>
                  <legend className="label">Account to credit</legend>
                  {allCandidates.length === 0 ? (
                    <p className="text-sm text-metal-500">
                      Nobody has claimed it and the payer number is not registered. Find the account by phone number.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {allCandidates.map((c: Candidate) => (
                        <label
                          key={c.userId}
                          className="flex cursor-pointer items-start gap-3 rounded-xl border border-metal-100 bg-metal-50 px-3 py-2.5"
                        >
                          <input
                            type="radio"
                            name="credit-account"
                            className="mt-1"
                            checked={selected === c.userId}
                            onChange={() => setSelected(c.userId)}
                            disabled={busy}
                          />
                          <span className="min-w-0">
                            <span className="block text-sm font-medium text-metal-900">
                              {c.name || "—"}{" "}
                              <span className="tabular-nums text-metal-500">{formatPhone(c.phone)}</span>
                            </span>
                            {c.detail && <span className="block text-xs text-metal-500">{c.detail}</span>}
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                </fieldset>

                <div>
                  <label htmlFor="credit-lookup" className="label">Another account (phone number)</label>
                  <div className="flex gap-2">
                    <input
                      id="credit-lookup"
                      type="tel"
                      inputMode="tel"
                      autoComplete="off"
                      value={lookup}
                      onChange={(e: ChangeEvent<HTMLInputElement>) => {
                        setLookup(e.target.value);
                        setLookupError("");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          findAccount();
                        }
                      }}
                      className="input-field text-sm tabular-nums"
                      placeholder="6 90 00 00 01"
                      disabled={busy}
                      aria-describedby={lookupError ? "credit-lookup-error" : undefined}
                    />
                    <button type="button" onClick={findAccount} disabled={busy} className="btn-secondary text-sm py-2! px-4!">
                      Find
                    </button>
                  </div>
                  {lookupError && (
                    <p id="credit-lookup-error" role="alert" className="mt-1.5 text-xs font-medium text-red-700">
                      {lookupError}
                    </p>
                  )}
                </div>

                {dialogOwner && selected && selected !== dialogOwner.id && (
                  <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    This money was sent from the number registered to {dialogOwner.full_name || "another account"}.
                    Credit someone else only if you are sure the payment was made for them.
                  </div>
                )}

                <div>
                  <label htmlFor="credit-reason" className="label">Note (optional)</label>
                  <input
                    id="credit-reason"
                    type="text"
                    maxLength={300}
                    value={reason}
                    onChange={(e: ChangeEvent<HTMLInputElement>) => setReason(e.target.value)}
                    className="input-field text-sm"
                    placeholder="e.g. Checked on the MTN statement"
                    disabled={busy}
                  />
                  <FieldHint>Saved in the audit log with your name.</FieldHint>
                </div>

                {dialogError && (
                  <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
                    {dialogError}
                  </div>
                )}

                <div className="flex gap-2">
                  <button type="submit" disabled={busy || !selected} className="btn-primary flex-1 text-sm py-2.5!">
                    {busy ? "Crediting…" : `Credit ${formatMoney(dialog.payment.amount_cents)}`}
                  </button>
                  <button type="button" onClick={() => setDialog(null)} disabled={busy} className="btn-secondary flex-1 text-sm py-2.5!">
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={confirmReject} className="mt-4 space-y-4" noValidate>
                <p className="text-sm text-metal-700">
                  Reject a payment that is not on the operator account (a faked SMS) or that must not be credited.
                  This is final: nobody can claim or credit it afterwards.
                </p>
                <div>
                  <label htmlFor="reject-reason" className="label">Reason</label>
                  <input
                    id="reject-reason"
                    type="text"
                    maxLength={300}
                    value={reason}
                    onChange={(e: ChangeEvent<HTMLInputElement>) => {
                      setReason(e.target.value);
                      setDialogError("");
                    }}
                    className="input-field text-sm"
                    placeholder="e.g. Not on the MTN statement"
                    disabled={busy}
                    autoFocus
                  />
                </div>
                {dialogError && (
                  <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
                    {dialogError}
                  </div>
                )}
                <div className="flex gap-2">
                  <button type="submit" disabled={busy} className="btn-danger flex-1 text-sm py-2.5!">
                    {busy ? "Rejecting…" : "Reject payment"}
                  </button>
                  <button type="button" onClick={() => setDialog(null)} disabled={busy} className="btn-secondary flex-1 text-sm py-2.5!">
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
