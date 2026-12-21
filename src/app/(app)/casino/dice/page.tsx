"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";

export default function DicePage() {
  const [balance, setBalance] = useState(0);
  const [userId, setUserId] = useState("");
  const [gameId, setGameId] = useState("");
  const [minBet, setMinBet] = useState(100);
  const [maxBet, setMaxBet] = useState(10000);
  const [houseEdgeBps, setHouseEdgeBps] = useState(200);
  const [betAmount, setBetAmount] = useState("");
  const [target, setTarget] = useState(50);
  const [betOver, setBetOver] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [result, setResult] = useState<{ roll: number; won: boolean; payout: number } | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);

      const [gameRes, walletRes, historyRes] = await Promise.all([
        supabase.from("casino_games").select("*").eq("slug", "dice").eq("enabled", true).single(),
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
        supabase.from("casino_rounds").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
      ]);

      if (gameRes.data) {
        setGameId(gameRes.data.id);
        setMinBet(gameRes.data.min_bet_cents);
        setMaxBet(gameRes.data.max_bet_cents);
        setHouseEdgeBps(gameRes.data.house_edge_bps);
      }
      setBalance(walletRes.data?.balance_cents || 0);
      setHistory(historyRes.data || []);
    }
    load();
  }, []);

  const winChance = betOver ? 100 - target : target - 1;
  const multiplier = winChance > 0 ? (100 / winChance) * ((10000 - houseEdgeBps) / 10000) : 0;

  const placeBet = useCallback(async () => {
    if (!gameId || !userId) return;
    setError("");
    setResult(null);
    const cents = Math.round(parseFloat(betAmount) * 100);
    if (isNaN(cents) || cents <= 0) { setError("Enter a valid bet amount."); return; }
    if (cents < minBet) { setError(`Minimum bet is ${formatMoney(minBet)}.`); return; }
    if (cents > maxBet) { setError(`Maximum bet is ${formatMoney(maxBet)}.`); return; }
    if (cents > balance) { setError("Insufficient balance."); return; }

    setPlaying(true);
    const supabase = createClient();
    const clientSeed = crypto.randomUUID();

    const { data, error: rpcError } = await supabase.rpc("play_dice", {
      p_user_id: userId,
      p_game_id: gameId,
      p_stake_cents: cents,
      p_client_seed: clientSeed,
      p_target: target,
      p_bet_over: betOver,
    });

    if (rpcError) { setError(rpcError.message); setPlaying(false); return; }

    setResult({ roll: data.roll, won: data.won, payout: data.payout });
    setPlaying(false);

    const walletRes = await supabase.from("wallets").select("balance_cents").eq("user_id", userId).single();
    if (walletRes.data) setBalance(walletRes.data.balance_cents);

    const historyRes = await supabase.from("casino_rounds").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(20);
    setHistory(historyRes.data || []);
  }, [gameId, userId, betAmount, target, betOver, balance, minBet, maxBet]);

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <Link href="/casino" className="p-2 rounded-lg bg-navy-800 border border-navy-700 text-navy-300 hover:text-white transition-colors">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" /></svg>
        </Link>
        <div>
          <h1 className="font-heading font-bold text-xl text-white">Dice</h1>
          <p className="text-xs text-navy-400">Roll over or under a target number</p>
        </div>
      </div>

      {!gameId ? (
        <div className="card max-w-lg"><p className="text-sm text-navy-400 text-center py-8">Dice game is not available. The administrator needs to configure it.</p></div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2">
            <div className="card">
              <div className="flex items-center justify-between mb-6">
                <h2 className="font-heading font-bold text-white text-lg">Place Your Bet</h2>
                <div className="text-sm text-navy-400">Balance: <span className="text-white font-semibold">{formatMoney(balance)}</span></div>
              </div>

              {error && <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-sm text-red-400">{error}</div>}

              {result && (
                <div className={`mb-6 p-6 rounded-xl text-center ${result.won ? "bg-emerald-500/10 border border-emerald-500/20" : "bg-red-500/10 border border-red-500/20"}`}>
                  <div className="text-5xl font-heading font-extrabold mb-2">{result.roll}</div>
                  <div className={`text-lg font-semibold ${result.won ? "text-emerald-400" : "text-red-400"}`}>
                    {result.won ? `You won ${formatMoney(result.payout)}!` : "No luck this time"}
                  </div>
                </div>
              )}

              <div className="space-y-5">
                <div>
                  <label className="label">Bet Amount (FCFA)</label>
                  <div className="relative">
                    <input type="number" min="100" step="100" value={betAmount} onChange={(e) => setBetAmount(e.target.value)} className="input-field pr-16" placeholder="0" />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-navy-400 text-sm font-medium">FCFA</span>
                  </div>
                  <div className="flex gap-2 mt-2">
                    {[500, 1000, 5000, 25000].map((v) => (
                      <button key={v} onClick={() => setBetAmount(String(v))} className="text-xs px-3 py-1.5 rounded-md bg-navy-800 border border-navy-600 text-navy-300 hover:text-white hover:border-navy-500 transition-colors">{v.toLocaleString("en-US").replace(/,/g, " ")}</button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="label">Roll {betOver ? "Over" : "Under"}: {target}</label>
                  <input type="range" min="2" max="98" value={target} onChange={(e) => setTarget(Number(e.target.value))} className="w-full accent-emerald-500" />
                  <div className="flex justify-between text-xs text-navy-400 mt-1"><span>2</span><span>50</span><span>98</span></div>
                </div>

                <div className="flex gap-2">
                  <button onClick={() => setBetOver(true)} className={`flex-1 py-2.5 rounded-lg text-sm font-medium transition-colors ${betOver ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30" : "bg-navy-800 text-navy-300 border border-navy-600"}`}>Roll Over</button>
                  <button onClick={() => setBetOver(false)} className={`flex-1 py-2.5 rounded-lg text-sm font-medium transition-colors ${!betOver ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30" : "bg-navy-800 text-navy-300 border border-navy-600"}`}>Roll Under</button>
                </div>

                <div className="grid grid-cols-3 gap-4 bg-navy-800/50 rounded-xl p-4">
                  <div className="text-center"><div className="text-xs text-navy-400 mb-1">Win Chance</div><div className="text-sm font-semibold text-white">{winChance.toFixed(0)}%</div></div>
                  <div className="text-center"><div className="text-xs text-navy-400 mb-1">Multiplier</div><div className="text-sm font-semibold text-gold-400">{multiplier.toFixed(4)}x</div></div>
                  <div className="text-center"><div className="text-xs text-navy-400 mb-1">Potential Win</div><div className="text-sm font-semibold text-emerald-400">{formatMoney(Math.floor((parseFloat(betAmount) || 0) * 100 * multiplier))}</div></div>
                </div>

                <button onClick={placeBet} disabled={playing} className="btn-primary w-full text-base">{playing ? "Rolling..." : "Roll Dice"}</button>
              </div>
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-white mb-4">Recent Bets</h2>
            {history.length === 0 ? (
              <div className="card"><p className="text-sm text-navy-400">No bets yet.</p></div>
            ) : (
              <div className="space-y-2">
                {history.map((r) => (
                  <div key={r.id} className="card !p-3 flex items-center justify-between">
                    <div>
                      <div className="text-sm font-semibold text-white">{formatMoney(r.stake_cents)}</div>
                      <div className="text-xs text-navy-400">Roll: {r.result?.roll || "—"}</div>
                    </div>
                    <span className={`text-sm font-semibold ${r.payout_cents > 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {r.payout_cents > 0 ? `+${formatMoney(r.payout_cents)}` : `-${formatMoney(r.stake_cents)}`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
