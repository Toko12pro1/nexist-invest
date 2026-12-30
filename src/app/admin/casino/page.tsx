"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatDate, formatMoney } from "@/lib/utils";
import { EmptyState, FieldHint, rowBtn } from "../_components/ui";

const EMPTY_FORM = { slug: "dice", name: "Dice", houseEdge: "2", minBet: "100", maxBet: "50000", maxWin: "", dailyCap: "" };

/** Whole francs typed in a box -> cents, or null when the box is empty. */
function optionalCents(value: string): number | null {
  const v = value.trim();
  return v === "" ? null : Math.round(parseFloat(v) * 100);
}

export default function AdminCasinoPage() {
  const [games, setGames] = useState<any[]>([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editing, setEditing] = useState<any>(null);
  const [error, setError] = useState("");
  const [houseKeeps, setHouseKeeps] = useState("100");
  const [runs, setRuns] = useState<any[]>([]);
  const [cashbackBusy, setCashbackBusy] = useState(false);
  const [cashbackNote, setCashbackNote] = useState<{ ok: boolean; text: string } | null>(null);
  const isWheel = form.slug.trim() === "wheel";
  const keepsPercent = Number.parseFloat(houseKeeps);
  const playersGet = Number.isFinite(keepsPercent) ? Math.max(0, Math.min(100, 100 - keepsPercent)) : 0;

  useEffect(() => { load(); }, []);

  async function load() {
    const supabase = createClient();
    const [gamesRes, settingsRes, runsRes] = await Promise.all([
      supabase.from("casino_games").select("*").order("created_at"),
      supabase.from("casino_cashback_settings").select("house_keeps_bps").maybeSingle(),
      supabase.from("casino_cashback_runs").select("*").order("run_date", { ascending: false }).limit(7),
    ]);
    setGames(gamesRes.data || []);
    if (settingsRes.data) setHouseKeeps(String(settingsRes.data.house_keeps_bps / 100));
    setRuns(runsRes.data || []);
  }

  async function saveCashback(e: React.FormEvent) {
    e.preventDefault();
    setCashbackNote(null);
    setCashbackBusy(true);
    const supabase = createClient();
    const { error: dbError } = await supabase.rpc("admin_set_casino_cashback", {
      p_house_keeps_bps: Math.round(keepsPercent * 100),
    });
    setCashbackBusy(false);
    if (dbError) { setCashbackNote({ ok: false, text: dbError.message }); return; }
    setCashbackNote({ ok: true, text: `Saved. The house keeps ${keepsPercent}% of each day's casino profit.` });
    load();
  }

  async function runCashbackNow() {
    setCashbackNote(null);
    setCashbackBusy(true);
    const supabase = createClient();
    const { data, error: dbError } = await supabase.rpc("admin_run_casino_cashback");
    setCashbackBusy(false);
    if (dbError) { setCashbackNote({ ok: false, text: dbError.message }); return; }
    const paid = data?.cashback_cents ?? 0;
    setCashbackNote({
      ok: true,
      text: paid > 0
        ? `Paid ${formatMoney(paid)} back to ${data.player_count} player(s).`
        : "Nothing to pay back: no day was waiting, or the house made no profit.",
    });
    load();
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const houseEdgeBps = Math.round(parseFloat(form.houseEdge) * 100);
    if (isWheel && (houseEdgeBps < 0 || houseEdgeBps > 1000)) {
      setError("The Money Wheel's odds table works for a house edge from 0 to 10%.");
      return;
    }
    const supabase = createClient();
    const payload = {
      slug: form.slug,
      name: form.name,
      house_edge_bps: houseEdgeBps,
      min_bet_cents: Math.round(parseFloat(form.minBet) * 100),
      max_bet_cents: Math.round(parseFloat(form.maxBet) * 100),
      // Only the wheel enforces these two; other games keep them empty.
      max_win_cents: isWheel ? optionalCents(form.maxWin) : null,
      daily_payout_cap_cents: isWheel ? optionalCents(form.dailyCap) : null,
    };
    const { error: dbError } = editing
      ? await supabase.from("casino_games").update(payload).eq("id", editing.id)
      : await supabase.from("casino_games").insert(payload);
    if (dbError) { setError(dbError.message); return; }
    setForm(EMPTY_FORM);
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
                    <th className="text-right">Caps</th>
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
                      <td className="text-right whitespace-nowrap text-xs tabular-nums text-metal-500">
                        {g.slug === "wheel" ? (
                          <>
                            <div>Win/spin: {g.max_win_cents ? formatMoney(g.max_win_cents) : "none"}</div>
                            <div>Daily net: {g.daily_payout_cap_cents ? formatMoney(g.daily_payout_cap_cents) : "none"}</div>
                          </>
                        ) : "—"}
                      </td>
                      <td>{g.enabled ? <span className="badge-success">Live</span> : <span className="badge-neutral">Off</span>}</td>
                      <td className="text-right">
                        <div className="inline-flex gap-2">
                          <button onClick={() => { setError(""); setEditing(g); setForm({ slug: g.slug, name: g.name, houseEdge: String(g.house_edge_bps / 100), minBet: String(g.min_bet_cents / 100), maxBet: String(g.max_bet_cents / 100), maxWin: g.max_win_cents ? String(g.max_win_cents / 100) : "", dailyCap: g.daily_payout_cap_cents ? String(g.daily_payout_cap_cents / 100) : "" }); }} className={rowBtn("neutral")}>Edit</button>
                          <button onClick={() => toggleEnabled(g.id, g.enabled)} className={rowBtn(g.enabled ? "danger" : "approve")}>{g.enabled ? "Disable" : "Enable"}</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <form onSubmit={saveCashback} className="card mt-6">
            <h2 className="text-sm font-semibold text-metal-900">Daily cashback</h2>
            <p className="mt-1 text-sm text-metal-500">
              Every morning the platform looks at the day before. If the casino made a profit that day, the house keeps
              the share you set here and the rest is paid back to the players who lost money, in proportion to what each
              of them lost. On a day the casino lost money nothing is paid back, so the house never ends a day in the red.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="cb-keeps" className="label">House keeps (%)</label>
                <input
                  id="cb-keeps"
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  value={houseKeeps}
                  onChange={(e) => setHouseKeeps(e.target.value)}
                  className="input-field text-sm tabular-nums"
                  required
                  aria-describedby="cb-keeps-hint"
                />
                <FieldHint id="cb-keeps-hint">100% = no cashback. 70% means players share 30% of the day&apos;s profit.</FieldHint>
              </div>
              <div>
                <span className="label">Players get back</span>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">{playersGet}%</p>
                <p className="text-sm text-metal-500">of each day&apos;s casino profit</p>
              </div>
            </div>
            {cashbackNote && (
              <p role="status" className={`mt-4 rounded-lg px-3 py-2 text-sm ${cashbackNote.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
                {cashbackNote.text}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="submit" disabled={cashbackBusy} className="btn-primary text-sm py-2.5!">
                {cashbackBusy ? "Saving..." : "Save share"}
              </button>
              <button type="button" onClick={runCashbackNow} disabled={cashbackBusy} className="btn-secondary text-sm py-2.5!">
                Run now
              </button>
            </div>
            <p className="mt-3 text-xs text-metal-500">
              Only real-money rounds count. While the games are in demo mode nothing is paid back, because demo play
              never touches a wallet.
            </p>

            {runs.length > 0 && (
              <div className="table-container mt-5">
                <table>
                  <thead>
                    <tr>
                      <th>Day</th>
                      <th className="text-right">Casino profit</th>
                      <th className="text-right">Paid back</th>
                      <th className="text-right">Players</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.map((r) => (
                      <tr key={r.run_date}>
                        <td className="whitespace-nowrap text-metal-600">{formatDate(r.run_date)}</td>
                        <td className="text-right whitespace-nowrap tabular-nums text-metal-900">{formatMoney(r.house_profit_cents)}</td>
                        <td className="text-right whitespace-nowrap tabular-nums text-emerald-700">{formatMoney(r.cashback_cents)}</td>
                        <td className="text-right tabular-nums text-metal-600">{r.player_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </form>
        </div>
        <div className="card lg:sticky lg:top-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-sm font-semibold text-metal-900">{editing ? "Edit" : "New"} Game</h2>
            {editing && <span className="badge-warning">Editing</span>}
          </div>
          {error && <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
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
              <input id="cg-edge" type="number" min="0" max={isWheel ? "10" : "50"} step="0.01" value={form.houseEdge} onChange={(e) => setForm({ ...form, houseEdge: e.target.value })} className="input-field text-sm tabular-nums" required aria-describedby="cg-edge-hint" />
              <FieldHint id="cg-edge-hint">
                Share of each stake the platform keeps on average.
                {isWheel && " Money Wheel: 0 to 10%. The odds table is recomputed from it so the return to player is exactly 100% minus the edge."}
              </FieldHint>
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
            {isWheel && (
              <>
                <div>
                  <label htmlFor="cg-maxwin" className="label">Max Win per Spin (FCFA)</label>
                  <input id="cg-maxwin" type="number" min="100" step="100" value={form.maxWin} onChange={(e) => setForm({ ...form, maxWin: e.target.value })} className="input-field text-sm tabular-nums" placeholder="No cap" aria-describedby="cg-maxwin-hint" />
                  <FieldHint id="cg-maxwin-hint">A larger result is paid at this amount; players see the cap. Keep it at least 10 x the max bet so it never lowers the return to player.</FieldHint>
                </div>
                <div>
                  <label htmlFor="cg-dailycap" className="label">Daily Net Payout Cap (FCFA)</label>
                  <input id="cg-dailycap" type="number" min="100" step="100" value={form.dailyCap} onChange={(e) => setForm({ ...form, dailyCap: e.target.value })} className="input-field text-sm tabular-nums" placeholder="No cap" aria-describedby="cg-dailycap-hint" />
                  <FieldHint id="cg-dailycap-hint">All players, last 24 hours: wheel payouts minus stakes. A spin whose best result would pass it is refused. Empty = no cap.</FieldHint>
                </div>
              </>
            )}
            <button type="submit" className="btn-gold w-full text-sm py-2.5!">{editing ? "Update" : "Create Game"}</button>
          </form>
        </div>
      </div>
    </div>
  );
}
