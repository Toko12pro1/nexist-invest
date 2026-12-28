"use client";

import { useEffect, useState, useCallback, type CSSProperties } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageProvider";
import { casinoError } from "../errors";
import FairnessPanel from "../FairnessPanel";
import { formatMultiplier } from "../format";
import styles from "../casino.module.css";

const GRID_SIZE = 25;
const QUICK_AMOUNTS = [500, 1000, 5000, 25000];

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

function GemIcon() {
  return (
    <svg className="h-1/2 w-1/2" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 3.5h10l4.5 5.5L12 20.5 2.5 9 7 3.5z" fill="currentColor" />
      <path d="M2.5 9h19M9 3.5 7.5 9 12 20.5 16.5 9 15 3.5" fill="none" stroke="#fff" strokeOpacity={0.55} strokeWidth={1} strokeLinejoin="round" />
    </svg>
  );
}

function MineIcon() {
  return (
    <svg className="h-1/2 w-1/2" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
      <circle cx="12" cy="12" r="6" fill="currentColor" />
      <circle cx="10" cy="10" r="1.6" fill="#fff" fillOpacity={0.6} />
    </svg>
  );
}

export default function MinesPage() {
  const { t, locale } = useLanguage();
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
  // Display only: which tile the player last clicked, to highlight the mine that ended the round.
  const [lastPick, setLastPick] = useState<number | null>(null);
  // Bumped when a round starts or ends so the fairness panel shows the next nonce.
  const [fairKey, setFairKey] = useState(0);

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
    const cents = Math.floor(parseFloat(betAmount)) * 100; // whole francs
    if (isNaN(cents) || cents <= 0) { setError(t("casino.common.invalidAmount")); return; }
    if (cents < minBet) { setError(t("casino.common.minBet", { amount: formatMoney(minBet) })); return; }
    if (cents > maxBet) { setError(t("casino.common.maxBet", { amount: formatMoney(maxBet) })); return; }
    if (cents > balance) { setError(t("casino.common.insufficientBalance")); return; }

    setLoading(true);
    const supabase = createClient();
    // Outcomes come from the committed seed pair (FairnessPanel); the server
    // only validates this argument, which older clients still send.
    const clientSeed = "committed-pair";

    const { data, error: rpcError } = await supabase.rpc("start_mines", {
      p_user_id: userId,
      p_game_id: gameId,
      p_stake_cents: cents,
      p_client_seed: clientSeed,
      p_mine_count: mineCount,
    });

    if (rpcError) { setError(casinoError(t, rpcError)); setLoading(false); return; }

    setRoundId(data.round_id);
    setTiles(Array(GRID_SIZE).fill("hidden"));
    setRevealedCount(0);
    setGameOver(false);
    setWon(false);
    setPayout(0);
    setBalance((prev) => prev - cents);
    setLoading(false);
    setFairKey((k: number) => k + 1);
  }, [gameId, userId, betAmount, mineCount, balance, minBet, maxBet, t]);

  const revealTile = useCallback(async (index: number) => {
    if (!roundId || gameOver || tiles[index] !== "hidden" || loading) return;
    setLoading(true);
    const supabase = createClient();

    const { data, error: rpcError } = await supabase.rpc("reveal_mine_tile", {
      p_user_id: userId,
      p_round_id: roundId,
      p_tile_index: index,
    });

    if (rpcError) { setError(casinoError(t, rpcError)); setLoading(false); return; }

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
  }, [roundId, gameOver, tiles, loading, userId, t]);

  const cashOut = useCallback(async () => {
    if (!roundId || gameOver || loading) return;
    setLoading(true);
    const supabase = createClient();

    const { data, error: rpcError } = await supabase.rpc("cashout_mines", {
      p_user_id: userId,
      p_round_id: roundId,
    });

    if (rpcError) { setError(casinoError(t, rpcError)); setLoading(false); return; }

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
  }, [roundId, gameOver, tiles, loading, userId, t]);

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

  const active = !!roundId && !gameOver;
  const safeTotal = GRID_SIZE - mineCount;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-3 sm:gap-4">
        <Link
          href="/casino"
          aria-label={t("casino.common.backToCasino")}
          className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-metal-200 bg-white text-metal-600 shadow-sm transition hover:border-metal-300 hover:text-metal-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-500/20"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" /></svg>
        </Link>
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/15">
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z" />
          </svg>
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-xl font-semibold tracking-tight text-metal-900">{t("casino.mines.title")}</h1>
          <p className="text-sm text-metal-500">{t("casino.mines.subtitle")}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700 ring-1 ring-inset ring-red-600/15">
          <span className="h-1.5 w-1.5 rounded-full bg-red-600" aria-hidden="true" />
          {t("casino.common.provablyFair")}
        </span>
      </div>

      {!gameId ? (
        <div className="card max-w-lg"><p className="py-8 text-center text-sm text-metal-500">{t("casino.common.unavailable")}</p></div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:gap-8">
          <div className="lg:col-span-2">
            <div className="card">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <h2 className="font-heading text-lg font-semibold text-metal-900">
                    {!roundId
                      ? t("casino.mines.phase.setup")
                      : gameOver
                        ? won ? t("casino.mines.phase.cashedOut") : t("casino.mines.phase.gameOver")
                        : t("casino.mines.phase.playing")}
                  </h2>
                  {roundId && (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold tabular-nums text-emerald-800 ring-1 ring-inset ring-emerald-600/15">
                      {t("casino.mines.progress", { revealed: revealedCount, total: safeTotal })}
                    </span>
                  )}
                </div>
                <div className="rounded-full border border-metal-100 bg-metal-50 px-3 py-1.5 text-sm text-metal-500">
                  {t("common.money.balance")} <span className="ml-1 font-semibold tabular-nums text-metal-900">{formatMoney(balance)}</span>
                </div>
              </div>

              {error && <div role="alert" className={`mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 ${styles.pop}`}>{error}</div>}

              {/* Grid */}
              <div className="mb-6 rounded-2xl border border-metal-100 bg-linear-to-b from-metal-50 to-white p-3 sm:p-5">
                <div className={`${styles.tileGrid} mx-auto grid max-w-sm grid-cols-5 gap-2 sm:gap-2.5`}>
                  {tiles.map((state, i) => {
                    const busted = state === "mine" && !won && lastPick === i;
                    const delay = state === "mine" && !busted ? 120 + ((i % 5) + Math.floor(i / 5)) * 40 : 0;
                    const faceStyle: CSSProperties | undefined = delay ? { animationDelay: `${delay}ms` } : undefined;
                    const iconStyle: CSSProperties | undefined = delay ? { animationDelay: `${delay + 100}ms` } : undefined;
                    const pending = loading && lastPick === i && state === "hidden";
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => { setLastPick(i); revealTile(i); }}
                        disabled={!roundId || gameOver || state !== "hidden" || loading}
                        aria-label={t("casino.mines.tileLabel", {
                          index: i + 1,
                          state: t(state === "hidden" ? "casino.mines.state.hidden" : state === "safe" ? "casino.mines.state.gem" : "casino.mines.state.mine"),
                        })}
                        className={`relative aspect-square min-h-11 rounded-xl border transition duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-500/25 ${
                          state !== "hidden"
                            ? "border-transparent"
                            : active
                              ? "cursor-pointer border-metal-200 bg-linear-to-b from-white to-metal-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_2px_4px_-2px_rgba(27,33,40,0.18)] hover:-translate-y-0.5 hover:border-metal-300 hover:shadow-[0_8px_16px_-8px_rgba(27,33,40,0.3)] active:translate-y-0 disabled:cursor-wait disabled:hover:translate-y-0"
                              : "border-metal-100 bg-metal-50"
                        } ${pending ? "animate-pulse" : ""}`}
                      >
                        {state !== "hidden" && (
                          <span
                            key={state}
                            style={faceStyle}
                            className={`absolute -inset-px flex items-center justify-center rounded-xl border ${
                              state === "safe"
                                ? `border-emerald-200 bg-emerald-50 text-emerald-600 ${styles.tileFlip}`
                                : busted
                                  ? `border-red-600 bg-red-600 text-white shadow-[0_8px_20px_-8px_rgba(220,38,38,0.6)] ${styles.tileBust}`
                                  : `border-red-200 bg-red-50 text-red-600 ${styles.tileFlip}`
                            }`}
                          >
                            <span className={`flex h-full w-full items-center justify-center ${styles.iconPop}`} style={iconStyle}>
                              {state === "safe" ? <GemIcon /> : <MineIcon />}
                            </span>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Game info */}
              {active && (
                <div className="mb-4 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-metal-100 bg-metal-100">
                  <div className="bg-metal-50 px-2 py-3 text-center"><div className="mb-1 text-xs text-metal-500">{revealedCount > 0 ? t("casino.mines.currentPayout") : t("casino.mines.current")}</div><div className="text-sm font-semibold tabular-nums text-emerald-700">{revealedCount > 0 ? formatMoney(currentPayout) : "—"}</div></div>
                  <div className="bg-metal-50 px-2 py-3 text-center"><div className="mb-1 text-xs text-metal-500">{t("casino.common.multiplier")}</div><div className="text-sm font-semibold tabular-nums text-amber-700">{formatMultiplier(locale, currentMultiplier)}</div></div>
                  <div className="bg-metal-50 px-2 py-3 text-center"><div className="mb-1 text-xs text-metal-500">{t("casino.mines.nextTile")}</div><div className="text-sm font-semibold tabular-nums text-metal-900">{formatMultiplier(locale, nextMultiplier)}</div></div>
                </div>
              )}

              {/* Result banner */}
              <div aria-live="polite">
                {gameOver && (
                  <div className={`mb-4 rounded-xl border p-4 text-center ${styles.pop} ${won ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"}`}>
                    <div className={`text-base font-semibold ${won ? "text-emerald-800" : "text-red-700"}`}>
                      {won ? t("casino.mines.cashedOutAmount", { amount: formatMoney(payout) }) : t("casino.mines.hitMine")}
                    </div>
                  </div>
                )}
              </div>

              {/* Controls */}
              {!roundId ? (
                <div className="space-y-6">
                  <div>
                    <label htmlFor="mines-bet" className="label">{t("casino.common.betAmount")}</label>
                    <div className="relative">
                      <input id="mines-bet" type="number" inputMode="numeric" min="100" step="100" value={betAmount} onChange={(e) => setBetAmount(e.target.value)} className="input-field min-h-12 pr-16 tabular-nums" placeholder="0" />
                      <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-metal-500">FCFA</span>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {QUICK_AMOUNTS.map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setBetAmount(String(v))}
                          className={`min-h-11 cursor-pointer rounded-lg border px-3 text-sm font-medium tabular-nums transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/20 ${
                            betAmount === String(v)
                              ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                              : "border-metal-200 bg-white text-metal-700 hover:border-metal-300 hover:bg-metal-50"
                          }`}
                        >
                          {formatMoney(v * 100)}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="flex items-baseline justify-between">
                      <label htmlFor="mines-count" className="label">{t("casino.mines.mineCountLabel")}</label>
                      <span className="font-heading text-lg font-semibold tabular-nums text-metal-900">{mineCount}</span>
                    </div>
                    <input id="mines-count" type="range" min="1" max="24" value={mineCount} onChange={(e) => setMineCount(Number(e.target.value))} className="h-11 w-full cursor-pointer accent-red-600" />
                    <div className="flex justify-between text-xs text-metal-500"><span>{t("casino.mines.easy")}</span><span>12</span><span>{t("casino.mines.hard")}</span></div>
                  </div>
                  <button onClick={startGame} disabled={loading} className="btn-primary min-h-12 w-full text-base focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/25">
                    {loading ? t("casino.mines.starting") : t("casino.mines.startGame")}
                  </button>
                </div>
              ) : !gameOver ? (
                <div className="flex gap-3">
                  <button
                    onClick={cashOut}
                    disabled={loading || revealedCount === 0}
                    className="btn-gold min-h-12 flex-1 text-base focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-500/30 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {loading
                      ? t("casino.mines.processing")
                      : revealedCount > 0
                        ? t("casino.mines.cashOutAmount", { amount: formatMoney(currentPayout) })
                        : t("casino.mines.cashOut")}
                  </button>
                </div>
              ) : (
                <button onClick={() => { resetGame(); refreshBalance(); }} className="btn-primary min-h-12 w-full text-base focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/25">
                  {t("casino.mines.playAgain")}
                </button>
              )}
            </div>
          </div>

          {/* Side panel */}
          <div className="space-y-4">
            <div className="card">
              <h3 className="mb-4 text-sm font-semibold text-metal-900">{t("casino.mines.howItWorks")}</h3>
              <ol className="space-y-3 text-sm leading-relaxed text-metal-600">
                {[
                  t("casino.mines.step1"),
                  t("casino.mines.step2"),
                  t("casino.mines.step3"),
                  t("casino.mines.step4"),
                ].map((step: string, idx: number) => (
                  <li key={step} className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/15">{idx + 1}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="card">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-metal-900">{t("casino.mines.multiplierTable")}</h3>
                <span className="text-xs text-metal-500">{t(mineCount > 1 ? "casino.mines.mineMany" : "casino.mines.mineOne", { count: mineCount })}</span>
              </div>
              <div className="divide-y divide-metal-100">
                {[1, 2, 3, 5, 8, 10].map((n) => {
                  const reached = active && revealedCount >= n;
                  return (
                    <div key={n} className={`flex justify-between py-2 text-sm transition-colors ${reached ? "text-metal-900" : ""}`}>
                      <span className={reached ? "font-medium text-emerald-700" : "text-metal-500"}>{t(n > 1 ? "casino.mines.tilesSafeMany" : "casino.mines.tilesSafeOne", { count: n })}</span>
                      <span className="font-semibold tabular-nums text-amber-700">{formatMultiplier(locale, calcMultiplier(mineCount, n, houseEdgeBps))}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            <FairnessPanel userId={userId} game="mines" refreshKey={fairKey} />
          </div>
        </div>
      )}
    </div>
  );
}
