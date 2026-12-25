"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { EmptyState, FieldHint, rowBtn } from "../_components/ui";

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
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        <div className="lg:col-span-2">
          {games.length === 0 ? (
            <EmptyState>No games configured. Create the first one.</EmptyState>
          ) : (
            <div className="card p-0! table-container">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th className="text-right">House Edge</th>
                    <th className="text-right">Min Bet</th>
                    <th className="text-right">Max Bet</th>
                    <th>Status</th>
                    <th className="text-right"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {games.map((g) => (
                    <tr key={g.id} className={editing?.id === g.id ? "[&>td]:bg-amber-50" : undefined}>
                      <td>
                        <div className="text-metal-900 font-medium">{g.name}</div>
                        <div className="font-mono text-xs text-metal-500">{g.slug}</div>
                      </td>
                      <td className="text-right tabular-nums">{(g.house_edge_bps / 100).toFixed(2)}%</td>
                      <td className="text-right whitespace-nowrap tabular-nums">{formatMoney(g.min_bet_cents)}</td>
                      <td className="text-right whitespace-nowrap tabular-nums">{formatMoney(g.max_bet_cents)}</td>
                      <td>{g.enabled ? <span className="badge-success">Live</span> : <span className="badge-neutral">Off</span>}</td>
                      <td className="text-right">
                        <div className="inline-flex gap-2">
                          <button onClick={() => { setEditing(g); setForm({ slug: g.slug, name: g.name, houseEdge: String(g.house_edge_bps / 100), minBet: String(g.min_bet_cents / 100), maxBet: String(g.max_bet_cents / 100) }); }} className={rowBtn("neutral")}>Edit</button>
                          <button onClick={() => toggleEnabled(g.id, g.enabled)} className={rowBtn(g.enabled ? "danger" : "approve")}>{g.enabled ? "Disable" : "Enable"}</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="card lg:sticky lg:top-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-sm font-semibold text-metal-900">{editing ? "Edit" : "New"} Game</h2>
            {editing && <span className="badge-warning">Editing</span>}
          </div>
          <form onSubmit={save} className="space-y-4">
            <div>
              <label htmlFor="cg-slug" className="label">Slug</label>
              <input id="cg-slug" type="text" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} className="input-field text-sm font-mono" required aria-describedby="cg-slug-hint" />
              <FieldHint id="cg-slug-hint">Identifier the game code uses, e.g. dice. Changing it unlinks the game.</FieldHint>
            </div>
            <div>
              <label htmlFor="cg-name" className="label">Name</label>
              <input id="cg-name" type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input-field text-sm" required />
            </div>
            <div>
              <label htmlFor="cg-edge" className="label">House Edge (%)</label>
              <input id="cg-edge" type="number" min="0" max="50" step="0.01" value={form.houseEdge} onChange={(e) => setForm({ ...form, houseEdge: e.target.value })} className="input-field text-sm tabular-nums" required aria-describedby="cg-edge-hint" />
              <FieldHint id="cg-edge-hint">Share of each stake the platform keeps on average.</FieldHint>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cg-min" className="label">Min Bet (FCFA)</label>
                <input id="cg-min" type="number" min="100" step="100" value={form.minBet} onChange={(e) => setForm({ ...form, minBet: e.target.value })} className="input-field text-sm tabular-nums" required />
              </div>
              <div>
                <label htmlFor="cg-max" className="label">Max Bet (FCFA)</label>
                <input id="cg-max" type="number" min="100" step="100" value={form.maxBet} onChange={(e) => setForm({ ...form, maxBet: e.target.value })} className="input-field text-sm tabular-nums" required />
              </div>
            </div>
            <button type="submit" className="btn-gold w-full text-sm py-2.5!">{editing ? "Update" : "Create Game"}</button>
          </form>
        </div>
      </div>
    </div>
  );
}
