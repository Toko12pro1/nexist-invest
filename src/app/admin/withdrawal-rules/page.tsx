"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";

export default function AdminWithdrawalRulesPage() {
  const [rules, setRules] = useState<any>(null);
  const [form, setForm] = useState({ min: "", max: "", feeBps: "", flatFee: "", lockDays: "", kycThreshold: "", conditions: "" });
  const [saved, setSaved] = useState(false);

  useEffect(() => { load(); }, []);

  async function load() {
    const supabase = createClient();
    const { data } = await supabase.from("withdrawal_rules").select("*").single();
    if (data) {
      setRules(data);
      setForm({
        min: String(data.min_cents / 100),
        max: String(data.max_cents / 100),
        feeBps: String(data.fee_bps / 100),
        flatFee: String(data.flat_fee_cents / 100),
        lockDays: String(data.lock_days),
        kycThreshold: String(data.kyc_threshold_cents / 100),
        conditions: data.conditions_text,
      });
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    await supabase.from("withdrawal_rules").update({
      min_cents: Math.round(parseFloat(form.min) * 100),
      max_cents: Math.round(parseFloat(form.max) * 100),
      fee_bps: Math.round(parseFloat(form.feeBps) * 100),
      flat_fee_cents: Math.round(parseFloat(form.flatFee) * 100),
      lock_days: parseInt(form.lockDays),
      kyc_threshold_cents: Math.round(parseFloat(form.kycThreshold) * 100),
      conditions_text: form.conditions,
      updated_at: new Date().toISOString(),
    }).eq("id", 1);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  }

  if (!rules) return <div className="flex items-center justify-center h-64"><div className="w-8 h-8 border-2 border-gold-500 border-t-transparent rounded-full animate-spin" /></div>;

  return (
    <div>
      <div className="page-header">
        <h1>Withdrawal Rules</h1>
        <p>Configure withdrawal limits, fees, and conditions.</p>
      </div>

      <div className="max-w-2xl">
        {saved && (
          <div className="mb-6 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-sm text-emerald-400">Rules updated.</div>
        )}

        <form onSubmit={save} className="card space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <div><label className="label">Min Withdrawal (USD)</label><input type="number" min="0" step="0.01" value={form.min} onChange={(e) => setForm({ ...form, min: e.target.value })} className="input-field" required /></div>
            <div><label className="label">Max Withdrawal (USD)</label><input type="number" min="0" step="0.01" value={form.max} onChange={(e) => setForm({ ...form, max: e.target.value })} className="input-field" required /></div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div><label className="label">Fee (%)</label><input type="number" min="0" step="0.01" value={form.feeBps} onChange={(e) => setForm({ ...form, feeBps: e.target.value })} className="input-field" required /></div>
            <div><label className="label">Flat Fee (USD)</label><input type="number" min="0" step="0.01" value={form.flatFee} onChange={(e) => setForm({ ...form, flatFee: e.target.value })} className="input-field" required /></div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div><label className="label">Lock Days After Deposit</label><input type="number" min="0" value={form.lockDays} onChange={(e) => setForm({ ...form, lockDays: e.target.value })} className="input-field" required /></div>
            <div><label className="label">KYC Threshold (USD)</label><input type="number" min="0" step="0.01" value={form.kycThreshold} onChange={(e) => setForm({ ...form, kycThreshold: e.target.value })} className="input-field" required /></div>
          </div>
          <div>
            <label className="label">Conditions Text (shown to user)</label>
            <textarea value={form.conditions} onChange={(e) => setForm({ ...form, conditions: e.target.value })} rows={4} className="input-field resize-y" placeholder="Terms the user must accept before withdrawing..." />
          </div>
          <button type="submit" className="btn-primary w-full">Save Rules</button>
        </form>
      </div>
    </div>
  );
}
