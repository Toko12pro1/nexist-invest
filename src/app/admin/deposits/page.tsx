"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDateTime, statusColor } from "@/lib/utils";

export default function AdminDepositsPage() {
  const [deposits, setDeposits] = useState<any[]>([]);
  const [filter, setFilter] = useState("pending");
  const [processing, setProcessing] = useState<string | null>(null);

  useEffect(() => { load(); }, [filter]);

  async function load() {
    const supabase = createClient();
    let query = supabase.from("deposits").select("*, profiles(email, full_name)").order("created_at", { ascending: false });
    if (filter !== "all") query = query.eq("status", filter);
    const { data } = await query;
    setDeposits(data || []);
  }

  async function reviewDeposit(id: string, status: "approved" | "rejected") {
    setProcessing(id);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (status === "approved") {
      await supabase.rpc("approve_deposit", { p_deposit_id: id, p_admin_id: user?.id });
    } else {
      await supabase.from("deposits").update({
        status: "rejected",
        reviewed_by: user?.id,
        reviewed_at: new Date().toISOString(),
      }).eq("id", id);
    }

    setProcessing(null);
    load();
  }

  return (
    <div>
      <div className="page-header">
        <h1>Deposits</h1>
        <p>Review and approve user deposit requests.</p>
      </div>

      <div className="flex gap-2 mb-6">
        {["pending", "approved", "rejected", "all"].map((f) => (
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

      {deposits.length === 0 ? (
        <div className="card"><p className="text-sm text-navy-400">No deposits matching this filter.</p></div>
      ) : (
        <div className="card !p-0 table-container">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>User</th>
                <th>Amount</th>
                <th>Method</th>
                <th>Reference</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {deposits.map((d) => (
                <tr key={d.id}>
                  <td className="whitespace-nowrap">{formatDateTime(d.created_at)}</td>
                  <td>
                    <div className="text-white font-medium">{d.profiles?.full_name || "—"}</div>
                    <div className="text-xs text-navy-400">{d.profiles?.email}</div>
                  </td>
                  <td className="font-semibold text-white">{formatMoney(d.amount_cents)}</td>
                  <td className="capitalize">{d.method.replace(/_/g, " ")}</td>
                  <td className="font-mono text-xs">{d.reference}</td>
                  <td><span className={statusColor(d.status)}>{d.status}</span></td>
                  <td>
                    {d.status === "pending" && (
                      <div className="flex gap-2">
                        <button
                          onClick={() => reviewDeposit(d.id, "approved")}
                          disabled={processing === d.id}
                          className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => reviewDeposit(d.id, "rejected")}
                          disabled={processing === d.id}
                          className="text-xs font-medium text-red-400 hover:text-red-300"
                        >
                          Reject
                        </button>
                      </div>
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
