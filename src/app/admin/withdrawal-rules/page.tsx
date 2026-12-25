"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { FieldHint, Spinner } from "../_components/ui";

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
    const numbers = [form.min, form.max, form.feeBps, form.flatFee, form.lockDays, form.kycThreshold];
    if (numbers.some((v: string) => v.trim() === "" || !Number.isFinite(Number(v)) || Number(v) < 0)) {
      alert("Every number must be filled in and 0 or more. Nothing was saved.");
      return;
    }
    const supabase = createClient();
    const { error } = await supabase.from("withdrawal_rules").update({
      min_cents: Math.round(parseFloat(form.min) * 100),
      max_cents: Math.round(parseFloat(form.max) * 100),
      fee_bps: Math.round(parseFloat(form.feeBps) * 100),
      flat_fee_cents: Math.round(parseFloat(form.flatFee) * 100),
      lock_days: parseInt(form.lockDays),
      kyc_threshold_cents: Math.round(parseFloat(form.kycThreshold) * 100),
      conditions_text: form.conditions,
      updated_at: new Date().toISOString(),
    }).eq("id", 1);
    if (error) {
      alert(`Rules NOT saved: ${error.message}`);
      return;
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  }

  if (!rules) return <Spinner />;

  return (
    <div>
      <div className="page-header">
        <h1>Withdrawal Rules</h1>
        <p>Configure withdrawal limits, fees, and conditions.</p>
      </div>

      <div className="max-w-2xl">
        {saved && (
          <div role="status" className="mb-6 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-medium text-emerald-700">Rules updated.</div>
        )}

        <form onSubmit={save} className="card space-y-8">
          <fieldset className="space-y-4">
            <legend className="text-sm font-semibold text-metal-900 mb-3">Limits</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="wr-min" className="label">Min Withdrawal (FCFA)</label>
                <input id="wr-min" type="number" min="0" step="100" value={form.min} onChange={(e) => setForm({ ...form, min: e.target.value })} className="input-field tabular-nums" required />
                <FieldHint>Currently {formatMoney(rules.min_cents)}.</FieldHint>
              </div>
              <div>
                <label htmlFor="wr-max" className="label">Max Withdrawal (FCFA)</label>
                <input id="wr-max" type="number" min="0" step="100" value={form.max} onChange={(e) => setForm({ ...form, max: e.target.value })} className="input-field tabular-nums" required />
                <FieldHint>Currently {formatMoney(rules.max_cents)}.</FieldHint>
              </div>
            </div>
          </fieldset>

          <fieldset className="space-y-4 border-t border-metal-100 pt-6">
            <legend className="sr-only">Fees</legend>
            <div className="text-sm font-semibold text-metal-900">Fees</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="wr-fee" className="label">Fee (%)</label>
                <input id="wr-fee" type="number" min="0" step="0.01" value={form.feeBps} onChange={(e) => setForm({ ...form, feeBps: e.target.value })} className="input-field tabular-nums" required />
                <FieldHint>Percent of the withdrawal amount, e.g. 2.5 means 2.5%.</FieldHint>
              </div>
              <div>
                <label htmlFor="wr-flat" className="label">Flat Fee (FCFA)</label>
                <input id="wr-flat" type="number" min="0" step="100" value={form.flatFee} onChange={(e) => setForm({ ...form, flatFee: e.target.value })} className="input-field tabular-nums" required />
                <FieldHint>Added on top of the percentage fee for every withdrawal.</FieldHint>
              </div>
            </div>
          </fieldset>

          <fieldset className="space-y-4 border-t border-metal-100 pt-6">
            <legend className="sr-only">Safeguards</legend>
            <div className="text-sm font-semibold text-metal-900">Safeguards</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="wr-lock" className="label">Lock Days After Deposit</label>
                <input id="wr-lock" type="number" min="0" value={form.lockDays} onChange={(e) => setForm({ ...form, lockDays: e.target.value })} className="input-field tabular-nums" required />
                <FieldHint>Withdrawals are blocked for this many days after an approved deposit. 0 = no lock.</FieldHint>
              </div>
              <div>
                <label htmlFor="wr-kyc" className="label">KYC Threshold (FCFA)</label>
                <input id="wr-kyc" type="number" min="0" step="100" value={form.kycThreshold} onChange={(e) => setForm({ ...form, kycThreshold: e.target.value })} className="input-field tabular-nums" required />
                <FieldHint>Withdrawals at or above this amount need verified KYC. 0 = never required.</FieldHint>
              </div>
            </div>
          </fieldset>

          <div className="border-t border-metal-100 pt-6">
            <label htmlFor="wr-conditions" className="label">Conditions Text (shown to user)</label>
            <textarea id="wr-conditions" value={form.conditions} onChange={(e) => setForm({ ...form, conditions: e.target.value })} rows={4} className="input-field resize-y" placeholder="Terms the user must accept before withdrawing..." />
          </div>
          <button type="submit" className="btn-primary w-full">Save Rules</button>
        </form>
      </div>
    </div>
  );
}
