"use client";

import { useEffect, useMemo, useRef, useState, useCallback, type CSSProperties } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageProvider";
import { casinoError } from "../errors";
import FairnessPanel from "../FairnessPanel";
import GameHeader from "../GameHeader";
import { formatMultiplier, formatPercent } from "../format";
import { demoConfig } from "../demo/engine";
import { useCasinoMode, useDemoCasino } from "../demo/useDemoCasino";
import { ConsoleSkeleton, DemoInfoCard, ExcludedNotice, ModeBar, balanceLabel } from "../demo/DemoUI";
import stage from "../stage.module.css";
import m from "./mines.module.css";

const GRID_SIZE = 25;
const QUICK_AMOUNTS = [500, 1000, 5000, 25000];
const MINE_PRESETS = [1, 3, 5, 10, 24];

type TileState = "hidden" | "safe" | "mine";

/** An open round to resume (get_active_mines_round, or the demo engine's equivalent). */
type ActiveRound = { round_id: string; stake_cents: number; mine_count: number; revealed: number[] | null };

function calcMultiplier(mineCount: number, revealed: number, houseEdgeBps: number): number {
  if (revealed === 0) return 1;
  let prob = 1;
  for (let i = 0; i < revealed; i++) {
    prob *= (GRID_SIZE - mineCount - i) / (GRID_SIZE - i);
  }
  const factor = (10000 - houseEdgeBps) / 10000;
  return prob > 0 ? (1 / prob) * factor : 0;
}

/** "25 000" for a chip whose label already says FCFA. */
function shortFrancs(francs: number): string {
  return formatMoney(francs * 100).replace(/\s*FCFA$/, "");
}

/** Faceted emerald: six flat facets lit from the top left. */
function Gem({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M6 25 18 11h28l12 14-26 31z" fill="#065f46" />
      <path d="M6 25 18 11l5 14z" fill="#6ee7b7" />
      <path d="M18 11h28l-5 14H23z" fill="#a7f3d0" />
      <path d="M46 11l12 14H41z" fill="#34d399" />
      <path d="M6 25h17l9 31z" fill="#10b981" />
      <path d="M23 25h18l-9 31z" fill="#059669" />
      <path d="M41 25h17L32 56z" fill="#047857" />
      <path d="M21 13h12l-4 6h-6z" fill="#ffffff" fillOpacity={0.55} />
      <path d="M6 25 18 11h28l12 14-26 31z M6 25h52 M23 25l9 31 9-31 M18 11l5 14 M46 11l-5 14" fill="none" stroke="#ecfdf5" strokeOpacity={0.45} strokeWidth={1} strokeLinejoin="round" />
    </svg>
  );
}

/** Round black bomb with a lit fuse. Gradients come from <BoardDefs />. */
function Bomb({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M40 16c3-6 8-8 13-6" fill="none" stroke="#b08a4a" strokeWidth={2.4} strokeLinecap="round" />
      <rect x="34" y="13" width="11" height="9" rx="2" transform="rotate(38 39.5 17.5)" fill="url(#mn-cap)" />
      <circle cx="29" cy="37" r="19" fill="url(#mn-bomb)" />
      <circle cx="29" cy="37" r="19" fill="none" stroke="#000" strokeOpacity={0.5} />
      <ellipse cx="22" cy="29" rx="6" ry="3.6" transform="rotate(-35 22 29)" fill="#fff" fillOpacity={0.32} />
      <path d="M54 4.5l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6z" fill="#fde68a" />
      <circle cx="54" cy="10" r="2.2" fill="#fff7ed" />
    </svg>
  );
}

/** Four-point star used for the gem twinkle. */
function Sparkle({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 0c.8 6.4 5.6 11.2 12 12-6.4.8-11.2 5.6-12 12-.8-6.4-5.6-11.2-12-12C6.4 11.2 11.2 6.4 12 0z" fill="#f0fdf4" />
    </svg>
  );
}

/** Display only: counts a won amount up over ~600 ms (straight to the value with reduced motion). */
function useCountUp(target: number, run: boolean): number {
  const [value, setValue] = useState(target);
  const raf = useRef(0);
  useEffect(() => {
    if (!run || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setValue(target); return; }
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 600);
      setValue(Math.round(target * (1 - (1 - k) ** 3)));
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [target, run]);
  return value;
}

