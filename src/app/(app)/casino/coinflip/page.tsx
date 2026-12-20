"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";

export default function CoinFlipPage() {
  const [balance, setBalance] = useState(0);
  const [userId, setUserId] = useState("");
  const [gameId, setGameId] = useState("");
  const [minBet, setMinBet] = useState(100);
  const [maxBet, setMaxBet] = useState(10000);
  const [betAmount, setBetAmount] = useState("");
  const [choice, setChoice] = useState<"heads" | "tails">("heads");
  const [playing, setPlaying] = useState(false);
  const [result, setResult] = useState<{ side: string; won: boolean; payout: number } | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [animating, setAnimating] = useState(false);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);

      const [gameRes, walletRes, historyRes] = await Promise.all([
        supabase.from("casino_games").select("*").eq("slug", "coinflip").eq("enabled", true).single(),
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
        supabase.from("casino_rounds").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
      ]);

      if (gameRes.data) {
        setGameId(gameRes.data.id);
        setMinBet(gameRes.data.min_bet_cents);
        setMaxBet(gameRes.data.max_bet_cents);
      }
      setBalance(walletRes.data?.balance_cents || 0);
      setHistory((historyRes.data || []).filter((r: any) => r.result?.game_type === "coinflip"));
    }
    load();
  }, []);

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
    setAnimating(true);
    const supabase = createClient();
    const clientSeed = crypto.randomUUID();

    const { data, error: rpcError } = await supabase.rpc("play_coinflip", {
      p_user_id: userId,
      p_game_id: gameId,
      p_stake_cents: cents,
      p_client_seed: clientSeed,
      p_choice: choice,
    });

    if (rpcError) { setError(rpcError.message); setPlaying(false); setAnimating(false); return; }

    setTimeout(() => {
      setAnimating(false);
      setResult({ side: data.side, won: data.won, payout: data.payout });
      setPlaying(false);
    }, 1200);

    const walletRes = await supabase.from("wallets").select("balance_cents").eq("user_id", userId).single();
    if (walletRes.data) setBalance(walletRes.data.balance_cents);

    const historyRes = await supabase.from("casino_rounds").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(20);
    setHistory((historyRes.data || []).filter((r: any) => r.result?.game_type === "coinflip"));
  }, [gameId, userId, betAmount, choice, balance, minBet, maxBet]);

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <Link href="/casino" className="p-2 rounded-lg bg-navy-800 border border-navy-700 text-navy-300 hover:text-white transition-colors">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" /></svg>
        </Link>
        <div>
          <h1 className="font-heading font-bold text-xl text-white">Coin Flip</h1>
          <p className="text-xs text-navy-400">Pick heads or tails, win nearly 2x</p>
        </div>
      </div>

      {!gameId ? (
        <div className="card max-w-lg"><p className="text-sm text-navy-400 text-center py-8">Coin Flip is not available. The administrator needs to configure it.</p></div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2">
            <div className="card">
              <div className="flex items-center justify-between mb-6">
                <h2 className="font-heading font-bold text-white text-lg">Place Your Bet</h2>
                <div className="text-sm text-navy-400">Balance: <span className="text-white font-semibold">{formatMoney(balance)}</span></div>
              </div>

              {error && <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-sm text-red-400">{error}</div>}

              {/* Coin animation / result */}
              <div className="flex justify-center mb-8">
                <div className={`w-32 h-32 rounded-full flex items-center justify-center text-3xl font-heading font-extrabold border-4 transition-all duration-300 ${
                  animating
                    ? "animate-spin border-gold-400 bg-gold-500/20 text-gold-400"
                    : result
                      ? result.won
                        ? "border-emerald-500 bg-emerald-500/10 text-emerald-400"
                        : "border-red-500 bg-red-500/10 text-red-400"
                      : "border-navy-600 bg-navy-800 text-navy-300"
                }`}>
                  {animating ? "?" : result ? (result.side === "heads" ? "H" : "T") : choice === "heads" ? "H" : "T"}
                </div>
              </div>

              {result && !animating && (
                <div className={`mb-6 p-4 rounded-xl text-center ${result.won ? "bg-emerald-500/10 border border-emerald-500/20" : "bg-red-500/10 border border-red-500/20"}`}>
                  <div className={`text-lg font-semibold ${result.won ? "text-emerald-400" : "text-red-400"}`}>
                    {result.won ? `You won ${formatMoney(result.payout)}!` : `Coin landed on ${result.side} — better luck next time`}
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
                  <label className="label">Your Pick</label>
                  <div className="flex gap-3">
                    <button
                      onClick={() => setChoice("heads")}
                      className={`flex-1 py-4 rounded-xl text-center font-heading font-bold text-lg transition-all ${
                        choice === "heads"
                          ? "bg-gold-500/15 text-gold-400 border-2 border-gold-500/40 shadow-lg shadow-gold-500/5"
                          : "bg-navy-800 text-navy-300 border-2 border-navy-600 hover:border-navy-500"
                      }`}
                    >
                      <div className="text-3xl mb-1">H</div>
                      Heads
                    </button>
                    <button
                      onClick={() => setChoice("tails")}
                      className={`flex-1 py-4 rounded-xl text-center font-heading font-bold text-lg transition-all ${
                        choice === "tails"
                          ? "bg-gold-500/15 text-gold-400 border-2 border-gold-500/40 shadow-lg shadow-gold-500/5"
                          : "bg-navy-800 text-navy-300 border-2 border-navy-600 hover:border-navy-500"
                      }`}
                    >
                      <div className="text-3xl mb-1">T</div>
                      Tails
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 bg-navy-800/50 rounded-xl p-4">
                  <div className="text-center"><div className="text-xs text-navy-400 mb-1">Win Chance</div><div className="text-sm font-semibold text-white">50%</div></div>
                  <div className="text-center"><div className="text-xs text-navy-400 mb-1">Potential Win</div><div className="text-sm font-semibold text-emerald-400">{formatMoney(Math.floor((parseFloat(betAmount) || 0) * 100 * 1.96))}</div></div>
                </div>

                <button onClick={placeBet} disabled={playing} className="btn-gold w-full text-base">{playing ? "Flipping..." : "Flip Coin"}</button>
              </div>
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-white mb-4">Recent Flips</h2>
            {history.length === 0 ? (
              <div className="card"><p className="text-sm text-navy-400">No flips yet.</p></div>
            ) : (
              <div className="space-y-2">
                {history.map((r) => (
                  <div key={r.id} className="card !p-3 flex items-center justify-between">
                    <div>
                      <div className="text-sm font-semibold text-white">{formatMoney(r.stake_cents)}</div>
                      <div className="text-xs text-navy-400">{r.result?.side === "heads" ? "Heads" : "Tails"}</div>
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
