"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDate } from "@/lib/utils";

export default function AdminPromoCodesPage() {
  const [promos, setPromos] = useState<any[]>([]);
  const [form, setForm] = useState({ code: "", kind: "fee_waiver", waiverBps: "10000", bonusCents: "0", maxUses: "", expiresAt: "" });

  useEffect(() => { load(); }, []);

  async function load() {
    const supabase = createClient();
    const { data } = await supabase.from("promo_codes").select("*").order("created_at", { ascending: false });
    setPromos(data || []);
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    await supabase.from("promo_codes").insert({
      code: form.code.toUpperCase(),
      kind: form.kind,
      waiver_bps: form.kind === "fee_waiver" ? parseInt(form.waiverBps) : 0,
      bonus_cents: form.kind === "bonus_credit" ? Math.round(parseFloat(form.bonusCents) * 100) : 0,
      max_uses: form.maxUses ? parseInt(form.maxUses) : null,
      expires_at: form.expiresAt || null,
    });
    setForm({ code: "", kind: "fee_waiver", waiverBps: "10000", bonusCents: "0", maxUses: "", expiresAt: "" });
    load();
  }

  async function toggleActive(id: string, active: boolean) {
    const supabase = createClient();
    await supabase.from("promo_codes").update({ active: !active }).eq("id", id);
    load();
  }

  return (
    <div>
      <div className="page-header">
        <h1>Promo Codes</h1>
        <p>Create and manage promotional codes for fee waivers and bonuses.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2">
          {promos.length === 0 ? (
            <div className="card"><p className="text-sm text-navy-400">No promo codes yet.</p></div>
          ) : (
            <div className="card !p-0 table-container">
              <table>
                <thead><tr><th>Code</th><th>Type</th><th>Value</th><th>Uses</th><th>Expires</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  {promos.map((p) => (
                    <tr key={p.id}>
                      <td className="font-mono font-semibold text-gold-400">{p.code}</td>
                      <td className="capitalize">{p.kind.replace(/_/g, " ")}</td>
                      <td>{p.kind === "fee_waiver" ? `${(p.waiver_bps / 100).toFixed(0)}% off` : formatMoney(p.bonus_cents)}</td>
                      <td>{p.uses}{p.max_uses ? ` / ${p.max_uses}` : ""}</td>
                      <td>{p.expires_at ? formatDate(p.expires_at) : "Never"}</td>
                      <td>{p.active ? <span className="badge-success">Active</span> : <span className="badge-neutral">Inactive</span>}</td>
                      <td><button onClick={() => toggleActive(p.id, p.active)} className="text-xs text-navy-400 hover:text-white">{p.active ? "Disable" : "Enable"}</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <h2 className="text-sm font-semibold text-white mb-4">New Promo Code</h2>
          <form onSubmit={create} className="space-y-4">
            <div><label className="label">Code</label><input type="text" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="input-field text-sm uppercase" placeholder="e.g. NOFEE2024" required /></div>
            <div>
              <label className="label">Type</label>
              <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className="input-field text-sm">
                <option value="fee_waiver">Fee Waiver</option>
                <option value="bonus_credit">Bonus Credit</option>
              </select>
            </div>
            {form.kind === "fee_waiver" && (
              <div><label className="label">Waiver (% of fee)</label><input type="number" min="1" max="100" value={String(parseInt(form.waiverBps) / 100)} onChange={(e) => setForm({ ...form, waiverBps: String(parseFloat(e.target.value) * 100) })} className="input-field text-sm" required /></div>
            )}
            {form.kind === "bonus_credit" && (
              <div><label className="label">Bonus (USD)</label><input type="number" min="0.01" step="0.01" value={form.bonusCents} onChange={(e) => setForm({ ...form, bonusCents: e.target.value })} className="input-field text-sm" required /></div>
            )}
            <div><label className="label">Max Uses <span className="text-navy-500">(blank = unlimited)</span></label><input type="number" min="1" value={form.maxUses} onChange={(e) => setForm({ ...form, maxUses: e.target.value })} className="input-field text-sm" /></div>
            <div><label className="label">Expires At <span className="text-navy-500">(optional)</span></label><input type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} className="input-field text-sm" /></div>
            <button type="submit" className="btn-gold w-full text-sm !py-2">Create Code</button>
          </form>
        </div>
      </div>
    </div>
  );
}
