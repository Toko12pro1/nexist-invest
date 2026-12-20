"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";

const RED_NUMBERS = [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36];

function numberColor(n: number): "red" | "black" | "green" {
  if (n === 0) return "green";
  return RED_NUMBERS.includes(n) ? "red" : "black";
}

type BetType = "red" | "black" | "green" | "odd" | "even" | "1-18" | "19-36" | "number";

const BET_OPTIONS: { type: BetType; label: string; payout: string; color: string }[] = [
  { type: "red", label: "Red", payout: "2x", color: "bg-red-600" },
  { type: "black", label: "Black", payout: "2x", color: "bg-navy-600" },
  { type: "green", label: "Green (0)", payout: "36x", color: "bg-emerald-600" },
  { type: "odd", label: "Odd", payout: "2x", color: "bg-navy-700" },
  { type: "even", label: "Even", payout: "2x", color: "bg-navy-700" },
  { type: "1-18", label: "1-18", payout: "2x", color: "bg-navy-700" },
  { type: "19-36", label: "19-36", payout: "2x", color: "bg-navy-700" },
];

export default function RoulettePage() {
  const [balance, setBalance] = useState(0);
  const [userId, setUserId] = useState("");
  const [gameId, setGameId] = useState("");
  const [minBet, setMinBet] = useState(100);
  const [maxBet, setMaxBet] = useState(10000);
  const [betAmount, setBetAmount] = useState("");
  const [betType, setBetType] = useState<BetType>("red");
  const [betNumber, setBetNumber] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<{ number: number; won: boolean; payout: number } | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);

      const [gameRes, walletRes, historyRes] = await Promise.all([
        supabase.from("casino_games").select("*").eq("slug", "roulette").eq("enabled", true).single(),
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
        supabase.from("casino_rounds").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
      ]);

      if (gameRes.data) {
        setGameId(gameRes.data.id);
        setMinBet(gameRes.data.min_bet_cents);
        setMaxBet(gameRes.data.max_bet_cents);
      }
      setBalance(walletRes.data?.balance_cents || 0);
      setHistory((historyRes.data || []).filter((r: any) => r.result?.game_type === "roulette"));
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

    setSpinning(true);
    const supabase = createClient();
    const clientSeed = crypto.randomUUID();

    const { data, error: rpcError } = await supabase.rpc("play_roulette", {
      p_user_id: userId,
      p_game_id: gameId,
      p_stake_cents: cents,
      p_client_seed: clientSeed,
      p_bet_type: betType,
      p_bet_value: betType === "number" ? betNumber : 0,
    });

    if (rpcError) { setError(rpcError.message); setSpinning(false); return; }

    setTimeout(() => {
      setResult({ number: data.number, won: data.won, payout: data.payout });
      setSpinning(false);
    }, 2000);

    const walletRes = await supabase.from("wallets").select("balance_cents").eq("user_id", userId).single();
    if (walletRes.data) setBalance(walletRes.data.balance_cents);

    const historyRes = await supabase.from("casino_rounds").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(20);
    setHistory((historyRes.data || []).filter((r: any) => r.result?.game_type === "roulette"));
  }, [gameId, userId, betAmount, betType, betNumber, balance, minBet, maxBet]);

  const resultColor = result ? numberColor(result.number) : null;

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <Link href="/casino" className="p-2 rounded-lg bg-navy-800 border border-navy-700 text-navy-300 hover:text-white transition-colors">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" /></svg>
        </Link>
        <div>
          <h1 className="font-heading font-bold text-xl text-white">Roulette</h1>
          <p className="text-xs text-navy-400">Bet on colors, numbers, or ranges</p>
        </div>
      </div>

      {!gameId ? (
        <div className="card max-w-lg"><p className="text-sm text-navy-400 text-center py-8">Roulette is not available. The administrator needs to configure it.</p></div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2">
            <div className="card">
              <div className="flex items-center justify-between mb-6">
                <h2 className="font-heading font-bold text-white text-lg">Place Your Bet</h2>
                <div className="text-sm text-navy-400">Balance: <span className="text-white font-semibold">{formatMoney(balance)}</span></div>
              </div>

              {error && <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-sm text-red-400">{error}</div>}

              {/* Wheel result */}
              <div className="flex justify-center mb-6">
                <div className={`w-28 h-28 rounded-full flex items-center justify-center border-4 transition-all duration-500 ${
                  spinning
                    ? "animate-pulse border-gold-400 bg-gold-500/10"
                    : result
                      ? resultColor === "red"
                        ? "border-red-500 bg-red-500/15"
                        : resultColor === "green"
                          ? "border-emerald-500 bg-emerald-500/15"
                          : "border-navy-400 bg-navy-700"
                      : "border-navy-600 bg-navy-800"
                }`}>
                  {spinning ? (
                    <div className="w-8 h-8 border-2 border-gold-400 border-t-transparent rounded-full animate-spin" />
                  ) : result ? (
                    <div>
                      <div className={`text-4xl font-heading font-extrabold ${resultColor === "red" ? "text-red-400" : resultColor === "green" ? "text-emerald-400" : "text-white"}`}>
                        {result.number}
                      </div>
                      <div className="text-xs text-navy-400 text-center capitalize">{resultColor}</div>
                    </div>
                  ) : (
                    <span className="text-navy-400 text-sm">Spin</span>
                  )}
                </div>
              </div>

              {result && !spinning && (
                <div className={`mb-6 p-4 rounded-xl text-center ${result.won ? "bg-emerald-500/10 border border-emerald-500/20" : "bg-red-500/10 border border-red-500/20"}`}>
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
                  <label className="label">Bet Type</label>
                  <div className="grid grid-cols-4 gap-2">
                    {BET_OPTIONS.map((opt) => (
                      <button
                        key={opt.type}
                        onClick={() => setBetType(opt.type)}
                        className={`py-2.5 px-2 rounded-lg text-xs font-medium transition-all text-center ${
                          betType === opt.type
                            ? opt.type === "red"
                              ? "bg-red-600/30 text-red-300 border-2 border-red-500/50"
                              : opt.type === "green"
                                ? "bg-emerald-600/30 text-emerald-300 border-2 border-emerald-500/50"
                                : "bg-navy-600/50 text-white border-2 border-navy-400"
                            : "bg-navy-800 text-navy-300 border-2 border-navy-700 hover:border-navy-600"
                        }`}
                      >
                        <div className="font-semibold">{opt.label}</div>
                        <div className="text-[10px] opacity-70 mt-0.5">{opt.payout}</div>
                      </button>
                    ))}
                    <button
                      onClick={() => setBetType("number")}
                      className={`py-2.5 px-2 rounded-lg text-xs font-medium transition-all text-center ${
                        betType === "number"
                          ? "bg-gold-500/20 text-gold-300 border-2 border-gold-500/50"
                          : "bg-navy-800 text-navy-300 border-2 border-navy-700 hover:border-navy-600"
                      }`}
                    >
                      <div className="font-semibold">Number</div>
                      <div className="text-[10px] opacity-70 mt-0.5">36x</div>
                    </button>
                  </div>
                </div>

                {betType === "number" && (
                  <div>
                    <label className="label">Pick a Number (0-36)</label>
                    <div className="grid grid-cols-10 gap-1.5">
                      {Array.from({ length: 37 }, (_, i) => i).map((n) => {
                        const c = numberColor(n);
                        return (
                          <button
                            key={n}
                            onClick={() => setBetNumber(n)}
                            className={`w-full aspect-square rounded text-xs font-semibold transition-all ${
                              betNumber === n
                                ? "ring-2 ring-gold-400 scale-110"
                                : ""
                            } ${
                              c === "red" ? "bg-red-700 text-white" : c === "green" ? "bg-emerald-700 text-white" : "bg-navy-600 text-navy-200"
                            }`}
                          >
                            {n}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <button onClick={placeBet} disabled={spinning} className="btn-primary w-full text-base">{spinning ? "Spinning..." : "Spin the Wheel"}</button>
              </div>
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-white mb-4">Recent Spins</h2>
            {history.length === 0 ? (
              <div className="card"><p className="text-sm text-navy-400">No spins yet.</p></div>
            ) : (
              <div className="space-y-2">
                {history.map((r) => {
                  const n = r.result?.number ?? 0;
                  const c = numberColor(n);
                  return (
                    <div key={r.id} className="card !p-3 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                          c === "red" ? "bg-red-700 text-white" : c === "green" ? "bg-emerald-700 text-white" : "bg-navy-600 text-navy-200"
                        }`}>{n}</div>
                        <div className="text-sm text-white">{formatMoney(r.stake_cents)}</div>
                      </div>
                      <span className={`text-sm font-semibold ${r.payout_cents > 0 ? "text-emerald-400" : "text-red-400"}`}>
                        {r.payout_cents > 0 ? `+${formatMoney(r.payout_cents)}` : `-${formatMoney(r.stake_cents)}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="card mt-4">
              <h3 className="text-sm font-semibold text-white mb-2">Payouts</h3>
              <div className="space-y-1 text-xs">
                <div className="flex justify-between"><span className="text-navy-400">Red / Black</span><span className="text-white">2x</span></div>
                <div className="flex justify-between"><span className="text-navy-400">Odd / Even</span><span className="text-white">2x</span></div>
                <div className="flex justify-between"><span className="text-navy-400">1-18 / 19-36</span><span className="text-white">2x</span></div>
                <div className="flex justify-between"><span className="text-navy-400">Green (0)</span><span className="text-emerald-400">36x</span></div>
                <div className="flex justify-between"><span className="text-navy-400">Exact Number</span><span className="text-gold-400">36x</span></div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
