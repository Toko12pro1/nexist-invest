"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";

const GRID_SIZE = 25;

type TileState = "hidden" | "safe" | "mine";

function calcMultiplier(mineCount: number, revealed: number, houseEdgeBps: number): number {
  if (revealed === 0) return 1;
  let prob = 1;
  for (let i = 0; i < revealed; i++) {
    prob *= (GRID_SIZE - mineCount - i) / (GRID_SIZE - i);
  }
  const factor = (10000 - houseEdgeBps) / 10000;
  return prob > 0 ? (1 / prob) * factor : 0;
}

export default function MinesPage() {
  const [balance, setBalance] = useState(0);
  const [userId, setUserId] = useState("");
  const [gameId, setGameId] = useState("");
  const [houseEdgeBps, setHouseEdgeBps] = useState(200);
  const [minBet, setMinBet] = useState(100);
  const [maxBet, setMaxBet] = useState(10000);
  const [betAmount, setBetAmount] = useState("");
  const [mineCount, setMineCount] = useState(5);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [tiles, setTiles] = useState<TileState[]>(Array(GRID_SIZE).fill("hidden"));
  const [revealedCount, setRevealedCount] = useState(0);
  const [gameOver, setGameOver] = useState(false);
  const [won, setWon] = useState(false);
  const [payout, setPayout] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);

      const [gameRes, walletRes] = await Promise.all([
        supabase.from("casino_games").select("*").eq("slug", "mines").eq("enabled", true).single(),
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
      ]);

      if (gameRes.data) {
        setGameId(gameRes.data.id);
        setHouseEdgeBps(gameRes.data.house_edge_bps);
        setMinBet(gameRes.data.min_bet_cents);
        setMaxBet(gameRes.data.max_bet_cents);
      }
      setBalance(walletRes.data?.balance_cents || 0);

      const { data: active } = await supabase.rpc("get_active_mines_round", { p_user_id: user.id });
      if (active) {
        const revealed: number[] = active.revealed || [];
        const resumed: TileState[] = Array(GRID_SIZE).fill("hidden");
        revealed.forEach((i) => { resumed[i] = "safe"; });
        setRoundId(active.round_id);
        setMineCount(active.mine_count);
        setBetAmount(String(active.stake_cents / 100));
        setTiles(resumed);
        setRevealedCount(revealed.length);
      }
    }
    load();
  }, []);

  const currentMultiplier = calcMultiplier(mineCount, revealedCount, houseEdgeBps);
  const nextMultiplier = calcMultiplier(mineCount, revealedCount + 1, houseEdgeBps);
  const stakeCents = Math.round((parseFloat(betAmount) || 0) * 100);
  const currentPayout = Math.floor(stakeCents * currentMultiplier);

  const startGame = useCallback(async () => {
    if (!gameId || !userId) return;
    setError("");
    const cents = Math.round(parseFloat(betAmount) * 100);
    if (isNaN(cents) || cents <= 0) { setError("Enter a valid bet amount."); return; }
    if (cents < minBet) { setError(`Minimum bet is ${formatMoney(minBet)}.`); return; }
    if (cents > maxBet) { setError(`Maximum bet is ${formatMoney(maxBet)}.`); return; }
    if (cents > balance) { setError("Insufficient balance."); return; }

    setLoading(true);
    const supabase = createClient();
    const clientSeed = crypto.randomUUID();

    const { data, error: rpcError } = await supabase.rpc("start_mines", {
      p_user_id: userId,
      p_game_id: gameId,
      p_stake_cents: cents,
      p_client_seed: clientSeed,
      p_mine_count: mineCount,
    });

    if (rpcError) { setError(rpcError.message); setLoading(false); return; }

    setRoundId(data.round_id);
    setTiles(Array(GRID_SIZE).fill("hidden"));
    setRevealedCount(0);
    setGameOver(false);
    setWon(false);
    setPayout(0);
    setBalance((prev) => prev - cents);
    setLoading(false);
  }, [gameId, userId, betAmount, mineCount, balance, minBet, maxBet]);

  const revealTile = useCallback(async (index: number) => {
    if (!roundId || gameOver || tiles[index] !== "hidden" || loading) return;
    setLoading(true);
    const supabase = createClient();

    const { data, error: rpcError } = await supabase.rpc("reveal_mine_tile", {
      p_user_id: userId,
      p_round_id: roundId,
      p_tile_index: index,
    });

    if (rpcError) { setError(rpcError.message); setLoading(false); return; }

    const newTiles = [...tiles];
    if (data.is_mine) {
      newTiles[index] = "mine";
      if (data.mine_positions) {
        data.mine_positions.forEach((pos: number) => {
          if (newTiles[pos] === "hidden") newTiles[pos] = "mine";
        });
      }
      setTiles(newTiles);
      setGameOver(true);
      setWon(false);
    } else {
      newTiles[index] = "safe";
      setTiles(newTiles);
      setRevealedCount((prev) => prev + 1);
    }
    setLoading(false);
  }, [roundId, gameOver, tiles, loading, userId]);

  const cashOut = useCallback(async () => {
    if (!roundId || gameOver || loading) return;
    setLoading(true);
    const supabase = createClient();

    const { data, error: rpcError } = await supabase.rpc("cashout_mines", {
      p_user_id: userId,
      p_round_id: roundId,
    });

    if (rpcError) { setError(rpcError.message); setLoading(false); return; }

    const newTiles = [...tiles];
    if (data.mine_positions) {
      data.mine_positions.forEach((pos: number) => {
        if (newTiles[pos] === "hidden") newTiles[pos] = "mine";
      });
    }
    setTiles(newTiles);
    setPayout(data.payout);
    setGameOver(true);
    setWon(true);
    setBalance(data.new_balance);
    setLoading(false);
  }, [roundId, gameOver, tiles, loading, userId]);

  const resetGame = () => {
    setRoundId(null);
    setTiles(Array(GRID_SIZE).fill("hidden"));
    setRevealedCount(0);
    setGameOver(false);
    setWon(false);
    setPayout(0);
    setError("");
  };

  async function refreshBalance() {
    const supabase = createClient();
    const walletRes = await supabase.from("wallets").select("balance_cents").eq("user_id", userId).single();
    if (walletRes.data) setBalance(walletRes.data.balance_cents);
  }

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <Link href="/casino" className="p-2 rounded-lg bg-navy-800 border border-navy-700 text-navy-300 hover:text-white transition-colors">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" /></svg>
        </Link>
        <div>
          <h1 className="font-heading font-bold text-xl text-white">Mines</h1>
          <p className="text-xs text-navy-400">Reveal tiles, avoid mines, cash out anytime</p>
        </div>
      </div>

      {!gameId ? (
        <div className="card max-w-lg"><p className="text-sm text-navy-400 text-center py-8">Mines game is not available. The administrator needs to configure it.</p></div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2">
            <div className="card">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-heading font-bold text-white text-lg">
                  {!roundId ? "Setup" : gameOver ? (won ? "Cashed Out!" : "Game Over") : "Playing"}
                </h2>
                <div className="text-sm text-navy-400">Balance: <span className="text-white font-semibold">{formatMoney(balance)}</span></div>
              </div>

              {error && <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-sm text-red-400">{error}</div>}

              {/* Grid */}
              <div className="grid grid-cols-5 gap-2 mb-6 max-w-sm mx-auto">
                {tiles.map((state, i) => (
                  <button
                    key={i}
                    onClick={() => revealTile(i)}
                    disabled={!roundId || gameOver || state !== "hidden" || loading}
                    className={`aspect-square rounded-lg text-lg font-bold transition-all duration-200 ${
                      state === "hidden"
                        ? roundId && !gameOver
                          ? "bg-navy-700 border border-navy-600 hover:bg-navy-600 hover:border-navy-500 cursor-pointer"
                          : "bg-navy-800 border border-navy-700"
                        : state === "safe"
                          ? "bg-emerald-500/20 border border-emerald-500/30 text-emerald-400"
                          : "bg-red-500/20 border border-red-500/30 text-red-400"
                    }`}
                  >
                    {state === "safe" && (
                      <svg className="w-6 h-6 mx-auto" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" /></svg>
                    )}
                    {state === "mine" && (
                      <svg className="w-6 h-6 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" /></svg>
                    )}
                  </button>
                ))}
              </div>

              {/* Game info */}
              {roundId && !gameOver && (
                <div className="grid grid-cols-3 gap-4 bg-navy-800/50 rounded-xl p-4 mb-4">
                  <div className="text-center"><div className="text-xs text-navy-400 mb-1">Current {revealedCount > 0 ? "Payout" : ""}</div><div className="text-sm font-semibold text-emerald-400">{revealedCount > 0 ? formatMoney(currentPayout) : "—"}</div></div>
                  <div className="text-center"><div className="text-xs text-navy-400 mb-1">Multiplier</div><div className="text-sm font-semibold text-gold-400">{currentMultiplier.toFixed(2)}x</div></div>
                  <div className="text-center"><div className="text-xs text-navy-400 mb-1">Next Tile</div><div className="text-sm font-semibold text-white">{nextMultiplier.toFixed(2)}x</div></div>
                </div>
              )}

              {/* Result banner */}
              {gameOver && (
                <div className={`p-4 rounded-xl text-center mb-4 ${won ? "bg-emerald-500/10 border border-emerald-500/20" : "bg-red-500/10 border border-red-500/20"}`}>
                  <div className={`text-lg font-semibold ${won ? "text-emerald-400" : "text-red-400"}`}>
                    {won ? `Cashed out ${formatMoney(payout)}!` : "Hit a mine! Stake lost."}
                  </div>
                </div>
              )}

              {/* Controls */}
              {!roundId ? (
                <div className="space-y-4">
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
                    <label className="label">Number of Mines: {mineCount}</label>
                    <input type="range" min="1" max="24" value={mineCount} onChange={(e) => setMineCount(Number(e.target.value))} className="w-full accent-red-500" />
                    <div className="flex justify-between text-xs text-navy-400 mt-1"><span>1 (Easy)</span><span>12</span><span>24 (Hard)</span></div>
                  </div>
                  <button onClick={startGame} disabled={loading} className="btn-primary w-full text-base">{loading ? "Starting..." : "Start Game"}</button>
                </div>
              ) : !gameOver ? (
                <div className="flex gap-3">
                  <button
                    onClick={cashOut}
                    disabled={loading || revealedCount === 0}
                    className="btn-gold flex-1 text-base"
                  >
                    {loading ? "Processing..." : `Cash Out ${revealedCount > 0 ? formatMoney(currentPayout) : ""}`}
                  </button>
                </div>
              ) : (
                <button onClick={() => { resetGame(); refreshBalance(); }} className="btn-primary w-full text-base">Play Again</button>
              )}
            </div>
          </div>

          {/* Side panel */}
          <div>
            <div className="card mb-4">
              <h3 className="text-sm font-semibold text-white mb-3">How It Works</h3>
              <ul className="space-y-2 text-xs text-navy-300 leading-relaxed">
                <li className="flex gap-2"><span className="text-emerald-400 shrink-0">1.</span>Set your bet and number of mines</li>
                <li className="flex gap-2"><span className="text-emerald-400 shrink-0">2.</span>Click tiles to reveal them — avoid mines</li>
                <li className="flex gap-2"><span className="text-emerald-400 shrink-0">3.</span>Each safe tile increases your multiplier</li>
                <li className="flex gap-2"><span className="text-emerald-400 shrink-0">4.</span>Cash out anytime to lock in your winnings</li>
              </ul>
            </div>
            <div className="card">
              <h3 className="text-sm font-semibold text-white mb-3">Multiplier Table</h3>
              <div className="space-y-1">
                {[1, 2, 3, 5, 8, 10].map((n) => (
                  <div key={n} className="flex justify-between text-xs">
                    <span className="text-navy-400">{n} tile{n > 1 ? "s" : ""} safe</span>
                    <span className="text-gold-400 font-semibold">{calcMultiplier(mineCount, n, houseEdgeBps).toFixed(2)}x</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
