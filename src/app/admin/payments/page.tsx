"use client";

import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDateTime, statusColor } from "@/lib/utils";
import { DEFAULT_COUNTRY, formatPhone, toE164 } from "@/lib/phone";
import { EmptyState, FieldHint, FilterTabs, rowBtn } from "../_components/ui";
import { ConnectPhoneCard } from "../_components/ConnectPhone";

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
 *
 * 0017: payments held for other reasons (daily limits, a balance that does not
 * add up) show why, every payment shows its balance check, and the SMS the
 * server did not record as payments are listed below the payments, where a
 * genuine one can be recorded and then credited by hand.
 *
 * 0020: "Connect a phone" creates a one-time pairing code (text + QR) for the
 * forwarder app, and lists every phone that has checked in.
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
  // 0017; undefined until that migration has run.
  review_reason?: string | null;
  credited_via?: string | null;
  suggested_user_id?: string | null;
  balance_check?: string | null;
  balance_after_cents?: number | null;
  balance_expected_cents?: number | null;
  profiles: { phone: string | null; full_name: string | null } | null;
};

type SmsMessageRow = {
  id: string;
  received_at: string;
  provider: string | null;
  sms_sender: string | null;
  kind: string;
  reason: string;
  transaction_id: string | null;
  amount_cents: number | null;
  balance_after_cents: number | null;
  balance_check: string | null;
  raw_body: string | null;
  status: string;
};

const REVIEW_REASON_LABEL: Record<string, string> = {
  above_single_cap: "Above the per-payment automatic limit",
  daily_account_cap: "Account's daily automatic limit reached",
  daily_site_cap: "Site-wide daily automatic limit reached",
  balance_mismatch: "Balance does not add up",
  frozen: "Matched account is frozen",
  ambiguous: "Several possible accounts",
  stale: "Nobody claimed it",
  admin_recorded: "Recorded by hand from a refused SMS",
};

/** Held reasons that mean "check the operator account before crediting". */
const RISK_REASONS: readonly string[] = ["above_single_cap", "daily_account_cap", "daily_site_cap", "balance_mismatch"];

const MESSAGE_REASON_LABEL: Record<string, string> = {
  unsupported_country: "Country has no SMS parser",
  unknown_sender: "Unknown sender",
  otp_code: "One-time code (digits hidden)",
  refund_or_reversal: "Refund or reversal",
  outgoing_transfer: "Money sent out",
  withdrawal: "Cash-out",
  airtime_or_bill: "Airtime or bill",
  balance_notice: "Balance notice",
  marketing: "Marketing",
  not_successful: "Transfer failed",
  self_transfer: "Transfer to itself",
  unrecognised_format: "Format not recognised",
  missing_amount: "No amount found",
  missing_transaction_id: "No transaction ID found",
  payer_is_a_merchant_number: "Sent from a merchant number (payout)",
  provider_not_enabled: "Operator's deposits are off",
  merchant_number_not_configured: "No merchant number set",
  recipient_not_a_merchant_number: "Paid to a number that is not a merchant number",
  recipient_not_in_merchant_allowlist: "Recipient not in MERCHANT_MSISDNS",
};

function balanceBadge(p: SmsPaymentRow): { className: string; text: string } | null {
  switch (p.balance_check) {
    case "match":
      return { className: "badge-success", text: "Balance OK" };
    case "mismatch":
      return {
        className: "badge-danger",
        text: `Balance mismatch: expected ${formatMoney(p.balance_expected_cents ?? 0)}, SMS says ${formatMoney(p.balance_after_cents ?? 0)}`,
      };
    case "no_previous":
      return { className: "badge-neutral", text: "First balance seen" };
    case "no_balance":
      return { className: "badge-warning", text: "Unverified balance (none in SMS)" };
    default:
      return null;
  }
}

type HeartbeatRow = {
  device_id: string;
  last_seen_at: string;
  app_version: string | null;
  battery: number | null;
  queued_count: number | null;
  /** "country=CM" then "; <the app's own note>" (see /api/sms/heartbeat). */
  note: string | null;
};

const HEARTBEAT_COLUMNS = "device_id, last_seen_at, app_version, battery, queued_count, note";

/** Long Android ids shortened for the list; the full id is in the tooltip. */
function shortDevice(id: string): string {
  return id.length > 12 ? `${id.slice(0, 8)}…` : id;
}

