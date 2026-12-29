"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDateTime, statusColor } from "@/lib/utils";
import { formatPhone } from "@/lib/phone";
import { EmptyState, FilterTabs, rowBtn } from "../_components/ui";
import { PaymentMethodTag } from "../_components/PaymentMethodTag";

/**
 * Phone numbers are never verified (anyone can sign up with any number), so a
 * payout number deserves a second look when it is not the account's own, when
 * several accounts use it, or when it is registered to another account.
 */
type PayoutFlags = {
  /** payout number -> accounts that asked for a payout to it (any status). */
  accountsByNumber: Record<string, string[]>;
  /** payout number -> account whose registered phone it is. */
  ownerByNumber: Record<string, string>;
};

function payoutWarnings(w: any, flags: PayoutFlags): string[] {
  const out: string[] = [];
  const number: string | null = w.payout_account ?? null;
  if (!number) return out;
  if (w.profiles?.phone && number !== w.profiles.phone) out.push("Not the account's phone");
  const owner = flags.ownerByNumber[number];
  if (owner && owner !== w.user_id) out.push("Registered to another account");
  const users = flags.accountsByNumber[number] ?? [];
  if (users.length > 1) out.push(`Used by ${users.length} accounts`);
  return out;
}

export default function AdminWithdrawalsPage() {
  const [withdrawals, setWithdrawals] = useState<any[]>([]);
  const [filter, setFilter] = useState("requested");
  const [processing, setProcessing] = useState<string | null>(null);
  const [rules, setRules] = useState<any>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [flags, setFlags] = useState<PayoutFlags>({ accountsByNumber: {}, ownerByNumber: {} });

  useEffect(() => { load(); }, [filter]);

  async function load() {
    const supabase = createClient();
    let query = supabase.from("withdrawals").select("*, profiles(phone, full_name)").order("created_at", { ascending: false });
    if (filter !== "all") query = query.eq("status", filter);
    const [wRes, rulesRes] = await Promise.all([
      query,
      supabase.from("withdrawal_rules").select("*").single(),
    ]);
    const rows: any[] = wRes.data || [];
    setWithdrawals(rows);
    setRules(rulesRes.data);

    const numbers = Array.from(
      new Set(rows.map((w: any) => w.payout_account).filter((n: unknown): n is string => typeof n === "string" && n !== ""))
    );
    if (numbers.length === 0) {
      setFlags({ accountsByNumber: {}, ownerByNumber: {} });
      return;
    }
    const [usesRes, ownersRes] = await Promise.all([
      supabase.from("withdrawals").select("payout_account, user_id").in("payout_account", numbers),
      supabase.from("profiles").select("id, phone").in("phone", numbers),
    ]);
    const accountsByNumber: Record<string, string[]> = {};
    for (const u of (usesRes.data ?? []) as { payout_account: string; user_id: string }[]) {
      const list = (accountsByNumber[u.payout_account] ??= []);
      if (list.indexOf(u.user_id) < 0) list.push(u.user_id);
    }
    const ownerByNumber: Record<string, string> = {};
    for (const p of (ownersRes.data ?? []) as { id: string; phone: string | null }[]) {
      if (p.phone) ownerByNumber[p.phone] = p.id;
    }
    setFlags({ accountsByNumber, ownerByNumber });
  }

  async function reviewWithdrawal(id: string, status: "approved" | "rejected" | "paid") {
    setProcessing(id);
    const supabase = createClient();
    const { error } = await supabase.rpc("review_withdrawal", { p_withdrawal_id: id, p_status: status });
    if (error) alert(error.message);
    setProcessing(null);
    load();
  }

  /** Copies the payout number so the admin can paste it into the MoMo / Orange Money transfer. */
  async function copyPayoutAccount(id: string, account: string) {
    try {
      await navigator.clipboard.writeText(account);
      setCopiedId(id);
      setTimeout(() => setCopiedId((current: string | null) => (current === id ? null : current)), 2000);
    } catch {
      window.prompt("Copy the payout number:", account);
    }
  }

  return (
    <div>
      <div className="page-header">
        <h1>Withdrawals</h1>
        <p>Review, approve, and mark withdrawals as paid.</p>
      </div>

      {rules && (
        <dl className="card p-0! mb-6 grid grid-cols-2 sm:grid-cols-4 divide-metal-100 sm:divide-x">
          <div className="px-5 py-4">
            <dt className="text-xs font-semibold uppercase tracking-wider text-metal-500">Min</dt>
            <dd className="mt-1 text-sm font-semibold text-metal-900 tabular-nums">{formatMoney(rules.min_cents)}</dd>
          </div>
          <div className="px-5 py-4">
            <dt className="text-xs font-semibold uppercase tracking-wider text-metal-500">Max</dt>
            <dd className="mt-1 text-sm font-semibold text-metal-900 tabular-nums">{formatMoney(rules.max_cents)}</dd>
          </div>
          <div className="px-5 py-4">
            <dt className="text-xs font-semibold uppercase tracking-wider text-metal-500">Fee</dt>
            <dd className="mt-1 text-sm font-semibold text-metal-900 tabular-nums">{(rules.fee_bps / 100).toFixed(2)}% + {formatMoney(rules.flat_fee_cents)}</dd>
          </div>
          <div className="px-5 py-4">
            <dt className="text-xs font-semibold uppercase tracking-wider text-metal-500">Lock</dt>
            <dd className="mt-1 text-sm font-semibold text-metal-900 tabular-nums">{rules.lock_days} days</dd>
          </div>
        </dl>
      )}

      <FilterTabs options={["requested", "approved", "paid", "rejected", "all"]} value={filter} onChange={setFilter} />

      {withdrawals.length === 0 ? (
        <EmptyState>No withdrawals matching this filter.</EmptyState>
      ) : (
        <div className="card p-0! table-container">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>User</th>
                <th>Pay to</th>
                <th className="text-right">Amount</th>
                <th className="text-right">Fee</th>
                <th className="text-right">Net</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {withdrawals.map((w) => (
                <tr key={w.id}>
                  <td className="whitespace-nowrap text-metal-600">{formatDateTime(w.created_at)}</td>
                  <td>
                    <div className="text-metal-900 font-medium">{w.profiles?.full_name || "—"}</div>
                    <div className="text-xs text-metal-500 tabular-nums whitespace-nowrap">{formatPhone(w.profiles?.phone)}</div>
                  </td>
                  <td>
                    {w.payout_account ? (
                      <div className="flex items-center gap-1.5">
                        <PaymentMethodTag code={w.payout_method}>
                          <span className="font-medium text-metal-900 tabular-nums">{formatPhone(w.payout_account)}</span>
                        </PaymentMethodTag>
                        <button
                          type="button"
                          onClick={() => copyPayoutAccount(w.id, w.payout_account)}
                          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium transition-colors ${
                            copiedId === w.id ? "text-emerald-700 bg-emerald-50" : "text-metal-500 hover:text-metal-900 hover:bg-metal-100"
                          }`}
                          aria-label={`Copy payout number ${formatPhone(w.payout_account)}`}
                          title="Copy number"
                        >
                          {copiedId === w.id ? (
                            <>
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                              </svg>
                              Copied
                            </>
                          ) : (
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden="true">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 01-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 011.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 00-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 01-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 00-3.375-3.375h-1.5a1.125 1.125 0 01-1.125-1.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25" />
                            </svg>
                          )}
                        </button>
                      </div>
                    ) : (
                      <PaymentMethodTag code={w.payout_method} />
                    )}
                    {payoutWarnings(w, flags).map((warning: string) => (
                      <span key={warning} className="badge-warning mt-1 mr-1 inline-flex text-xs" title="Check this number before paying">
                        {warning}
                      </span>
                    ))}
                  </td>
                  <td className="text-right whitespace-nowrap tabular-nums font-semibold text-metal-900">{formatMoney(w.amount_cents)}</td>
                  <td className="text-right whitespace-nowrap tabular-nums text-red-700">{formatMoney(w.fee_cents)}</td>
                  <td className="text-right whitespace-nowrap tabular-nums font-semibold text-emerald-700">{formatMoney(w.net_cents)}</td>
                  <td><span className={`${statusColor(w.status)} capitalize`}>{w.status}</span></td>
                  <td className="text-right">
                    <div className="inline-flex gap-2">
                      {w.status === "requested" && (
                        <>
                          <button onClick={() => reviewWithdrawal(w.id, "approved")} disabled={processing === w.id} className={rowBtn("approve")}>Approve</button>
                          <button onClick={() => reviewWithdrawal(w.id, "rejected")} disabled={processing === w.id} className={rowBtn("danger")}>Reject</button>
                        </>
                      )}
                      {w.status === "approved" && (
                        <button onClick={() => reviewWithdrawal(w.id, "paid")} disabled={processing === w.id} className={rowBtn("amber")}>Mark Paid</button>
                      )}
                    </div>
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
