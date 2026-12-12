"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDateTime, statusColor } from "@/lib/utils";

export default function AdminWithdrawalsPage() {
  const [withdrawals, setWithdrawals] = useState<any[]>([]);
  const [filter, setFilter] = useState("requested");
  const [processing, setProcessing] = useState<string | null>(null);
  const [rules, setRules] = useState<any>(null);

  useEffect(() => { load(); }, [filter]);

  async function load() {
    const supabase = createClient();
    let query = supabase.from("withdrawals").select("*, profiles(email, full_name)").order("created_at", { ascending: false });
    if (filter !== "all") query = query.eq("status", filter);
    const [wRes, rulesRes] = await Promise.all([
      query,
      supabase.from("withdrawal_rules").select("*").single(),
    ]);
    setWithdrawals(wRes.data || []);
    setRules(rulesRes.data);
  }

  async function reviewWithdrawal(id: string, status: "approved" | "rejected" | "paid") {
    setProcessing(id);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();

    await supabase.from("withdrawals").update({
      status,
      reviewed_by: user?.id,
      reviewed_at: new Date().toISOString(),
    }).eq("id", id);

    setProcessing(null);
    load();
  }

  return (
    <div>
      <div className="page-header">
        <h1>Withdrawals</h1>
        <p>Review, approve, and mark withdrawals as paid.</p>
      </div>

      {rules && (
        <div className="card mb-6 flex flex-wrap gap-6 text-sm">
          <div><span className="text-navy-400">Min:</span> <span className="text-white font-medium">{formatMoney(rules.min_cents)}</span></div>
          <div><span className="text-navy-400">Max:</span> <span className="text-white font-medium">{formatMoney(rules.max_cents)}</span></div>
          <div><span className="text-navy-400">Fee:</span> <span className="text-white font-medium">{(rules.fee_bps / 100).toFixed(2)}% + {formatMoney(rules.flat_fee_cents)}</span></div>
          <div><span className="text-navy-400">Lock:</span> <span className="text-white font-medium">{rules.lock_days} days</span></div>
        </div>
      )}

      <div className="flex gap-2 mb-6">
        {["requested", "approved", "paid", "rejected", "all"].map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              filter === f ? "bg-gold-500/15 text-gold-400" : "bg-navy-800 text-navy-300 hover:text-white"
            }`}
          >
            {f.charAt(0).toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>

      {withdrawals.length === 0 ? (
        <div className="card"><p className="text-sm text-navy-400">No withdrawals matching this filter.</p></div>
      ) : (
        <div className="card !p-0 table-container">
          <table>
            <thead>
              <tr><th>Date</th><th>User</th><th>Amount</th><th>Fee</th><th>Net</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {withdrawals.map((w) => (
                <tr key={w.id}>
                  <td className="whitespace-nowrap">{formatDateTime(w.created_at)}</td>
                  <td>
                    <div className="text-white font-medium">{w.profiles?.full_name || "—"}</div>
                    <div className="text-xs text-navy-400">{w.profiles?.email}</div>
                  </td>
                  <td className="font-semibold text-white">{formatMoney(w.amount_cents)}</td>
                  <td className="text-red-400">{formatMoney(w.fee_cents)}</td>
                  <td className="text-emerald-400 font-semibold">{formatMoney(w.net_cents)}</td>
                  <td><span className={statusColor(w.status)}>{w.status}</span></td>
                  <td>
                    <div className="flex gap-2">
                      {w.status === "requested" && (
                        <>
                          <button onClick={() => reviewWithdrawal(w.id, "approved")} disabled={processing === w.id} className="text-xs font-medium text-emerald-400 hover:text-emerald-300">Approve</button>
                          <button onClick={() => reviewWithdrawal(w.id, "rejected")} disabled={processing === w.id} className="text-xs font-medium text-red-400 hover:text-red-300">Reject</button>
                        </>
                      )}
                      {w.status === "approved" && (
                        <button onClick={() => reviewWithdrawal(w.id, "paid")} disabled={processing === w.id} className="text-xs font-medium text-gold-400 hover:text-gold-300">Mark Paid</button>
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
