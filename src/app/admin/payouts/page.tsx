"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDate } from "@/lib/utils";

export default function AdminPayoutsPage() {
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [preview, setPreview] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [totalPreview, setTotalPreview] = useState(0);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => { loadBatches(); }, []);

  async function loadBatches() {
    const supabase = createClient();
    const { data } = await supabase.from("payout_batches").select("*").order("payout_date", { ascending: false }).limit(20);
    setBatches(data || []);
  }

  async function previewPayouts() {
    setLoading(true);
    const supabase = createClient();
    const { data } = await supabase.rpc("preview_payouts", { p_date: date });
    const items = data || [];
    setPreview(items);
    setTotalPreview(items.reduce((s: number, p: any) => s + (p.amount_cents || 0), 0));
    setLoading(false);
  }

  async function confirmPayouts() {
    setConfirming(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    await supabase.rpc("confirm_payouts", { p_date: date, p_admin_id: user?.id });
    setConfirming(false);
    setPreview([]);
    loadBatches();
  }

  return (
    <div>
      <div className="page-header">
        <h1>Payouts</h1>
        <p>Calculate and authorize machine payouts for a given date.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2">
          <div className="card mb-6">
            <h2 className="text-sm font-semibold text-white mb-4">Run Payout Calculation</h2>
            <div className="flex gap-3">
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input-field flex-1" />
              <button onClick={previewPayouts} disabled={loading} className="btn-gold text-sm !py-2">
                {loading ? "Calculating..." : "Preview"}
              </button>
            </div>
          </div>

          {preview.length > 0 && (
            <div className="card">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-white">Preview: {preview.length} payouts</h2>
                <div className="text-sm">
                  Total: <span className="text-emerald-400 font-semibold">{formatMoney(totalPreview)}</span>
                </div>
              </div>
              <div className="table-container">
                <table>
                  <thead><tr><th>User</th><th>Machine</th><th>Amount</th></tr></thead>
                  <tbody>
                    {preview.map((p: any, i: number) => (
                      <tr key={i}>
                        <td className="text-white">{p.email || p.user_id}</td>
                        <td>{p.machine_name || p.machine_id}</td>
                        <td className="text-emerald-400 font-semibold">{formatMoney(p.amount_cents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button onClick={confirmPayouts} disabled={confirming} className="btn-primary w-full mt-4">
                {confirming ? "Confirming..." : `Confirm & Credit ${preview.length} Payouts`}
              </button>
            </div>
          )}
        </div>

        <div>
          <h2 className="text-sm font-semibold text-white mb-4">Past Batches</h2>
          {batches.length === 0 ? (
            <div className="card"><p className="text-sm text-navy-400">No payout batches yet.</p></div>
          ) : (
            <div className="space-y-2">
              {batches.map((b) => (
                <div key={b.id} className="card !p-3 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium text-white">{formatDate(b.payout_date)}</div>
                    <div className="text-xs text-navy-400 capitalize">{b.status}</div>
                  </div>
                  <span className="text-sm font-semibold text-emerald-400">{formatMoney(b.total_cents)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
