"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";

export default function AdminCasinoPage() {
  const [games, setGames] = useState<any[]>([]);
  const [form, setForm] = useState({ slug: "dice", name: "Dice", houseEdge: "2", minBet: "500", maxBet: "100000" });
  const [editing, setEditing] = useState<any>(null);

  useEffect(() => { load(); }, []);

  async function load() {
    const supabase = createClient();
    const { data } = await supabase.from("casino_games").select("*").order("created_at");
    setGames(data || []);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const payload = {
      slug: form.slug,
      name: form.name,
      house_edge_bps: Math.round(parseFloat(form.houseEdge) * 100),
      min_bet_cents: Math.round(parseFloat(form.minBet) * 100),
      max_bet_cents: Math.round(parseFloat(form.maxBet) * 100),
    };
    if (editing) {
      await supabase.from("casino_games").update(payload).eq("id", editing.id);
    } else {
      await supabase.from("casino_games").insert(payload);
    }
    setForm({ slug: "dice", name: "Dice", houseEdge: "2", minBet: "500", maxBet: "100000" });
    setEditing(null);
    load();
  }

  async function toggleEnabled(id: string, enabled: boolean) {
    const supabase = createClient();
    await supabase.from("casino_games").update({ enabled: !enabled }).eq("id", id);
    load();
  }

  return (
    <div>
      <div className="page-header"><h1>Casino Games</h1><p>Configure provably fair games, house edge, and bet limits.</p></div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2">
          {games.length === 0 ? (
            <div className="card"><p className="text-sm text-navy-400">No games configured. Create the first one.</p></div>
          ) : (
            <div className="card !p-0 table-container">
              <table>
                <thead><tr><th>Name</th><th>House Edge</th><th>Min Bet</th><th>Max Bet</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  {games.map((g) => (
                    <tr key={g.id}>
                      <td className="text-white font-medium">{g.name}</td>
                      <td>{(g.house_edge_bps / 100).toFixed(2)}%</td>
                      <td>{formatMoney(g.min_bet_cents)}</td>
                      <td>{formatMoney(g.max_bet_cents)}</td>
                      <td>{g.enabled ? <span className="badge-success">Live</span> : <span className="badge-neutral">Off</span>}</td>
                      <td>
                        <div className="flex gap-2">
                          <button onClick={() => { setEditing(g); setForm({ slug: g.slug, name: g.name, houseEdge: String(g.house_edge_bps / 100), minBet: String(g.min_bet_cents / 100), maxBet: String(g.max_bet_cents / 100) }); }} className="text-xs text-gold-400">Edit</button>
                          <button onClick={() => toggleEnabled(g.id, g.enabled)} className="text-xs text-navy-400 hover:text-white">{g.enabled ? "Disable" : "Enable"}</button>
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
          <h2 className="text-sm font-semibold text-white mb-4">{editing ? "Edit" : "New"} Game</h2>
          <form onSubmit={save} className="space-y-4">
            <div><label className="label">Slug</label><input type="text" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} className="input-field text-sm" required /></div>
            <div><label className="label">Name</label><input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input-field text-sm" required /></div>
            <div><label className="label">House Edge (%)</label><input type="number" min="0" max="50" step="0.01" value={form.houseEdge} onChange={(e) => setForm({ ...form, houseEdge: e.target.value })} className="input-field text-sm" required /></div>
            <div><label className="label">Min Bet (FCFA)</label><input type="number" min="100" step="100" value={form.minBet} onChange={(e) => setForm({ ...form, minBet: e.target.value })} className="input-field text-sm" required /></div>
            <div><label className="label">Max Bet (FCFA)</label><input type="number" min="100" step="100" value={form.maxBet} onChange={(e) => setForm({ ...form, maxBet: e.target.value })} className="input-field text-sm" required /></div>
            <button type="submit" className="btn-gold w-full text-sm !py-2">{editing ? "Update" : "Create Game"}</button>
          </form>
        </div>
      </div>
    </div>
  );
}
