"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDate, statusColor } from "@/lib/utils";
import { formatPhone } from "@/lib/phone";
import { EmptyState, FieldHint, SectionTitle } from "../_components/ui";

export default function AdminPayoutsPage() {
  // Today in the admin's own time zone (toISOString() would give the UTC date, i.e. yesterday just after midnight in Cameroon).
  const [date, setDate] = useState(() => new Date().toLocaleDateString("en-CA"));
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
    const { data, error } = await supabase.rpc("preview_payouts", { p_date: date });
    if (error) alert(`Could not calculate payouts: ${error.message}`);
    const items = data || [];
    setPreview(items);
    setTotalPreview(items.reduce((s: number, p: any) => s + (p.amount_cents || 0), 0));
    setLoading(false);
  }

  async function confirmPayouts() {
    setConfirming(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.rpc("confirm_payouts", { p_date: date, p_admin_id: user?.id });
    setConfirming(false);
    if (error) {
      // Keep the preview on screen so the admin can see what was not paid.
      alert(`Payouts were NOT confirmed: ${error.message}`);
      return;
    }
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
        <div className="lg:col-span-2 space-y-6">
          <div className="card">
            <h2 className="text-sm font-semibold text-metal-900 mb-4">Run Payout Calculation</h2>
            <label htmlFor="payout-date" className="label">Payout date</label>
            <div className="flex flex-wrap gap-3">
              <input id="payout-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input-field py-2.5 flex-1 min-w-48" aria-describedby="payout-date-hint" />
              <button onClick={previewPayouts} disabled={loading} className="btn-gold text-sm py-2.5! disabled:opacity-50 disabled:cursor-not-allowed">
                {loading ? "Calculating..." : "Preview"}
              </button>
            </div>
            <FieldHint id="payout-date-hint">Preview first. Nothing is credited until you confirm the batch.</FieldHint>
          </div>

          {preview.length > 0 && (
            <div className="card p-0!">
              <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-metal-100">
                <h2 className="text-sm font-semibold text-metal-900">
                  Preview <span className="ml-1 badge-neutral tabular-nums">{preview.length} payouts</span>
                </h2>
                <div className="text-sm text-metal-600">
                  Total <span className="ml-1 text-base font-semibold text-emerald-700 tabular-nums">{formatMoney(totalPreview)}</span>
                </div>
              </div>
              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Phone</th>
                      <th>Machine</th>
                      <th>Cycle</th>
                      <th className="text-right">Return</th>
                      <th className="text-right">Capital returned</th>
                      <th className="text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.map((p: any, i: number) => {
                      // preview_payouts: the "email" column holds the phone; amount_cents already includes principal_cents.
                      const principal = Number(p.principal_cents || 0);
                      const total = Number(p.amount_cents || 0);
                      return (
                        <tr key={p.user_machine_id || i}>
                          <td className="text-metal-900 whitespace-nowrap tabular-nums">{formatPhone(p.email) || p.user_id}</td>
                          <td>{p.machine_name || p.machine_id}</td>
                          <td className="whitespace-nowrap tabular-nums">{p.cycle_no && p.term_cycles ? `${p.cycle_no} of ${p.term_cycles}` : "—"}</td>
                          <td className="text-right whitespace-nowrap tabular-nums">{formatMoney(total - principal)}</td>
                          <td className="text-right whitespace-nowrap tabular-nums">
                            {principal > 0 ? <span className="text-amber-700 font-semibold">{formatMoney(principal)}</span> : <span className="text-metal-500">—</span>}
                          </td>
                          <td className="text-right whitespace-nowrap tabular-nums text-emerald-700 font-semibold">{formatMoney(total)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="px-6 py-4 border-t border-metal-100 bg-metal-50 rounded-b-2xl">
                <button onClick={confirmPayouts} disabled={confirming} className="btn-primary w-full">
                  {confirming ? "Confirming..." : `Confirm & Credit ${preview.length} Payouts`}
                </button>
                <p className="mt-2 text-center text-xs text-metal-500">Credits every wallet listed above for {date}.</p>
              </div>
            </div>
          )}
        </div>

        <div>
          <SectionTitle className="mb-3">Past Batches</SectionTitle>
          {batches.length === 0 ? (
            <EmptyState>No payout batches yet.</EmptyState>
          ) : (
            <div className="card p-0! divide-y divide-metal-100">
              {batches.map((b) => (
                <div key={b.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-metal-900">{formatDate(b.payout_date)}</div>
                    <span className={`${statusColor(b.status)} capitalize mt-1`}>{b.status}</span>
                  </div>
                  <span className="text-sm font-semibold text-emerald-700 tabular-nums whitespace-nowrap">{formatMoney(b.total_cents)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
