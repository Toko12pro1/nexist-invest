"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, statusColor, formatDate } from "@/lib/utils";
import { formatPhone } from "@/lib/phone";
import { FieldHint, Spinner, rowBtn } from "../_components/ui";
import { LimitsBadge, WithdrawalLimitsDialog, limitsBadge, type UserLimits } from "../_components/admin-dialogs";

export default function AdminUsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<any>(null);
  const [ledger, setLedger] = useState<any[]>([]);
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [loading, setLoading] = useState(true);
  // Per-account withdrawal limits dialog (0019): any account, not only ambassadors.
  const [limitsFor, setLimitsFor] = useState<any>(null);

  useEffect(() => { load(); }, []);

  /** Show the saved limits at once (badges), then re-read the list. */
  function applyLimits(userId: string, limits: UserLimits) {
    const patch = {
      withdrawals_blocked: limits.withdrawals_blocked,
      withdrawal_max_cents: limits.withdrawal_max_cents,
      withdrawal_daily_max_cents: limits.withdrawal_daily_max_cents,
    };
    setUsers((prev: any[]) => prev.map((u: any) => (u.id === userId ? { ...u, ...patch } : u)));
    setSelected((prev: any) => (prev && prev.id === userId ? { ...prev, ...patch } : prev));
    load();
  }

  async function load() {
    const supabase = createClient();
    const { data } = await supabase
      .from("profiles")
      .select("*, wallets(balance_cents)")
      .order("created_at", { ascending: false });
    setUsers(data || []);
    setLoading(false);
  }

  async function selectUser(user: any) {
    setSelected(user);
    const supabase = createClient();
    const { data } = await supabase
      .from("ledger_entries")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50);
    setLedger(data || []);
  }

  // Every action reports failure: a silent no-op would leave the admin believing it worked.
  async function toggleFreeze(userId: string, frozen: boolean) {
    const supabase = createClient();
    const { error } = await supabase.from("profiles").update({ frozen: !frozen }).eq("id", userId);
    if (error) { alert(`Could not update the account: ${error.message}`); return; }
    load();
    if (selected?.id === userId) setSelected({ ...selected, frozen: !frozen });
  }

  async function updateKyc(userId: string, status: string) {
    const supabase = createClient();
    const { error } = await supabase.from("profiles").update({ kyc_status: status }).eq("id", userId);
    if (error) { alert(`Could not update KYC status: ${error.message}`); return; }
    load();
    if (selected?.id === userId) setSelected({ ...selected, kyc_status: status });
  }

  async function adjustBalance() {
    if (!selected || !adjustReason.trim()) return;
    const cents = Math.round(parseFloat(adjustAmount) * 100);
    if (isNaN(cents) || cents === 0) return;

    const supabase = createClient();
    const { error } = await supabase.rpc("admin_adjust_balance", {
      p_user_id: selected.id,
      p_amount_cents: cents,
      p_reason: adjustReason,
    });
    if (error) {
      // Keep the amount and reason in the form so the admin can correct and retry.
      alert(`Balance NOT adjusted: ${error.message}`);
      return;
    }

    setAdjustAmount("");
    setAdjustReason("");
    selectUser(selected);
    load();
  }

  const query = search.trim().toLowerCase();
  const queryDigits = query.replace(/\D/g, "");
  const filtered = users.filter((u: any) => {
    if (!query) return true;
    const nameMatch = (u.full_name || "").toLowerCase().includes(query);
    const phoneMatch = queryDigits.length > 0 && (u.phone || "").replace(/\D/g, "").includes(queryDigits);
    return nameMatch || phoneMatch;
  });

  if (loading) {
    return <Spinner />;
  }

  return (
    <div>
      <div className="page-header">
        <h1>Users</h1>
        <p>Manage user accounts, KYC, and balances.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* User list */}
        <div className="lg:col-span-3">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <label htmlFor="user-search" className="sr-only">Search users</label>
            <input
              id="user-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field py-2.5 text-sm flex-1 min-w-56"
              placeholder="Search by name or phone number..."
            />
            <span className="text-xs font-medium text-metal-500 tabular-nums">
              {filtered.length} of {users.length} users
            </span>
          </div>
          <div className="card p-0! table-container">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Phone</th>
                  <th className="text-right">Balance</th>
                  <th>KYC</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => {
                  const isSelected = selected?.id === u.id;
                  return (
                    <tr
                      key={u.id}
                      className={`cursor-pointer ${isSelected ? "[&>td]:bg-amber-50" : ""}`}
                      onClick={() => selectUser(u)}
                    >
                      <td className="font-medium text-metal-900">{u.full_name || "—"}</td>
                      <td className="whitespace-nowrap tabular-nums">{formatPhone(u.phone) || "—"}</td>
                      <td className="text-right whitespace-nowrap tabular-nums font-semibold text-metal-900">{formatMoney(u.wallets?.balance_cents || 0)}</td>
                      <td><span className={`${statusColor(u.kyc_status)} capitalize`}>{u.kyc_status}</span></td>
                      <td>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {u.frozen ? <span className="badge-danger">Frozen</span> : <span className="badge-success">Active</span>}
                          <LimitsBadge kind={limitsBadge(u)} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filtered.length === 0 && (
              <p className="px-4 py-8 text-center text-sm text-metal-500">No users match this search.</p>
            )}
          </div>
        </div>

        {/* Detail panel */}
        <div className="lg:col-span-2">
          {selected ? (
            <div className="space-y-4 lg:sticky lg:top-6">
              <div className="card">
                <div className="flex items-start justify-between gap-3 mb-4">
                  <h3 className="font-heading font-semibold text-lg text-metal-900 leading-tight">
                    {selected.full_name || formatPhone(selected.phone) || "Unnamed user"}
                  </h3>
                  {selected.frozen ? <span className="badge-danger shrink-0">Frozen</span> : <span className="badge-success shrink-0">Active</span>}
                </div>
                <dl className="divide-y divide-metal-100 text-sm">
                  <div className="flex justify-between gap-4 py-2"><dt className="text-metal-500">Phone</dt><dd className="text-metal-900 tabular-nums">{formatPhone(selected.phone) || "—"}</dd></div>
                  <div className="flex justify-between gap-4 py-2"><dt className="text-metal-500">Role</dt><dd className="text-metal-900 capitalize">{selected.role}</dd></div>
                  <div className="flex justify-between gap-4 py-2"><dt className="text-metal-500">KYC</dt><dd><span className={`${statusColor(selected.kyc_status)} capitalize`}>{selected.kyc_status}</span></dd></div>
                  <div className="flex justify-between gap-4 py-2"><dt className="text-metal-500">Joined</dt><dd className="text-metal-700">{formatDate(selected.created_at)}</dd></div>
                  <div className="flex justify-between gap-4 py-2"><dt className="text-metal-500">Balance</dt><dd className="text-metal-900 font-semibold tabular-nums">{formatMoney(selected.wallets?.balance_cents || 0)}</dd></div>
                  <div className="flex items-center justify-between gap-4 py-2">
                    <dt className="text-metal-500">Withdrawals</dt>
                    <dd className="flex items-center gap-2">
                      {limitsBadge(selected) ? <LimitsBadge kind={limitsBadge(selected)} /> : <span className="text-metal-700">Global rules</span>}
                      <button type="button" onClick={() => setLimitsFor(selected)} className={rowBtn("neutral")}>
                        Withdrawal limits
                      </button>
                    </dd>
                  </div>
                </dl>
                <div className="flex gap-2 mt-5">
                  <button
                    onClick={() => toggleFreeze(selected.id, selected.frozen)}
                    className={selected.frozen ? "btn-primary flex-1 text-sm py-2!" : "btn-danger flex-1 text-sm py-2!"}
                  >
                    {selected.frozen ? "Unfreeze" : "Freeze"}
                  </button>
                  <label htmlFor="kyc-select" className="sr-only">Set KYC status</label>
                  <select
                    id="kyc-select"
                    onChange={(e) => { if (e.target.value) updateKyc(selected.id, e.target.value); }}
                    defaultValue=""
                    className="input-field py-2! text-sm flex-1"
                  >
                    <option value="" disabled>Set KYC...</option>
                    <option value="verified">Verified</option>
                    <option value="pending">Pending</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>
              </div>

              {/* Adjust balance */}
              <div className="card">
                <h3 className="text-sm font-semibold text-metal-900 mb-4">Adjust Balance</h3>
                <div className="space-y-4">
                  <div>
                    <label htmlFor="adjust-amount" className="label">Amount (FCFA)</label>
                    <input id="adjust-amount" type="number" step="1" value={adjustAmount} onChange={(e) => setAdjustAmount(e.target.value)} className="input-field text-sm tabular-nums" placeholder="e.g. 5000 or -5000" aria-describedby="adjust-amount-hint" />
                    <FieldHint id="adjust-amount-hint">Positive credits the wallet, negative debits it.</FieldHint>
                  </div>
                  <div>
                    <label htmlFor="adjust-reason" className="label">Reason</label>
                    <input id="adjust-reason" type="text" value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} className="input-field text-sm" placeholder="Required" aria-describedby="adjust-reason-hint" />
                    <FieldHint id="adjust-reason-hint">Required. Saved with the adjustment for the record.</FieldHint>
                  </div>
                  <button onClick={adjustBalance} disabled={!adjustReason.trim()} className="btn-gold w-full text-sm py-2! disabled:opacity-50 disabled:cursor-not-allowed">Apply Adjustment</button>
                </div>
              </div>

              {/* User ledger */}
              <div className="card">
                <h3 className="text-sm font-semibold text-metal-900 mb-3">Recent Ledger</h3>
                {ledger.length === 0 ? (
                  <p className="text-sm text-metal-500">No ledger entries yet.</p>
                ) : (
                  <div className="max-h-72 overflow-y-auto -mx-2">
                    {ledger.map((e) => (
                      <div key={e.id} className="flex items-center justify-between gap-3 text-sm px-2 py-2 border-b border-metal-100 last:border-0">
                        <div className="min-w-0">
                          <div className="text-metal-700 capitalize truncate">{e.entry_type.replace(/_/g, " ")}</div>
                          <div className="text-metal-500 text-xs">{formatDate(e.created_at)}</div>
                        </div>
                        <span className={`shrink-0 tabular-nums font-semibold ${e.amount_cents >= 0 ? "text-emerald-700" : "text-red-700"}`}>
                          {e.amount_cents >= 0 ? "+" : ""}{formatMoney(e.amount_cents)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="card border-dashed py-10 text-center">
              <p className="text-sm text-metal-500">Select a user to view details.</p>
            </div>
          )}
        </div>
      </div>

      {limitsFor && (
        <WithdrawalLimitsDialog
          key={limitsFor.id}
          userId={limitsFor.id}
          name={limitsFor.full_name || formatPhone(limitsFor.phone) || "this account"}
          onClose={() => setLimitsFor(null)}
          onSaved={(limits: UserLimits) => applyLimits(limitsFor.id, limits)}
        />
      )}
    </div>
  );
}