/** SIM country and, when the app reports them, the operators it watches. */
function heartbeatInfo(note: string | null): { country: string | null; operators: string | null } {
  let country: string | null = null;
  let operators: string | null = null;
  for (const part of (note ?? "").split(";")) {
    const [key, ...rest] = part.split("=");
    const value = rest.join("=").trim();
    if (value === "") continue;
    if (key.trim() === "country" && /^[A-Z]{2}$/.test(value)) country = value;
    if (key.trim() === "operators") operators = value.split(",").map((op: string) => op.trim()).filter(Boolean).join(", ");
  }
  return { country, operators };
}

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
  source: "payer" | "matched" | "claim" | "lookup";
  detail?: string;
};

type Dialog =
  | { kind: "credit"; payment: SmsPaymentRow }
  | { kind: "reject"; payment: SmsPaymentRow }
  | { kind: "record"; message: SmsMessageRow };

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

  const [messages, setMessages] = useState<SmsMessageRow[]>([]);
  const [messagesError, setMessagesError] = useState("");
  const [suggestedAccounts, setSuggestedAccounts] = useState<AccountRow[]>([]);
  const [recordForm, setRecordForm] = useState({ provider: "", transactionId: "", amount: "", payer: "" });

  const load = useCallback(async () => {
    const supabase = createClient();

    // "*" so a database without 0017's columns still loads.
    let query = supabase
      .from("sms_payments")
      .select("*, profiles(phone, full_name)")
      .order("received_at", { ascending: false })
      .limit(200);

    if (filter !== "all") query = query.eq("status", filter);

    const [paymentsResult, heartbeatResult, messagesResult] = await Promise.all([
      query,
      supabase
        .from("sms_device_heartbeats")
        .select(HEARTBEAT_COLUMNS)
        .order("last_seen_at", { ascending: false })
        .limit(20),
      supabase
        .from("sms_messages")
        .select("id, received_at, provider, sms_sender, kind, reason, transaction_id, amount_cents, balance_after_cents, balance_check, raw_body, status")
        .eq("status", "new")
        .order("received_at", { ascending: false })
        .limit(100),
    ]);

    const rows = (paymentsResult.data ?? []) as unknown as SmsPaymentRow[];
    setLoadError(paymentsResult.error ? paymentsResult.error.message : "");
    setPayments(rows);
    setDevices((heartbeatResult.data ?? []) as HeartbeatRow[]);
    setMessages((messagesResult.data ?? []) as unknown as SmsMessageRow[]);
    setMessagesError(messagesResult.error ? messagesResult.error.message : "");

    // Who could this waiting money belong to? The account registered on the
    // payer number, the account it was matched to before being held, and
    // anyone who typed the transaction id.
    const waiting = rows.filter(isWaiting);
    const txnIds = Array.from(new Set(waiting.map((p: SmsPaymentRow) => p.transaction_id)));
    const payerNumbers = Array.from(
      new Set(waiting.map((p: SmsPaymentRow) => p.payer_msisdn).filter((n: string | null): n is string => !!n))
    );
    const suggestedIds = Array.from(
      new Set(
        waiting
          .map((p: SmsPaymentRow) => p.suggested_user_id ?? null)
          .filter((n: string | null): n is string => !!n)
      )
    );

    const [claimsResult, accountsResult, suggestedResult] = await Promise.all([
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
      suggestedIds.length > 0
        ? supabase.from("profiles").select("id, phone, full_name, frozen").in("id", suggestedIds)
        : Promise.resolve({ data: [] as unknown[], error: null }),
    ]);

    setClaims((claimsResult.data ?? []) as unknown as ClaimRow[]);
    setPayerAccounts((accountsResult.data ?? []) as unknown as AccountRow[]);
    setSuggestedAccounts((suggestedResult.data ?? []) as unknown as AccountRow[]);
    setLoading(false);
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  // The phone list alone, polled while a pairing code is on screen.
  const refreshDevices = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("sms_device_heartbeats")
      .select(HEARTBEAT_COLUMNS)
      .order("last_seen_at", { ascending: false })
      .limit(20);
    if (!error) setDevices((data ?? []) as HeartbeatRow[]);
  }, []);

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
    const matched = payment.suggested_user_id
      ? suggestedAccounts.find((a: AccountRow) => a.id === payment.suggested_user_id) ?? null
      : null;
    if (matched && !out.some((c: Candidate) => c.userId === matched.id)) {
      out.push({
        userId: matched.id,
        name: matched.full_name,
        phone: matched.phone,
        source: "matched",
        detail: matched.frozen ? "Matched automatically, then held · account frozen" : "Matched automatically, then held",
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

  function openRecord(message: SmsMessageRow) {
    setDialog({ kind: "record", message });
    setRecordForm({
      provider: message.provider ?? "",
      transactionId: message.transaction_id ?? "",
      amount: message.amount_cents ? String(Math.floor(message.amount_cents / 100)) : "",
      payer: "",
    });
    setDialogError("");
  }

  async function confirmRecord(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!dialog || dialog.kind !== "record") return;
    const amount = Number(recordForm.amount.replace(/[\s  .,]/g, ""));
    if (!recordForm.provider || recordForm.transactionId.trim() === "" || !Number.isSafeInteger(amount) || amount <= 0) {
      setDialogError("Choose the operator and enter the transaction ID and the amount (whole FCFA) printed in the SMS.");
      return;
    }
    const payer = recordForm.payer.trim() === "" ? null : lookupNumber(recordForm.payer);
    if (recordForm.payer.trim() !== "" && !payer) {
      setDialogError("Enter the payer number, e.g. 6 90 00 00 01 or +225 07 00 00 00 01, or leave it empty.");
      return;
    }
    setBusy(true);
    setDialogError("");
    const supabase = createClient();
    const { error } = await supabase.rpc("admin_record_sms_message_as_payment", {
      p_message_id: dialog.message.id,
      p_provider: recordForm.provider,
      p_transaction_id: recordForm.transactionId.trim(),
      p_amount_fcfa: amount,
      p_payer_msisdn: payer,
    });
    setBusy(false);
    if (error) {
      setDialogError(error.message);
      return;
    }
    setNotice(`Recorded transaction ${recordForm.transactionId.trim()}. It is now in the list, held: credit it to the right account.`);
    setDialog(null);
    load();
  }

  async function dismissMessage(message: SmsMessageRow) {
    const supabase = createClient();
    const { error } = await supabase.rpc("admin_dismiss_sms_message", { p_message_id: message.id, p_reason: null });
    if (error) {
      setNotice(`Could not dismiss: ${error.message}`);
      return;
    }
    setMessages((prev: SmsMessageRow[]) => prev.filter((m: SmsMessageRow) => m.id !== message.id));
  }

  // Newest first, so devices[0] is the phone that checked in most recently.
  const heartbeat: HeartbeatRow | null = devices[0] ?? null;
  const staleMinutes = heartbeat ? minutesSince(heartbeat.last_seen_at) : null;
  const forwarderHealthy = staleMinutes !== null && staleMinutes < STALE_MINUTES;
  const staleDevices = devices.filter(
    (device: HeartbeatRow) => minutesSince(device.last_seen_at) >= STALE_MINUTES
  );
  const held = payments.filter((p: SmsPaymentRow) => isWaiting(p) && p.requires_admin);
  const heldReasons = Array.from(
    new Set(
      held
        .map((p: SmsPaymentRow) => p.review_reason ?? "above_single_cap")
        .filter((r: string) => RISK_REASONS.indexOf(r) >= 0 || r === "admin_recorded")
    )
  );
  const providerOptions = Array.from(
    new Set([...Object.keys(PROVIDER_LABEL), ...payments.map((p: SmsPaymentRow) => p.provider)])
  );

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
                ? "No heartbeat received yet — deposits will not credit automatically. Connect the phone below."
                : forwarderHealthy
                  ? "Payments are being forwarded normally."
                  : `No heartbeat for over ${STALE_MINUTES} minutes — check the phone is on, charged and online.`}
            </p>
          </div>
        </div>

        {heartbeat && (
          <a href="#connect-phone-title" className="text-xs font-medium text-metal-600 underline underline-offset-2 hover:text-metal-900">
            {devices.length === 1 ? "1 phone" : `${devices.length} phones`}
            {staleDevices.length > 0 ? `, ${staleDevices.length} silent` : ""}
          </a>
        )}
      </div>

      {held.length > 0 && (
        <div role="status" className="card mb-6 border border-amber-200 bg-amber-50/60">
          <p className="text-sm font-semibold text-amber-900">
            {held.length === 1 ? "1 payment waits" : `${held.length} payments wait`} for you before any credit
          </p>
          {heldReasons.length > 0 && (
            <p className="mt-1 text-xs font-medium text-amber-900">
              {heldReasons.map((r: string) => REVIEW_REASON_LABEL[r] ?? r).join(" · ")}
            </p>
          )}
          <p className="mt-1 text-xs text-amber-900/90">
            Check each one on the operator account (statement or app) before crediting it. A payment SMS can be
            faked; a payment that is not on the statement should be rejected.
          </p>
        </div>
      )}

      <ConnectPhoneCard onRefresh={refreshDevices}>
        <h3 className="text-sm font-semibold text-metal-900">
          Phones{devices.length > 0 ? ` (${devices.length})` : ""}
        </h3>
        {devices.length === 0 ? (
          <p className="mt-1 text-sm text-metal-500">No phone has checked in yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-metal-100 rounded-xl border border-metal-100">
            {devices.map((device: HeartbeatRow) => {
              const age = minutesSince(device.last_seen_at);
              const silent = age >= STALE_MINUTES;
              const info = heartbeatInfo(device.note);
              return (
                <li
                  key={device.device_id}
                  className={`flex flex-wrap items-center gap-x-5 gap-y-1 px-3 py-2.5 text-xs text-metal-600 ${
                    silent ? "bg-amber-50/60" : ""
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={`inline-block h-2 w-2 shrink-0 rounded-full ${silent ? "bg-amber-500" : "bg-emerald-600"}`}
                    />
                    <span className="font-mono text-sm text-metal-900" title={device.device_id}>
                      {shortDevice(device.device_id)}
                    </span>
                  </span>
                  <span className={silent ? "font-medium text-amber-900" : ""}>
                    Last check-in {describeAge(age)}
                    {silent ? ` · silent for over ${STALE_MINUTES} minutes` : ""}
                  </span>
                  {device.app_version && <span>App {device.app_version}</span>}
                  {device.battery !== null && <span>Battery {device.battery}%</span>}
                  {device.queued_count !== null && <span>{device.queued_count} queued</span>}
                  {info.country && <span>SIM {info.country}</span>}
                  {info.operators && <span>Watching {info.operators}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </ConnectPhoneCard>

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
                      {waiting && payment.review_reason && (
                        <div
                          className={`mt-1 text-xs font-medium ${
                            RISK_REASONS.indexOf(payment.review_reason) >= 0 ? "text-red-800" : "text-amber-800"
                          }`}
                        >
                          {REVIEW_REASON_LABEL[payment.review_reason] ?? payment.review_reason}
                        </div>
                      )}
                      {waiting && payment.requires_admin && (
                        <div className="mt-1 text-xs font-medium text-amber-800">Admin only: claims cannot credit it</div>
                      )}
                      {(() => {
                        const badge = balanceBadge(payment);
                        return badge ? (
                          <div className="mt-1">
                            <span className={`${badge.className} text-xs`}>{badge.text}</span>
                          </div>
                        ) : null;
                      })()}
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

      {/* SMS the server did not record as payments (0017) */}
      <section aria-labelledby="sms-messages-title" className="mt-10">
        <h2 id="sms-messages-title" className="text-base font-semibold text-metal-900">SMS not credited</h2>
        <p className="mt-1 mb-4 text-sm text-metal-500">
          Operator SMS the server refused: refunds, money sent out (payouts), one-time codes, unknown formats or senders,
          payments to a number that is not a merchant number. If one is really a customer&apos;s payment, check it on the
          operator account, record it, then credit it from the list above.
        </p>
        {messagesError ? (
          <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            Could not load them: {messagesError}
          </div>
        ) : messages.length === 0 ? (
          <EmptyState>No refused SMS waiting for a look.</EmptyState>
        ) : (
          <div className="card p-0! table-container">
            <table>
              <thead>
                <tr>
                  <th>Received</th>
                  <th>Sender</th>
                  <th>Why</th>
                  <th className="text-right">Amount</th>
                  <th>SMS</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {messages.map((m: SmsMessageRow) => (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap text-metal-600">{formatDateTime(m.received_at)}</td>
                    <td className="whitespace-nowrap">
                      {(m.provider && PROVIDER_LABEL[m.provider]) || m.provider || m.sms_sender || "—"}
                    </td>
                    <td>
                      <div className="text-sm text-metal-900">{MESSAGE_REASON_LABEL[m.reason] ?? m.reason}</div>
                      <div className="text-xs text-metal-500 capitalize">{m.kind}</div>
                      {m.balance_check === "mismatch" && (
                        <span className="badge-danger mt-1 inline-flex text-xs">Balance does not add up</span>
                      )}
                    </td>
                    <td className="text-right whitespace-nowrap tabular-nums">
                      {m.amount_cents ? formatMoney(m.amount_cents) : "—"}
                      {m.balance_after_cents !== null && (
                        <div className="text-xs text-metal-500">balance {formatMoney(m.balance_after_cents)}</div>
                      )}
                    </td>
                    <td className="max-w-md">
                      <details>
                        <summary className="cursor-pointer text-xs text-metal-600">
                          {m.transaction_id ? <span className="font-mono">{m.transaction_id}</span> : "Show text"}
                        </summary>
                        <p className="mt-1 whitespace-pre-wrap break-words text-xs text-metal-700">{m.raw_body || "—"}</p>
                      </details>
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => openRecord(m)} className={rowBtn("approve")}>
                          Record as payment…
                        </button>
                        <button type="button" onClick={() => dismissMessage(m)} className={rowBtn("danger")}>
                          Dismiss
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {dialog && dialog.kind === "record" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-metal-900/40 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="record-dialog-title" className="card w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl">
            <h2 id="record-dialog-title" className="text-base font-semibold text-metal-900">Record this SMS as a payment</h2>
            <p className="mt-1 text-sm text-metal-600">
              Refused as &quot;{MESSAGE_REASON_LABEL[dialog.message.reason] ?? dialog.message.reason}&quot;. Only record it
              if the money is on the operator account. It is then held in the list above for you to credit.
            </p>
            <p className="mt-2 max-h-32 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-metal-50 p-2 text-xs text-metal-700">
              {dialog.message.raw_body || "—"}
            </p>
            <form onSubmit={confirmRecord} className="mt-4 space-y-3" noValidate>
              <div>
                <label htmlFor="record-provider" className="label">Operator</label>
                <select
                  id="record-provider"
                  value={recordForm.provider}
                  onChange={(e: ChangeEvent<HTMLSelectElement>) => setRecordForm({ ...recordForm, provider: e.target.value })}
                  className="input-field text-sm"
                  disabled={busy}
                >
                  <option value="">Choose…</option>
                  {providerOptions.map((code: string) => (
                    <option key={code} value={code}>
                      {PROVIDER_LABEL[code] ?? code}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="record-txn" className="label">Transaction ID</label>
                <input
                  id="record-txn"
                  type="text"
                  autoComplete="off"
                  value={recordForm.transactionId}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => setRecordForm({ ...recordForm, transactionId: e.target.value })}
                  className="input-field text-sm font-mono"
                  disabled={busy}
                />
              </div>
              <div>
                <label htmlFor="record-amount" className="label">Amount (FCFA)</label>
                <input
                  id="record-amount"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={recordForm.amount}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => setRecordForm({ ...recordForm, amount: e.target.value })}
                  className="input-field text-sm tabular-nums"
                  disabled={busy}
                />
              </div>
              <div>
                <label htmlFor="record-payer" className="label">Payer number (optional)</label>
                <input
                  id="record-payer"
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  value={recordForm.payer}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => setRecordForm({ ...recordForm, payer: e.target.value })}
                  className="input-field text-sm tabular-nums"
                  placeholder="6 90 00 00 01"
                  disabled={busy}
                />
              </div>
              {dialogError && (
                <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
                  {dialogError}
                </div>
              )}
              <div className="flex gap-2">
                <button type="submit" disabled={busy} className="btn-primary flex-1 text-sm py-2.5!">
                  {busy ? "Recording…" : "Record payment"}
                </button>
                <button type="button" onClick={() => setDialog(null)} disabled={busy} className="btn-secondary flex-1 text-sm py-2.5!">
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {dialog && dialog.kind !== "record" && (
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
