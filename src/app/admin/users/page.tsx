"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, statusColor, formatDate } from "@/lib/utils";

export default function AdminUsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<any>(null);
  const [ledger, setLedger] = useState<any[]>([]);
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => { load(); }, []);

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

  async function toggleFreeze(userId: string, frozen: boolean) {
    const supabase = createClient();
    await supabase.from("profiles").update({ frozen: !frozen }).eq("id", userId);
    load();
    if (selected?.id === userId) setSelected({ ...selected, frozen: !frozen });
  }

  async function updateKyc(userId: string, status: string) {
    const supabase = createClient();
    await supabase.from("profiles").update({ kyc_status: status }).eq("id", userId);
    load();
    if (selected?.id === userId) setSelected({ ...selected, kyc_status: status });
  }

  async function adjustBalance() {
    if (!selected || !adjustReason.trim()) return;
    const cents = Math.round(parseFloat(adjustAmount) * 100);
    if (isNaN(cents) || cents === 0) return;

    const supabase = createClient();
    await supabase.rpc("admin_adjust_balance", {
      p_user_id: selected.id,
      p_amount_cents: cents,
      p_reason: adjustReason,
    });

    setAdjustAmount("");
    setAdjustReason("");
    selectUser(selected);
    load();
  }

  const filtered = users.filter(
    (u) =>
      u.email?.toLowerCase().includes(search.toLowerCase()) ||
      u.full_name?.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) {
    return <div className="flex items-center justify-center h-64"><div className="w-8 h-8 border-2 border-gold-500 border-t-transparent rounded-full animate-spin" /></div>;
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
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-field mb-4"
            placeholder="Search by name or email..."
          />
          <div className="card !p-0 table-container">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Balance</th>
                  <th>KYC</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => (
                  <tr key={u.id} className="cursor-pointer" onClick={() => selectUser(u)}>
                    <td className="font-medium text-white">{u.full_name || "—"}</td>
                    <td>{u.email}</td>
                    <td className="font-semibold text-white">{formatMoney(u.wallets?.balance_cents || 0)}</td>
                    <td><span className={statusColor(u.kyc_status)}>{u.kyc_status}</span></td>
                    <td>{u.frozen ? <span className="badge-danger">Frozen</span> : <span className="badge-success">Active</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Detail panel */}
        <div className="lg:col-span-2">
          {selected ? (
            <div className="space-y-4">
              <div className="card">
                <h3 className="font-heading font-bold text-white mb-4">{selected.full_name || selected.email}</h3>
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between"><span className="text-navy-400">Email</span><span className="text-white">{selected.email}</span></div>
                  <div className="flex justify-between"><span className="text-navy-400">Role</span><span className="text-white capitalize">{selected.role}</span></div>
                  <div className="flex justify-between"><span className="text-navy-400">KYC</span><span className={statusColor(selected.kyc_status)}>{selected.kyc_status}</span></div>
                  <div className="flex justify-between"><span className="text-navy-400">Joined</span><span className="text-navy-200">{formatDate(selected.created_at)}</span></div>
                  <div className="flex justify-between"><span className="text-navy-400">Balance</span><span className="text-white font-semibold">{formatMoney(selected.wallets?.balance_cents || 0)}</span></div>
                </div>
                <div className="flex gap-2 mt-5">
                  <button onClick={() => toggleFreeze(selected.id, selected.frozen)} className={selected.frozen ? "btn-primary flex-1 text-sm !py-2" : "btn-danger flex-1 text-sm !py-2"}>
                    {selected.frozen ? "Unfreeze" : "Freeze"}
                  </button>
                  <select
                    onChange={(e) => { if (e.target.value) updateKyc(selected.id, e.target.value); }}
                    defaultValue=""
                    className="input-field !py-2 text-sm flex-1"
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
                <h3 className="text-sm font-semibold text-white mb-3">Adjust Balance</h3>
                <div className="space-y-3">
                  <input type="number" step="1" value={adjustAmount} onChange={(e) => setAdjustAmount(e.target.value)} className="input-field text-sm" placeholder="Amount in FCFA (+/-)" />
                  <input type="text" value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} className="input-field text-sm" placeholder="Reason (required)" />
                  <button onClick={adjustBalance} disabled={!adjustReason.trim()} className="btn-gold w-full text-sm !py-2">Apply Adjustment</button>
                </div>
              </div>

              {/* User ledger */}
              <div className="card">
                <h3 className="text-sm font-semibold text-white mb-3">Recent Ledger</h3>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {ledger.map((e) => (
                    <div key={e.id} className="flex justify-between text-sm py-1.5 border-b border-navy-800 last:border-0">
                      <div>
                        <span className="text-navy-200">{e.entry_type.replace(/_/g, " ")}</span>
                        <span className="text-navy-500 text-xs ml-2">{formatDate(e.created_at)}</span>
                      </div>
                      <span className={e.amount_cents >= 0 ? "text-emerald-400 font-semibold" : "text-red-400 font-semibold"}>
                        {e.amount_cents >= 0 ? "+" : ""}{formatMoney(e.amount_cents)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="card"><p className="text-sm text-navy-400">Select a user to view details.</p></div>
          )}
        </div>
      </div>
    </div>
  );
}