/** Gradients shared by every bomb on the board (defined once, never display:none). */
function BoardDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="mn-bomb" cx="38%" cy="32%" r="72%">
          <stop offset="0%" stopColor="#5b6472" />
          <stop offset="38%" stopColor="#1f242c" />
          <stop offset="100%" stopColor="#050608" />
        </radialGradient>
        <linearGradient id="mn-cap" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#9aa3ad" />
          <stop offset="100%" stopColor="#3a414b" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export default function MinesPage() {
  const { t, locale } = useLanguage();
  const [balance, setBalance] = useState(0);
  const [userId, setUserId] = useState("");
  const [gameId, setGameId] = useState("");
  // The casino_games row when readable (players only see enabled games); demo falls back to the live defaults.
  const [gameRow, setGameRow] = useState<{ house_edge_bps: number; min_bet_cents: number; max_bet_cents: number } | null>(null);
  const [loaded, setLoaded] = useState(false);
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
        supabase.from("casino_games").select("*").eq("slug", "mines").maybeSingle(),
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
      ]);

      if (gameRes.data) {
        setGameRow(gameRes.data);
        if (gameRes.data.enabled) setGameId(gameRes.data.id);
      }
      setBalance(walletRes.data?.balance_cents || 0);
      setLoaded(true);
      // An open round (real or demo) is resumed by the mode effect below.
    }
    load();
  }, []);

  // Real money only when the game is enabled; otherwise (or on request) the demo.
  const { mode, isDemo, setMode } = useCasinoMode(!!gameId);
  const demo = useDemoCasino(userId);
  const cfg = useMemo(() => demoConfig("mines", gameRow), [gameRow]);
  const minBet = cfg.min_bet_cents;
  const maxBet = cfg.max_bet_cents;
  const houseEdgeBps = cfg.house_edge_bps;
  const shownBalance = isDemo ? demo.balance : balance;
  const readyToPlay = loaded && demo.ready;

  const currentMultiplier = calcMultiplier(mineCount, revealedCount, houseEdgeBps);
  const nextMultiplier = calcMultiplier(mineCount, revealedCount + 1, houseEdgeBps);
  const stakeCents = Math.round((parseFloat(betAmount) || 0) * 100);
  const currentPayout = Math.floor(stakeCents * currentMultiplier);
  const nextPayout = Math.floor(stakeCents * nextMultiplier);

  const startGame = useCallback(async () => {
    if (!userId || (!isDemo && !gameId)) return;
    setError("");
    const cents = Math.floor(parseFloat(betAmount)) * 100; // whole francs
    if (isNaN(cents) || cents <= 0) { setError(t("casino.common.invalidAmount")); return; }
    if (cents < minBet) { setError(t("casino.common.minBet", { amount: formatMoney(minBet) })); return; }
    if (cents > maxBet) { setError(t("casino.common.maxBet", { amount: formatMoney(maxBet) })); return; }
    if (cents > shownBalance) { setError(t("casino.common.insufficientBalance")); return; }

    setLoading(true);
    const supabase = createClient();
    // Outcomes come from the committed seed pair (FairnessPanel); the server
    // only validates this argument, which older clients still send.
    const clientSeed = "committed-pair";

    // Demo: the engine draws the board now and keeps the mines to itself until the round ends.
    const { data, error: rpcError } = isDemo
      ? demo.minesStart(cfg, cents, mineCount)
      : await supabase.rpc("start_mines", {
          p_user_id: userId,
          p_game_id: gameId,
          p_stake_cents: cents,
          p_client_seed: clientSeed,
          p_mine_count: mineCount,
        });

    if (rpcError || !data) { setError(casinoError(t, rpcError)); setLoading(false); return; }

    setRoundId(data.round_id);
    setTiles(Array(GRID_SIZE).fill("hidden"));
    setRevealedCount(0);
    setGameOver(false);
    setWon(false);
    setPayout(0);
    setLastPick(null);
    setLoading(false);
    if (isDemo) {
      demo.refresh();
    } else {
      setBalance((prev) => prev - cents);
      setFairKey((k: number) => k + 1);
    }
  }, [gameId, userId, isDemo, demo, cfg, betAmount, mineCount, shownBalance, minBet, maxBet, t]);

  const revealTile = useCallback(async (index: number) => {
    if (!roundId || gameOver || tiles[index] !== "hidden" || loading) return;
    setLoading(true);
    const supabase = createClient();

    const { data, error: rpcError } = isDemo
      ? demo.minesReveal(roundId, index)
      : await supabase.rpc("reveal_mine_tile", {
          p_user_id: userId,
          p_round_id: roundId,
          p_tile_index: index,
        });

    if (rpcError || !data) { setError(casinoError(t, rpcError)); setLoading(false); return; }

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
      if (isDemo) demo.refresh();
    } else {
      newTiles[index] = "safe";
      setTiles(newTiles);
      setRevealedCount((prev) => prev + 1);
    }
    setLoading(false);
  }, [roundId, gameOver, tiles, loading, userId, isDemo, demo, t]);

  const cashOut = useCallback(async () => {
    if (!roundId || gameOver || loading) return;
    setLoading(true);
    const supabase = createClient();

    const { data, error: rpcError } = isDemo
      ? demo.minesCashout(roundId)
      : await supabase.rpc("cashout_mines", {
          p_user_id: userId,
          p_round_id: roundId,
        });

    if (rpcError || !data) { setError(casinoError(t, rpcError)); setLoading(false); return; }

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
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(30);
    if (isDemo) demo.refresh();
    else setBalance(data.new_balance);
    setLoading(false);
  }, [roundId, gameOver, tiles, loading, userId, isDemo, demo, t]);

  const resetGame = useCallback(() => {
    setRoundId(null);
    setTiles(Array(GRID_SIZE).fill("hidden"));
    setRevealedCount(0);
    setGameOver(false);
    setWon(false);
    setPayout(0);
    setLastPick(null);
    setError("");
  }, []);

  async function refreshBalance() {
    if (isDemo) { demo.refresh(); return; }
    const supabase = createClient();
    const walletRes = await supabase.from("wallets").select("balance_cents").eq("user_id", userId).single();
    if (walletRes.data) setBalance(walletRes.data.balance_cents);
  }

  /* Each mode has its own open round: real ones resume from the server (as before),
     demo ones from the engine. Switching mode clears the board first. */
  useEffect(() => {
    if (!readyToPlay) return;
    let cancelled = false;
    const resume = (open: ActiveRound | null) => {
      if (cancelled || !open) return;
      const revealed: number[] = open.revealed || [];
      const resumed: TileState[] = Array(GRID_SIZE).fill("hidden");
      revealed.forEach((i: number) => { resumed[i] = "safe"; });
      setRoundId(open.round_id);
      setMineCount(open.mine_count);
      setBetAmount(String(open.stake_cents / 100));
      setTiles(resumed);
      setRevealedCount(revealed.length);
    };
    resetGame();
    if (isDemo) {
      resume(demo.minesActive());
    } else {
      (async () => {
        const supabase = createClient();
        const { data: open } = await supabase.rpc("get_active_mines_round", { p_user_id: userId });
        resume((open as ActiveRound | null) ?? null);
      })();
    }
    return () => { cancelled = true; };
    // Only on load and on a mode change; `demo` and `userId` are settled by then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readyToPlay, isDemo]);

  const active = !!roundId && !gameOver;
  const safeTotal = GRID_SIZE - mineCount;
  const boardFull = revealedCount >= safeTotal;
  // Display only: once the round is over and every mine is known, the other closed tiles are gems.
  const minesShown = tiles.filter((s: TileState) => s === "mine").length;
  const boardKnown = gameOver && minesShown === mineCount;
  const busted = gameOver && !won;
  const origin = lastPick ?? 12;
  const cashMultiplier = stakeCents > 0 ? payout / stakeCents : currentMultiplier;
  const shownPayout = useCountUp(payout, gameOver && won);
  const scaleBet = (factor: number) => setBetAmount((v: string) => {
    const next = Math.floor((Math.floor(parseFloat(v) || 0)) * factor);
    return next > 0 ? String(next) : v;
  });
  // Chance that the next tile is a gem: gems still hidden / tiles still hidden.
  const nextChance = GRID_SIZE - revealedCount > 0 ? (safeTotal - revealedCount) / (GRID_SIZE - revealedCount) : 0;

  return (
    <div>
      <GameHeader game="mines" title={t("casino.mines.title")} subtitle={t("casino.mines.subtitle")} playing={active} demo={loaded && isDemo && !demo.excludedUntil} />

      {!readyToPlay ? (
        <ConsoleSkeleton game="mines" />
      ) : demo.excludedUntil ? (
        <ExcludedNotice />
      ) : (
        <div className="space-y-6">
          <section className={`${stage.console} p-3 sm:p-5`} data-game="mines" aria-label={t("casino.mines.title")}>
            <ModeBar
              mode={mode}
              onMode={setMode}
              realOpen={!!gameId}
              locked={active || loading}
              onReset={demo.reset}
              className="mb-3 sm:mb-4"
            />
            <BoardDefs />
            <div className="grid gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-5">
              {/* Stage: multipliers + board */}
              <div className={`${stage.stage} p-3 sm:p-5`}>
               <div className="mx-auto flex w-full max-w-120 flex-col gap-3 sm:gap-4">
                <div className={m.hud}>
                  <div className={`${m.hudCell} ${m.hudCellGold}`}>
                    <span className={m.hudLabel}>{t("casino.common.multiplier")}</span>
                    <strong key={`c${revealedCount}${busted ? "x" : ""}`} className={`${m.hudValue} ${busted ? m.hudLost : m.hudGold} ${revealedCount > 0 ? m.revealDim : ""}`}>
                      {formatMultiplier(locale, busted ? 0 : gameOver && won ? cashMultiplier : currentMultiplier)}
                    </strong>
                    <span className={m.hudSub}>
                      {busted ? formatMoney(0) : gameOver && won ? formatMoney(payout) : stakeCents > 0 ? formatMoney(currentPayout) : "—"}
                    </span>
                  </div>
                  <div className={m.hudCell}>
                    <span className={m.hudLabel}>{t("casino.mines.nextTile")}</span>
                    <strong className={`${m.hudValue} ${m.hudAccent}`}>
                      {boardFull || gameOver ? "—" : formatMultiplier(locale, nextMultiplier)}
                    </strong>
                    <span className={m.hudSub}>
                      {boardFull || gameOver || stakeCents <= 0 ? "—" : formatMoney(nextPayout)}
                    </span>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[#c9d3dd]">
                    <span className="tabular-nums">{t("casino.mines.progress", { revealed: revealedCount, total: safeTotal })}</span>
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Bomb className="h-4 w-4" />
                      {t(mineCount > 1 ? "casino.mines.mineMany" : "casino.mines.mineOne", { count: mineCount })}
                    </span>
                  </div>
                  <div className={m.progress} aria-hidden="true">
                    <div className={m.progressFill} style={{ transform: `scaleX(${safeTotal > 0 ? revealedCount / safeTotal : 0})` }} />
                  </div>
                </div>

                <div className={m.boardWrap}>
                  <div
                    key={busted ? "bust" : "board"}
                    className={`${m.board} ${busted ? m.boardShake : ""}`}
                    role="group"
                    aria-label={t("casino.mines.boardLabel")}
                  >
                    {tiles.map((state: TileState, i: number) => {
                      const isBust = state === "mine" && busted && lastPick === i;
                      const closedGem = state === "hidden" && boardKnown;
                      const shownState: TileState = closedGem ? "safe" : state;
                      const dist = Math.max(Math.abs((i % 5) - (origin % 5)), Math.abs(Math.floor(i / 5) - Math.floor(origin / 5)));
                      const dimDelay: CSSProperties = { animationDelay: `${(busted ? 320 : 160) + dist * 70}ms` };
                      const pending = loading && lastPick === i && state === "hidden";
                      const open = state !== "hidden" || closedGem;
                      const dim = (state === "mine" && !isBust) || closedGem;
                      const label = t("casino.mines.tileLabel", {
                        index: i + 1,
                        state: t(shownState === "hidden" ? "casino.mines.state.hidden" : shownState === "safe" ? "casino.mines.state.gem" : "casino.mines.state.mine"),
                      });
                      const tileClass = !open
                        ? `${m.tile} ${active ? (loading ? m.tileWait : m.tileLive) : m.tileIdle} ${pending ? m.pending : ""}`
                        : `${m.tile} ${m.open} ${isBust ? m.openBust : dim ? m.openDim : m.openGem}`;
                      return (
                        <button
                          key={i}
                          type="button"
                          onClick={() => { if (state !== "hidden" || loading) return; setLastPick(i); revealTile(i); }}
                          disabled={!roundId || gameOver}
                          aria-disabled={!active || state !== "hidden" || loading || undefined}
                          aria-label={label}
                          className={tileClass}
                        >
                          {state === "safe" && (
                            <span className={m.face}>
                              <span className={m.halo} />
                              <span className={`${m.face} ${m.reveal}`}><Gem className={m.icon} /></span>
                              <Sparkle className={m.twinkle} />
                              <Sparkle className={`${m.twinkle} ${m.twinkleLate}`} />
                            </span>
                          )}
                          {isBust && (
                            <span className={m.face}>
                              <span className={m.flash} />
                              <span className={`${m.face} ${m.bust}`}><Bomb className={m.icon} /></span>
                            </span>
                          )}
                          {state === "mine" && !isBust && (
                            <span className={`${m.face} ${m.revealDim}`} style={dimDelay}><Bomb className={m.iconDim} /></span>
                          )}
                          {closedGem && (
                            <span className={`${m.face} ${m.revealDim}`} style={dimDelay}><Gem className={m.iconDim} /></span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {gameOver && won && (
                    <div className={m.winCard} aria-hidden="true">
                      <span className={m.winMult}>{formatMultiplier(locale, cashMultiplier)}</span>
                      <span className={m.winDivider} />
                      <span className={m.winAmount}>{formatMoney(shownPayout)}</span>
                    </div>
                  )}
                </div>

                <div className="flex min-h-10 items-center justify-center text-center" aria-live="polite">
                  {gameOver ? (
                    <span className={`${won ? stage.win : stage.lose} ${m.revealDim}`}>
                      {won ? t("casino.mines.cashedOutAmount", { amount: formatMoney(payout) }) : t("casino.mines.hitMine")}
                    </span>
                  ) : active ? (
                    <span className={m.hint}>{revealedCount > 0 ? t("casino.mines.keepGoing") : t("casino.mines.pickHint")}</span>
                  ) : (
                    <span className={m.hint}>{t("casino.mines.setupHint")}</span>
                  )}
                </div>
               </div>
              </div>

              {/* Controls */}
              <div className={`${stage.panel} flex flex-col gap-4 p-4`}>
                <div className="flex items-center justify-between gap-2">
                  <span className={stage.balance}>
                    {balanceLabel(t, isDemo)} <strong className={isDemo ? "text-[#fde68a]!" : ""}>{formatMoney(shownBalance)}</strong>
                  </span>
                </div>

                {error && <div role="alert" className={stage.error}>{error}</div>}

                {!gameOver && (
                  <div className={`${stage.stats} grid-cols-2!`}>
                    <div className={stage.stat}>
                      <div className={stage.statLabel}>{t("casino.common.winChance")}</div>
                      <div className={stage.statValue}>{boardFull ? "—" : formatPercent(locale, nextChance * 100)}</div>
                    </div>
                    <div className={stage.stat}>
                      <div className={stage.statLabel}>{t("casino.mines.gemsLeft")}</div>
                      <div className={stage.statValue}>{safeTotal - revealedCount}</div>
                    </div>
                  </div>
                )}

                {!roundId ? (
                  <>
                    <div>
                      <label htmlFor="mines-bet" className={stage.label}>{t("casino.common.betAmount")}</label>
                      <div className={m.betRow}>
                        <div className="relative">
                          <input id="mines-bet" type="number" inputMode="numeric" min="100" step="100" value={betAmount} onChange={(e) => setBetAmount(e.target.value)} className={`${stage.field} pr-16`} placeholder="0" />
                          <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-[#9aa6b2]">FCFA</span>
                        </div>
                        <button type="button" onClick={() => scaleBet(0.5)} aria-label={t("casino.mines.half")} className={`${stage.chip} ${m.betScale}`}>½</button>
                        <button type="button" onClick={() => scaleBet(2)} aria-label={t("casino.mines.double")} className={`${stage.chip} ${m.betScale}`}>×2</button>
                      </div>
                      <div className="mt-2 grid grid-cols-4 gap-2">
                        {QUICK_AMOUNTS.map((v: number) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => setBetAmount(String(v))}
                            aria-label={formatMoney(v * 100)}
                            aria-pressed={betAmount === String(v)}
                            className={`${stage.chip} ${betAmount === String(v) ? stage.chipActive : ""}`}
                          >
                            {shortFrancs(v)}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <span id="mines-count-label" className={`${stage.label} mb-0!`}>{t("casino.mines.mineCountLabel")}</span>
                        <div className={m.stepper} role="group" aria-labelledby="mines-count-label">
                          <button type="button" className={m.stepBtn} aria-label={t("casino.mines.fewer")} disabled={mineCount <= 1} onClick={() => setMineCount((c: number) => Math.max(1, c - 1))}>
                            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} aria-hidden="true"><path strokeLinecap="round" d="M5 12h14" /></svg>
                          </button>
                          <output className={m.stepValue} aria-live="polite">{mineCount}</output>
                          <button type="button" className={m.stepBtn} aria-label={t("casino.mines.more")} disabled={mineCount >= 24} onClick={() => setMineCount((c: number) => Math.min(24, c + 1))}>
                            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} aria-hidden="true"><path strokeLinecap="round" d="M12 5v14M5 12h14" /></svg>
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-5 gap-2">
                        {MINE_PRESETS.map((n: number) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setMineCount(n)}
                            aria-pressed={mineCount === n}
                            aria-label={t(n > 1 ? "casino.mines.mineMany" : "casino.mines.mineOne", { count: n })}
                            className={`${stage.chip} ${mineCount === n ? stage.chipActive : ""}`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className={stage.playDock}>
                      <button type="button" onClick={startGame} disabled={loading} className={stage.play}>
                        {loading ? t("casino.mines.starting") : t("casino.mines.startGame")}
                      </button>
                    </div>
                  </>
                ) : !gameOver ? (
                  <>
                    <div className={stage.playDock}>
                      <button
                        type="button"
                        onClick={cashOut}
                        disabled={loading || revealedCount === 0}
                        className={`${stage.play} ${m.cashout}`}
                      >
                        {loading
                          ? t("casino.mines.processing")
                          : revealedCount > 0
                            ? <span className={m.cashoutAmount}>{t("casino.mines.cashOutAmount", { amount: formatMoney(currentPayout) })}</span>
                            : t("casino.mines.cashOut")}
                      </button>
                    </div>
                    <div className={m.summary}>
                      <div className={m.summaryCell}>
                        <div className={stage.statLabel}>{t("casino.mines.stake")}</div>
                        <div className={stage.statValue}>{formatMoney(stakeCents)}</div>
                      </div>
                      <div className={m.summaryCell}>
                        <div className={stage.statLabel}>{t("casino.mines.mineCountLabel")}</div>
                        <div className={stage.statValue}>{mineCount}</div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className={stage.playDock}>
                    <button type="button" onClick={() => { resetGame(); refreshBalance(); }} className={stage.play}>
                      {t("casino.mines.playAgain")}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>

          <div className="grid items-start gap-6 lg:grid-cols-3">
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
                {[1, 2, 3, 5, 8, 10].map((n: number) => {
                  const reached = active && revealedCount >= n;
                  return (
                    <div key={n} className="flex justify-between py-2 text-sm">
                      <span className={reached ? "font-medium text-emerald-700" : "text-metal-500"}>{t(n > 1 ? "casino.mines.tilesSafeMany" : "casino.mines.tilesSafeOne", { count: n })}</span>
                      <span className="font-semibold tabular-nums text-amber-700">{n <= safeTotal ? formatMultiplier(locale, calcMultiplier(mineCount, n, houseEdgeBps)) : "—"}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            {isDemo ? <DemoInfoCard game="mines" steps={false} /> : <FairnessPanel userId={userId} game="mines" refreshKey={fairKey} />}
          </div>
        </div>
      )}
    </div>
  );
}
