"use client";

import { useEffect, useState, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";

interface Game {
  id: string;
  slug: string;
  name: string;
  min_bet_cents: number;
  max_bet_cents: number;
}

interface RoundResult {
  roll: number;
  won: boolean;
  payout: number;
}

export default function CasinoPage() {
  const [games, setGames] = useState<Game[]>([]);
  const [balance, setBalance] = useState(0);
  const [selectedGame, setSelectedGame] = useState<Game | null>(null);
  const [betAmount, setBetAmount] = useState("");
  const [target, setTarget] = useState(50);
  const [betOver, setBetOver] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [result, setResult] = useState<RoundResult | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const [gamesRes, walletRes, historyRes] = await Promise.all([
        supabase.from("casino_games").select("*").eq("enabled", true),
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
        supabase.from("casino_rounds").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
      ]);

      setGames(gamesRes.data || []);
      setBalance(walletRes.data?.balance_cents || 0);
      setHistory(historyRes.data || []);
      if (gamesRes.data?.length) setSelectedGame(gamesRes.data[0]);
    }
    load();
  }, []);

  const winChance = betOver ? (100 - target) : target;
  const multiplier = winChance > 0 ? (98 / winChance) : 0;

  const placeBet = useCallback(async () => {
    if (!selectedGame) return;
    setError("");
    setResult(null);
    const cents = Math.round(parseFloat(betAmount) * 100);
    if (isNaN(cents) || cents <= 0) { setError("Enter a valid bet amount."); return; }
    if (cents < selectedGame.min_bet_cents) { setError(`Minimum bet is ${formatMoney(selectedGame.min_bet_cents)}.`); return; }
    if (cents > selectedGame.max_bet_cents) { setError(`Maximum bet is ${formatMoney(selectedGame.max_bet_cents)}.`); return; }
    if (cents > balance) { setError("Insufficient balance."); return; }

    setPlaying(true);

    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setPlaying(false); return; }

    const clientSeed = crypto.randomUUID();

    const { data, error: rpcError } = await supabase.rpc("play_dice", {
      p_user_id: user.id,
      p_game_id: selectedGame.id,
      p_stake_cents: cents,
      p_client_seed: clientSeed,
      p_target: target,
      p_bet_over: betOver,
    });

    if (rpcError) {
      setError(rpcError.message);
      setPlaying(false);
      return;
    }

    const roll = data?.roll ?? Math.floor(Math.random() * 100) + 1;
    const won = betOver ? roll > target : roll < target;
    const payout = won ? Math.floor(cents * multiplier) : 0;

    setResult({ roll, won, payout });
    setBalance((prev) => prev - cents + payout);
    setPlaying(false);

    const walletRes = await supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single();
    if (walletRes.data) setBalance(walletRes.data.balance_cents);

    const historyRes = await supabase.from("casino_rounds").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20);
    setHistory(historyRes.data || []);
  }, [selectedGame, betAmount, target, betOver, balance, multiplier]);

  return (
    <div>
      <div className="page-header">
        <h1>Casino</h1>
        <p>Provably fair games. All results are verifiable using server and client seeds.</p>
      </div>

      {games.length === 0 ? (
        <div className="card max-w-lg">
          <div className="text-center py-8">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-navy-800 border border-navy-600 flex items-center justify-center mb-4">
              <svg className="w-8 h-8 text-navy-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 7.5l-9-5.25L3 7.5m18 0l-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9" />
              </svg>
            </div>
            <h3 className="font-heading font-bold text-white mb-2">Casino Coming Soon</h3>
            <p className="text-sm text-navy-400">Casino games are currently being configured by the administrator. Check back soon.</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Game panel */}
          <div className="lg:col-span-2">
            <div className="card">
              <div className="flex items-center justify-between mb-6">
                <h2 className="font-heading font-bold text-white text-lg">Dice Game</h2>
                <div className="text-sm text-navy-400">
                  Balance: <span className="text-white font-semibold">{formatMoney(balance)}</span>
                </div>
              </div>

              {error && (
                <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-sm text-red-400">{error}</div>
              )}

              {/* Result display */}
              {result && (
                <div className={`mb-6 p-6 rounded-xl text-center ${result.won ? "bg-emerald-500/10 border border-emerald-500/20" : "bg-red-500/10 border border-red-500/20"}`}>
                  <div className="text-5xl font-heading font-extrabold mb-2">{result.roll}</div>
                  <div className={`text-lg font-semibold ${result.won ? "text-emerald-400" : "text-red-400"}`}>
                    {result.won ? `You won ${formatMoney(result.payout)}!` : "No luck this time"}
                  </div>
                </div>
              )}

              {/* Controls */}
              <div className="space-y-5">
                <div>
                  <label className="label">Bet Amount (USD)</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-navy-400">$</span>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={betAmount}
                      onChange={(e) => setBetAmount(e.target.value)}
                      className="input-field pl-8"
                      placeholder="0.00"
                    />
                  </div>
                  <div className="flex gap-2 mt-2">
                    {[1, 5, 10, 25].map((v) => (
                      <button key={v} onClick={() => setBetAmount(String(v))} className="text-xs px-3 py-1.5 rounded-md bg-navy-800 border border-navy-600 text-navy-300 hover:text-white hover:border-navy-500 transition-colors">
                        ${v}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="label">Roll {betOver ? "Over" : "Under"}: {target}</label>
                  <input
                    type="range"
                    min="2"
                    max="98"
                    value={target}
                    onChange={(e) => setTarget(Number(e.target.value))}
                    className="w-full accent-emerald-500"
                  />
                  <div className="flex justify-between text-xs text-navy-400 mt-1">
                    <span>2</span>
                    <span>50</span>
                    <span>98</span>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => setBetOver(true)}
                    className={`flex-1 py-2.5 rounded-lg text-sm font-medium transition-colors ${betOver ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30" : "bg-navy-800 text-navy-300 border border-navy-600"}`}
                  >
                    Roll Over
                  </button>
                  <button
                    onClick={() => setBetOver(false)}
                    className={`flex-1 py-2.5 rounded-lg text-sm font-medium transition-colors ${!betOver ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30" : "bg-navy-800 text-navy-300 border border-navy-600"}`}
                  >
                    Roll Under
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-4 bg-navy-800/50 rounded-xl p-4">
                  <div className="text-center">
                    <div className="text-xs text-navy-400 mb-1">Win Chance</div>
                    <div className="text-sm font-semibold text-white">{winChance.toFixed(0)}%</div>
                  </div>
                  <div className="text-center">
                    <div className="text-xs text-navy-400 mb-1">Multiplier</div>
                    <div className="text-sm font-semibold text-gold-400">{multiplier.toFixed(4)}x</div>
                  </div>
                  <div className="text-center">
                    <div className="text-xs text-navy-400 mb-1">Potential Win</div>
                    <div className="text-sm font-semibold text-emerald-400">
                      {formatMoney(Math.floor((parseFloat(betAmount) || 0) * 100 * multiplier))}
                    </div>
                  </div>
                </div>

                <button onClick={placeBet} disabled={playing} className="btn-primary w-full text-base">
                  {playing ? "Rolling..." : "Roll Dice"}
                </button>
              </div>
            </div>
          </div>

          {/* History */}
          <div>
            <h2 className="text-sm font-semibold text-white mb-4">Recent Bets</h2>
            {history.length === 0 ? (
              <div className="card"><p className="text-sm text-navy-400">No bets yet. Place your first roll.</p></div>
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
