"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDateTime, statusColor } from "@/lib/utils";
import { formatPhone } from "@/lib/phone";
import { EmptyState, FilterTabs, rowBtn } from "../_components/ui";
import { PaymentMethodTag } from "../_components/PaymentMethodTag";

export default function AdminDepositsPage() {
  const [deposits, setDeposits] = useState<any[]>([]);
  const [filter, setFilter] = useState("pending");
  const [processing, setProcessing] = useState<string | null>(null);

  useEffect(() => { load(); }, [filter]);

  async function load() {
    const supabase = createClient();
    let query = supabase.from("deposits").select("*, profiles(phone, full_name)").order("created_at", { ascending: false });
    if (filter !== "all") query = query.eq("status", filter);
    const { data, error } = await query;
    if (error) alert(`Could not load deposits: ${error.message}`);
    setDeposits(data || []);
  }

  async function reviewDeposit(id: string, status: "approved" | "rejected") {
    setProcessing(id);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();

    // Report failures: a silent no-op here would leave the admin believing a deposit was credited.
    if (status === "approved") {
      const { error } = await supabase.rpc("approve_deposit", { p_deposit_id: id, p_admin_id: user?.id });
      if (error) alert(`Could not approve this deposit: ${error.message}`);
    } else {
      // Only a still-pending deposit may be rejected (guards against a double click or a parallel approval).
      const { data, error } = await supabase
        .from("deposits")
        .update({
          status: "rejected",
          reviewed_by: user?.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", id)
        .eq("status", "pending")
        .select("id");
      if (error) alert(`Could not reject this deposit: ${error.message}`);
      else if (!data || data.length === 0) alert("This deposit was already reviewed. The list has been refreshed.");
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

      <FilterTabs options={["pending", "approved", "rejected", "all"]} value={filter} onChange={setFilter} />

      {deposits.length === 0 ? (
        <EmptyState>No deposits matching this filter.</EmptyState>
      ) : (
        <div className="card p-0! table-container">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>User</th>
                <th className="text-right">Amount</th>
                <th>Method</th>
                <th>Reference</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {deposits.map((d) => (
                <tr key={d.id}>
                  <td className="whitespace-nowrap text-metal-600">{formatDateTime(d.created_at)}</td>
                  <td>
                    <div className="text-metal-900 font-medium">{d.profiles?.full_name || "—"}</div>
                    <div className="text-xs text-metal-500 tabular-nums whitespace-nowrap">{formatPhone(d.profiles?.phone)}</div>
                  </td>
                  <td className="text-right whitespace-nowrap tabular-nums font-semibold text-metal-900">{formatMoney(d.amount_cents)}</td>
                  <td><PaymentMethodTag code={d.method} /></td>
                  <td>
                    {d.reference ? (
                      <span className="font-mono text-xs text-metal-700 bg-metal-50 ring-1 ring-metal-100 rounded px-1.5 py-0.5">{d.reference}</span>
                    ) : (
                      <span className="text-metal-400">—</span>
                    )}
                  </td>
                  <td><span className={`${statusColor(d.status)} capitalize`}>{d.status}</span></td>
                  <td className="text-right">
                    {d.status === "pending" && (
                      <div className="inline-flex gap-2">
                        <button
                          onClick={() => reviewDeposit(d.id, "approved")}
                          disabled={processing === d.id}
                          className={rowBtn("approve")}
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => reviewDeposit(d.id, "rejected")}
                          disabled={processing === d.id}
                          className={rowBtn("danger")}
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
