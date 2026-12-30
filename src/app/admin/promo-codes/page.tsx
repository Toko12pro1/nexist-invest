"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDate } from "@/lib/utils";
import { EmptyState, FieldHint, rowBtn } from "../_components/ui";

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
    const { error } = await supabase.from("promo_codes").insert({
      code: form.code.toUpperCase(),
      kind: form.kind,
      waiver_bps: form.kind === "fee_waiver" ? parseInt(form.waiverBps) : 0,
      bonus_cents: form.kind === "bonus_credit" ? Math.round(parseFloat(form.bonusCents) * 100) : 0,
      max_uses: form.maxUses ? parseInt(form.maxUses) : null,
      expires_at: form.expiresAt || null,
    });
    if (error) { alert(`Could not create this promo code: ${error.message}`); return; }
    setForm({ code: "", kind: "fee_waiver", waiverBps: "10000", bonusCents: "0", maxUses: "", expiresAt: "" });
    load();
  }

  async function toggleActive(id: string, active: boolean) {
    const supabase = createClient();
    const { error } = await supabase.from("promo_codes").update({ active: !active }).eq("id", id);
    if (error) { alert(`Could not change this promo code: ${error.message}`); return; }
    load();
  }

  return (
    <div>
      <div className="page-header">
        <h1>Promo Codes</h1>
        <p>Create and manage promotional codes for fee waivers and bonuses.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        <div className="lg:col-span-2">
          {promos.length === 0 ? (
            <EmptyState>No promo codes yet.</EmptyState>
          ) : (
            <div className="card p-0! table-container">
              <table>
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Type</th>
                    <th className="text-right">Value</th>
                    <th className="text-right">Uses</th>
                    <th>Expires</th>
                    <th>Status</th>
                    <th className="text-right"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {promos.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <span className="font-mono font-semibold text-metal-900 bg-amber-50 ring-1 ring-amber-200 rounded px-2 py-0.5">{p.code}</span>
                      </td>
                      <td className="capitalize whitespace-nowrap">{p.kind.replace(/_/g, " ")}</td>
                      <td className="text-right whitespace-nowrap tabular-nums font-medium text-metal-900">
                        {p.kind === "fee_waiver" ? `${(p.waiver_bps / 100).toFixed(0)}% off` : formatMoney(p.bonus_cents)}
                      </td>
                      <td className="text-right tabular-nums">{p.uses}{p.max_uses ? ` / ${p.max_uses}` : ""}</td>
                      <td className="whitespace-nowrap">{p.expires_at ? formatDate(p.expires_at) : "Never"}</td>
                      <td>{p.active ? <span className="badge-success">Active</span> : <span className="badge-neutral">Inactive</span>}</td>
                      <td className="text-right">
                        <button onClick={() => toggleActive(p.id, p.active)} className={rowBtn(p.active ? "danger" : "approve")}>
                          {p.active ? "Disable" : "Enable"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card lg:sticky lg:top-6">
          <h2 className="text-sm font-semibold text-metal-900 mb-4">New Promo Code</h2>
          <form onSubmit={create} className="space-y-4">
            <div>
              <label htmlFor="pc-code" className="label">Code</label>
              <input id="pc-code" type="text" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="input-field text-sm uppercase font-mono" placeholder="e.g. NOFEE2024" required aria-describedby="pc-code-hint" />
              <FieldHint id="pc-code-hint">Saved in upper case. Users type it at checkout.</FieldHint>
            </div>
            <div>
              <label htmlFor="pc-kind" className="label">Type</label>
              <select id="pc-kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className="input-field text-sm">
                <option value="fee_waiver">Fee Waiver</option>
                <option value="bonus_credit">Bonus Credit</option>
              </select>
            </div>
            {form.kind === "fee_waiver" && (
              <div>
                <label htmlFor="pc-waiver" className="label">Waiver (% of fee)</label>
                <input id="pc-waiver" type="number" min="1" max="100" value={String(parseInt(form.waiverBps) / 100)} onChange={(e) => setForm({ ...form, waiverBps: String(parseFloat(e.target.value) * 100) })} className="input-field text-sm tabular-nums" required aria-describedby="pc-waiver-hint" />
                <FieldHint id="pc-waiver-hint">Share of the withdrawal fee removed. 100 = the fee is fully waived.</FieldHint>
              </div>
            )}
            {form.kind === "bonus_credit" && (
              <div>
                <label htmlFor="pc-bonus" className="label">Bonus (FCFA)</label>
                <input id="pc-bonus" type="number" min="1" step="1" value={form.bonusCents} onChange={(e) => setForm({ ...form, bonusCents: e.target.value })} className="input-field text-sm tabular-nums" required aria-describedby="pc-bonus-hint" />
                <FieldHint id="pc-bonus-hint">Credited once to the wallet when the code is redeemed.</FieldHint>
              </div>
            )}
            <div>
              <label htmlFor="pc-max" className="label">Max Uses</label>
              <input id="pc-max" type="number" min="1" value={form.maxUses} onChange={(e) => setForm({ ...form, maxUses: e.target.value })} className="input-field text-sm tabular-nums" aria-describedby="pc-max-hint" />
              <FieldHint id="pc-max-hint">Total redemptions allowed. Blank = unlimited.</FieldHint>
            </div>
            <div>
              <label htmlFor="pc-expires" className="label">Expires At</label>
              <input id="pc-expires" type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} className="input-field text-sm" aria-describedby="pc-expires-hint" />
              <FieldHint id="pc-expires-hint">Optional. Blank = the code never expires.</FieldHint>
            </div>
            <button type="submit" className="btn-gold w-full text-sm py-2.5!">Create Code</button>
          </form>
        </div>
      </div>
    </div>
  );
}
