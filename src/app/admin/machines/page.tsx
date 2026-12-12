"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, bpsToPercent } from "@/lib/utils";

export default function AdminMachinesPage() {
  const [machines, setMachines] = useState<any[]>([]);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState({ name: "", price: "", rate: "", period: "", max: "1" });

  useEffect(() => { load(); }, []);

  async function load() {
    const supabase = createClient();
    const { data } = await supabase.from("machines").select("*").order("created_at", { ascending: false });
    setMachines(data || []);
  }

  function editMachine(m: any) {
    setEditing(m);
    setForm({
      name: m.name,
      price: String(m.price_cents / 100),
      rate: String(m.rate_bps / 100),
      period: String(m.period_days),
      max: String(m.max_per_user),
    });
  }

  function resetForm() {
    setEditing(null);
    setForm({ name: "", price: "", rate: "", period: "", max: "1" });
  }

  async function saveMachine(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const payload = {
      name: form.name,
      price_cents: Math.round(parseFloat(form.price) * 100),
      rate_bps: Math.round(parseFloat(form.rate) * 100),
      period_days: parseInt(form.period),
      max_per_user: parseInt(form.max),
    };

    if (editing) {
      await supabase.from("machines").update(payload).eq("id", editing.id);
    } else {
      await supabase.from("machines").insert(payload);
    }

    resetForm();
    load();
  }

  async function toggleActive(id: string, active: boolean) {
    const supabase = createClient();
    await supabase.from("machines").update({ active: !active }).eq("id", id);
    load();
  }

  return (
    <div>
      <div className="page-header">
        <h1>Machines</h1>
        <p>Create and manage investment machines.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2">
          {machines.length === 0 ? (
            <div className="card"><p className="text-sm text-navy-400">No machines yet. Create one.</p></div>
          ) : (
            <div className="card !p-0 table-container">
              <table>
                <thead><tr><th>Name</th><th>Price</th><th>Rate</th><th>Period</th><th>Max</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  {machines.map((m) => (
                    <tr key={m.id}>
                      <td className="font-medium text-white">{m.name}</td>
                      <td>{formatMoney(m.price_cents)}</td>
                      <td className="text-emerald-400">{bpsToPercent(m.rate_bps)}</td>
                      <td>{m.period_days}d</td>
                      <td>{m.max_per_user}</td>
                      <td>{m.active ? <span className="badge-success">Active</span> : <span className="badge-neutral">Inactive</span>}</td>
                      <td>
                        <div className="flex gap-2">
                          <button onClick={() => editMachine(m)} className="text-xs text-gold-400 hover:text-gold-300">Edit</button>
                          <button onClick={() => toggleActive(m.id, m.active)} className="text-xs text-navy-400 hover:text-white">
                            {m.active ? "Disable" : "Enable"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <h2 className="text-sm font-semibold text-white mb-4">{editing ? "Edit Machine" : "New Machine"}</h2>
          <form onSubmit={saveMachine} className="space-y-4">
            <div><label className="label">Name</label><input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input-field text-sm" required /></div>
            <div><label className="label">Price (USD)</label><input type="number" min="0.01" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className="input-field text-sm" required /></div>
            <div><label className="label">Rate (%)</label><input type="number" min="0" step="0.01" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} className="input-field text-sm" required /></div>
            <div><label className="label">Period (days)</label><input type="number" min="1" value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} className="input-field text-sm" required /></div>
            <div><label className="label">Max Per User</label><input type="number" min="1" value={form.max} onChange={(e) => setForm({ ...form, max: e.target.value })} className="input-field text-sm" required /></div>
            <div className="flex gap-2">
              <button type="submit" className="btn-primary flex-1 text-sm !py-2">{editing ? "Update" : "Create"}</button>
              {editing && <button type="button" onClick={resetForm} className="btn-secondary flex-1 text-sm !py-2">Cancel</button>}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
