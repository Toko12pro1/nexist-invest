"use client";

import { useEffect, useMemo, useState, useCallback, type CSSProperties } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageProvider";
import { casinoError } from "../errors";
import FairnessPanel from "../FairnessPanel";
import GameHeader from "../GameHeader";
import { formatMultiplier, formatPercent } from "../format";
import { demoConfig } from "../demo/engine";
import { useCasinoMode, useDemoCasino } from "../demo/useDemoCasino";
import { ConsoleSkeleton, DemoInfoCard, DemoTag, ExcludedNotice, ModeBar, balanceLabel } from "../demo/DemoUI";
import stage from "../stage.module.css";
import d from "./dice.module.css";

const QUICK_AMOUNTS = [500, 1000, 5000, 25000];

/** Display only: the shortest time the die tumbles, so an instant server reply still reads as a roll. */
const MIN_ROLL_MS = 650;

type DiceRound = {
  id: string;
  stake_cents: number;
  payout_cents: number;
  created_at: string;
  result: { roll?: number; target?: number; bet_over?: boolean; multiplier?: number } | null;
};

/** Pip positions (row, column) on a 3×3 grid for each face value. */
const PIPS: Record<number, [number, number][]> = {
  2: [[1, 1], [3, 3]],
  3: [[1, 1], [2, 2], [3, 3]],
  4: [[1, 1], [1, 3], [3, 1], [3, 3]],
  5: [[1, 1], [1, 3], [2, 2], [3, 1], [3, 3]],
  6: [[1, 1], [1, 3], [2, 1], [2, 3], [3, 1], [3, 3]],
};

/** Win burst: angle, distance, delay and colour of each spark. */
const SPARKS = Array.from({ length: 12 }, (_: unknown, i: number) => ({
  a: `${i * 30 + (i % 2 ? 9 : 0)}deg`,
  r: `${i % 3 === 0 ? 6.25 : i % 3 === 1 ? 5 : 4.25}rem`,
  d: `${(i % 4) * 0.025}s`,
  c: i % 3 === 2 ? "#fcd34d" : i % 2 ? "#a7f3d0" : "#34d399",
}));

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Display only: counts a win up from 0 over ~600 ms (instant with reduced motion). */
function useCountUp(target: number, run: boolean, key: number): number {
  const [value, setValue] = useState(target);
  useEffect(() => {
    if (!run || prefersReducedMotion()) { setValue(target); return; }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 600);
      setValue(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [target, run, key]);
  return value;
}

/** A short buzz on a win, where the phone supports it. */
function buzz() {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(30);
  } catch {
    // Not supported: nothing to do.
  }
}

/** Whole francs without the currency suffix, for the quick-amount chips ("1 000"). */
function francs(value: number): string {
  return formatMoney(value * 100).replace(/\s*FCFA$/, "");
}

function DieFace({ value, className }: { value: number; className: string }) {
  return (
    <span className={`${d.face} ${className}`}>
      {value === 1 ? (
        <span className={d.mono}>N</span>
      ) : (
        PIPS[value].map(([row, col]: [number, number]) => (
          <span key={`${row}-${col}`} className={d.pip} style={{ gridArea: `${row} / ${col}` }} />
        ))
      )}
    </span>
  );
}

/** Decorative 3D die: tumbles while the server decides, then springs back to rest. */
function Die({ phase, dim }: { phase: "idle" | "rolling" | "landed"; dim: boolean }) {
  return (
    <div className={`${d.dieScene} ${dim ? d.dieDim : ""}`} aria-hidden="true">
      <div className={d.diePool} />
      <div className={`${d.dieShadow} ${phase === "rolling" ? d.shadowHop : ""}`} />
      <div className={`${d.dieHop} ${phase === "rolling" ? d.hop : phase === "landed" ? d.drop : ""}`}>
        <div className={`${d.die} ${phase === "rolling" ? d.tumble : phase === "landed" ? d.settle : ""}`}>
          <span className={d.core} />
          <span className={`${d.core} ${d.coreX}`} />
          <span className={`${d.core} ${d.coreY}`} />
          <DieFace value={1} className={d.front} />
          <DieFace value={6} className={d.back} />
          <DieFace value={2} className={d.top} />
          <DieFace value={5} className={d.bottom} />
          <DieFace value={3} className={d.left} />
          <DieFace value={4} className={d.right} />
        </div>
      </div>
    </div>
  );
}

export default function DicePage() {
  const { t, locale } = useLanguage();
  const [balance, setBalance] = useState(0);
  const [userId, setUserId] = useState("");
  const [gameId, setGameId] = useState("");
  // The casino_games row when readable (players only see enabled games); demo falls back to the live defaults.
  const [gameRow, setGameRow] = useState<{ house_edge_bps: number; min_bet_cents: number; max_bet_cents: number } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [betAmount, setBetAmount] = useState("");
  const [target, setTarget] = useState(50);
  const [betOver, setBetOver] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [result, setResult] = useState<{ roll: number; won: boolean; payout: number } | null>(null);
  const [history, setHistory] = useState<DiceRound[]>([]);
  const [error, setError] = useState("");
  // Display only: a scrambling number shown while the server call is in flight.
  const [scramble, setScramble] = useState(50);
  // Display only: counts settled rounds so the landing animations replay each time.
  const [round, setRound] = useState(0);
  // Display only: the multiplier the settled bet was placed at (the slider may move afterwards).
  const [resultMult, setResultMult] = useState(0);
  // Bumped after each bet so the fairness panel shows the next nonce.
  const [fairKey, setFairKey] = useState(0);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoaded(true); return; }
      setUserId(user.id);

      const [gameRes, walletRes, historyRes] = await Promise.all([
        supabase.from("casino_games").select("*").eq("slug", "dice").maybeSingle(),
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
        supabase.from("casino_rounds").select("*").eq("user_id", user.id).eq("result->>game_type", "dice").order("created_at", { ascending: false }).limit(20),
      ]);

      if (gameRes.data) {
        setGameRow(gameRes.data);
        if (gameRes.data.enabled) setGameId(gameRes.data.id);
      }
      setBalance(walletRes.data?.balance_cents || 0);
      setHistory(historyRes.data || []);
      setLoaded(true);
    }
    load();
  }, []);

  // Real money only when the game is enabled; otherwise (or on request) the demo.
  const { mode, isDemo, setMode } = useCasinoMode(!!gameId);
  const demo = useDemoCasino(userId);
  const cfg = useMemo(() => demoConfig("dice", gameRow), [gameRow]);
  const minBet = cfg.min_bet_cents;
  const maxBet = cfg.max_bet_cents;
  const houseEdgeBps = cfg.house_edge_bps;
  const shownBalance = isDemo ? demo.balance : balance;
  const shownHistory: DiceRound[] = isDemo ? demo.history<DiceRound>("dice") : history;

  // A result from one mode is never shown in the other.
  useEffect(() => {
    setResult(null);
    setError("");
  }, [mode]);

  useEffect(() => {
    if (!playing) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setScramble(Math.floor(Math.random() * 100) + 1), 55);
    return () => window.clearInterval(id);
  }, [playing]);

  const winChance = betOver ? 100 - target : target - 1;
  const multiplier = winChance > 0 ? (100 / winChance) * ((10000 - houseEdgeBps) / 10000) : 0;

  const placeBet = useCallback(async () => {
    if (!userId || (!isDemo && !gameId)) return;
    setError("");
    setResult(null);
    const cents = Math.floor(parseFloat(betAmount)) * 100; // whole francs
    if (isNaN(cents) || cents <= 0) { setError(t("casino.common.invalidAmount")); return; }
    if (cents < minBet) { setError(t("casino.common.minBet", { amount: formatMoney(minBet) })); return; }
    if (cents > maxBet) { setError(t("casino.common.maxBet", { amount: formatMoney(maxBet) })); return; }
    if (cents > shownBalance) { setError(t("casino.common.insufficientBalance")); return; }

    setPlaying(true);
    const startedAt = Date.now();
    const supabase = createClient();
    // Outcomes come from the committed seed pair (FairnessPanel); the server
    // only validates this argument, which older clients still send.
    const clientSeed = "committed-pair";

    // Demo: same maths in the browser, play money only (never the wallet or the ledger).
    const { data, error: rpcError } = isDemo
      ? demo.dice(cfg, cents, target, betOver)
      : await supabase.rpc("play_dice", {
          p_user_id: userId,
          p_game_id: gameId,
          p_stake_cents: cents,
          p_client_seed: clientSeed,
          p_target: target,
          p_bet_over: betOver,
        });

    if (rpcError || !data) { setError(casinoError(t, rpcError)); setPlaying(false); return; }

    // Display only: let the die tumble a moment even when the server answers at once.
    const hold = prefersReducedMotion() ? 0 : MIN_ROLL_MS - (Date.now() - startedAt);
    if (hold > 0) await new Promise<void>((resolve) => window.setTimeout(resolve, hold));

    setResult({ roll: data.roll, won: data.won, payout: data.payout });
    setResultMult(multiplier);
    setRound((n: number) => n + 1);
    setPlaying(false);
    if (data.won) buzz();

    if (isDemo) { demo.refresh(); return; }
    setFairKey((k: number) => k + 1);

    const walletRes = await supabase.from("wallets").select("balance_cents").eq("user_id", userId).single();
    if (walletRes.data) setBalance(walletRes.data.balance_cents);

    const historyRes = await supabase.from("casino_rounds").select("*").eq("user_id", userId).eq("result->>game_type", "dice").order("created_at", { ascending: false }).limit(20);
    setHistory(historyRes.data || []);
  }, [gameId, userId, isDemo, demo, cfg, betAmount, target, betOver, shownBalance, minBet, maxBet, t, multiplier]);

  /** ½ and ×2: adjust the typed stake, kept inside the game's bet range. */
  function scaleBet(factor: number) {
    const current = Math.floor(parseFloat(betAmount)) || 0;
    const min = Math.ceil(minBet / 100);
    const max = Math.floor(maxBet / 100);
    const next = current <= 0 ? min : Math.min(max, Math.max(min, Math.floor(current * factor)));
    setBetAmount(String(next));
  }

  function nudgeTarget(delta: number) {
    setTarget((v: number) => Math.min(98, Math.max(2, v + delta)));
  }

  const timeFormat = useMemo(() => new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }), [locale]);

  // Visual track: where the winning zone sits and where the marker points.
  const markerRaw = playing ? scramble : result ? Number(result.roll) : null;
  const markerPos = markerRaw === null || isNaN(markerRaw) ? null : Math.min(100, Math.max(0, markerRaw));

  const phase: "idle" | "rolling" | "landed" = playing ? "rolling" : result ? "landed" : "idle";
  const won = phase === "landed" && !!result?.won;
  const lost = phase === "landed" && !!result && !result.won;
  const potentialWin = Math.floor((parseFloat(betAmount) || 0) * 100 * multiplier);

  const caption = playing
    ? t("casino.dice.rolling")
    : result
      ? t("casino.dice.youRolled")
      : t(betOver ? "casino.dice.promptOver" : "casino.dice.promptUnder", { target });
  const resultText = result ? (result.won ? t("casino.dice.win", { amount: formatMoney(result.payout) }) : t("casino.dice.lose")) : "";
  const countedPayout = useCountUp(result?.payout ?? 0, won, round);
  const announcement = playing ? t("casino.dice.rolling") : result ? `${t("casino.dice.youRolled")} ${result.roll}. ${resultText}` : "";

  const strip = shownHistory.slice(0, 8);

  return (
    <div className="@container">
      <GameHeader game="dice" title={t("casino.dice.title")} subtitle={t("casino.dice.subtitle")} playing={playing} demo={loaded && isDemo && !demo.excludedUntil} />

      {!loaded || !demo.ready ? (
        <ConsoleSkeleton game="dice" />
      ) : demo.excludedUntil ? (
        <ExcludedNotice />
      ) : (
        <>
          <div className={stage.console} data-game="dice">
            <ModeBar
              mode={mode}
              onMode={setMode}
              realOpen={!!gameId}
              locked={playing}
              onReset={demo.reset}
              className="px-2.5 pt-2.5 sm:px-3.5 sm:pt-3.5"
            />
            <div className={`${d.grid} @4xl:grid-cols-[minmax(0,1fr)_22rem]`}>
              {/* ---------- Stage ---------- */}
              <section className={`${stage.stage} ${d.stage}`} aria-label={t("casino.dice.title")}>
                <div className={d.ambient} aria-hidden="true" />
                {won && <div key={`flash-${round}`} className={d.flash} aria-hidden="true" />}
                {lost && <div key={`lflash-${round}`} className={d.loseFlash} aria-hidden="true" />}

                <p className="sr-only" aria-live="polite">{announcement}</p>

                <div className={d.topRow}>
                  <ol className={d.strip} aria-label={t("casino.dice.lastResults")}>
                    {strip.map((r: DiceRound, i: number) => {
                      const rowWon = r.payout_cents > 0;
                      const roll = r.result?.roll ?? "—";
                      return (
                        <li
                          key={r.id}
                          className={`${d.pill} ${rowWon ? d.pillWin : d.pillLose} ${i === 0 && round > 0 ? d.pillNew : ""}`}
                        >
                          <span aria-hidden="true">{roll}</span>
                          <span className="sr-only">{t("casino.dice.rollLabel", { value: roll })}</span>
                        </li>
                      );
                    })}
                    {Array.from({ length: Math.max(0, 8 - strip.length) }, (_: unknown, i: number) => (
                      <li key={`ghost-${i}`} className={`${d.pill} ${d.pillGhost}`} aria-hidden="true" />
                    ))}
                  </ol>
                </div>

                <div className={d.hero}>
                  <Die phase={phase} dim={lost} />
                  <div className={d.readout} aria-hidden="true">
                    <span className={d.captionRow}>
                      <span className={d.caption}>{caption}</span>
                      {won && <span key={`mult-${round}`} className={d.multPop}>{formatMultiplier(locale, resultMult)}</span>}
                    </span>
                    <span
                      key={`num-${round}`}
                      className={`${d.number} ${playing ? d.numRolling : won ? d.numWon : lost ? d.numLost : ""}`}
                    >
                      <span className={d.numGlow} />
                      <span className={`${d.digits} ${phase === "landed" ? d.land : ""}`}>
                        {playing ? scramble : result ? result.roll : "00"}
                      </span>
                      {won && (
                        <span className={d.burst}>
                          <span className={d.ring} />
                          {SPARKS.map((s: { a: string; r: string; d: string; c: string }, i: number) => (
                            <span key={i} className={d.spark} style={{ "--a": s.a, "--r": s.r, "--d": s.d, "--c": s.c } as CSSProperties} />
                          ))}
                        </span>
                      )}
                    </span>
                  </div>
                </div>

                <div className={d.resultRow} aria-hidden="true">
                  {result && !playing ? (
                    <span key={`res-${round}`} className={`${result.won ? stage.win : stage.lose} ${d.pop}`}>
                      {result.won ? (
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4}><path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" /></svg>
                      ) : null}
                      {result.won ? t("casino.dice.win", { amount: formatMoney(countedPayout) }) : resultText}
                    </span>
                  ) : (
                    <span className={`${d.info} ${playing ? d.infoDim : ""}`}>
                      <span className={d.infoGold}>{formatMultiplier(locale, multiplier, 4)}</span>
                      <span className={d.infoDot} />
                      <span>{formatPercent(locale, winChance)}</span>
                    </span>
                  )}
                </div>

                {/* Track + the target slider */}
                <div className={`${d.trackArea} ${betOver ? "" : d.under}`}>
                  <div className={d.track}>
                    <div className={d.groove} aria-hidden="true" />
                    <div className={d.rail} aria-hidden="true">
                      <div className={d.winZone} style={{ "--win": (betOver ? 100 - target : target) / 100 } as CSSProperties} />
                    </div>
                    {markerPos !== null && (
                      <div
                        className={`${d.pinLayer} ${playing ? d.pinLive : d.pinLanded} ${!playing && result ? (result.won ? d.pinWin : d.pinLose) : ""}`}
                        style={{ "--roll": markerPos } as CSSProperties}
                        aria-hidden="true"
                      >
                        <div className={d.pin}>
                          <span key={`pin-${round}`} className={d.pinTag}>{playing ? scramble : result?.roll}</span>
                          <span className={d.pinTip} />
                        </div>
                      </div>
                    )}
                    <label htmlFor="dice-target" className="sr-only">{t(betOver ? "casino.dice.rollOver" : "casino.dice.rollUnder")}</label>
                    <input
                      id="dice-target"
                      type="range"
                      min="2"
                      max="98"
                      value={target}
                      disabled={playing}
                      onChange={(e) => setTarget(Number(e.target.value))}
                      className={d.range}
                    />
                    <div className={d.thumbLayer} style={{ "--pos": target } as CSSProperties} aria-hidden="true">
                      <span className={d.thumb}>{target}</span>
                    </div>
                  </div>
                  <div className={d.ticks} aria-hidden="true">
                    {[0, 25, 50, 75, 100].map((v: number) => (
                      <span key={v} className={d.tick} style={{ left: `${v}%` }}>{v}</span>
                    ))}
                  </div>
                </div>
              </section>

              {/* ---------- Controls ---------- */}
              <div className={`${stage.panel} ${d.controls}`}>
                {error && <div role="alert" className={`${stage.error} ${d.pop}`}>{error}</div>}

                <div>
                  <div className={d.labelRow}>
                    <label htmlFor="dice-bet" className={d.lbl}>{t("casino.common.betAmount")}</label>
                    <span className={d.balance}>
                      <span className={d.balanceDot} aria-hidden="true" />
                      {balanceLabel(t, isDemo)} <strong className={isDemo ? "text-[#fde68a]!" : ""}>{formatMoney(shownBalance)}</strong>
                    </span>
                  </div>
                  <div className={d.betField}>
                    <input
                      id="dice-bet"
                      type="number"
                      inputMode="numeric"
                      min="100"
                      step="100"
                      value={betAmount}
                      onChange={(e) => setBetAmount(e.target.value)}
                      className={`${stage.field} ${d.betInput}`}
                      placeholder="0"
                    />
                    <span className={d.suffix} aria-hidden="true">FCFA</span>
                    <div className={d.adjust}>
                      <button type="button" className={d.adjustBtn} onClick={() => scaleBet(0.5)} disabled={playing} aria-label={t("casino.dice.halve")}>½</button>
                      <button type="button" className={d.adjustBtn} onClick={() => scaleBet(2)} disabled={playing} aria-label={t("casino.dice.double")}>×2</button>
                    </div>
                  </div>
                  <div className={d.chips}>
                    {QUICK_AMOUNTS.map((v: number) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setBetAmount(String(v))}
                        disabled={playing}
                        aria-label={formatMoney(v * 100)}
                        aria-pressed={betAmount === String(v)}
                        className={`${stage.chip} ${betAmount === String(v) ? stage.chipActive : ""}`}
                      >
                        {francs(v)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className={d.labelRow}>
                    <span className={d.lbl} id="dice-direction">{t("casino.dice.direction")}</span>
                    <span className={d.lbl} id="dice-target-label">{t("casino.dice.target")}</span>
                  </div>
                  <div className={d.dirRow}>
                    <div role="group" aria-labelledby="dice-direction" className={stage.segmented}>
                      <button
                        type="button"
                        aria-pressed={betOver}
                        disabled={playing}
                        onClick={() => setBetOver(true)}
                        className={`${stage.segment} ${betOver ? stage.segmentActive : ""}`}
                      >
                        <span className={d.segInner}>
                          <svg className={d.segIcon} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M4.5 15.75l7.5-7.5 7.5 7.5" /></svg>
                          {t("casino.dice.rollOver")}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={!betOver}
                        disabled={playing}
                        onClick={() => setBetOver(false)}
                        className={`${stage.segment} ${!betOver ? stage.segmentActive : ""}`}
                      >
                        <span className={d.segInner}>
                          <svg className={d.segIcon} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" /></svg>
                          {t("casino.dice.rollUnder")}
                        </span>
                      </button>
                    </div>
                    <div role="group" aria-labelledby="dice-target-label" className={d.stepper}>
                      <button type="button" className={d.stepBtn} onClick={() => nudgeTarget(-1)} disabled={playing || target <= 2} aria-label={t("casino.dice.targetDown")}>
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.6} aria-hidden="true"><path strokeLinecap="round" d="M5 12h14" /></svg>
                      </button>
                      <button type="button" className={d.stepBtn} onClick={() => nudgeTarget(1)} disabled={playing || target >= 98} aria-label={t("casino.dice.targetUp")}>
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.6} aria-hidden="true"><path strokeLinecap="round" d="M12 5v14M5 12h14" /></svg>
                      </button>
                    </div>
                  </div>
                </div>

                <div className={stage.stats}>
                  <div className={stage.stat}>
                    <div className={stage.statLabel}>{t("casino.common.winChance")}</div>
                    <div className={stage.statValue}>{formatPercent(locale, winChance)}</div>
                  </div>
                  <div className={stage.stat}>
                    <div className={stage.statLabel}>{t("casino.common.multiplier")}</div>
                    <div className={`${stage.statValue} ${d.statGold}`}>{formatMultiplier(locale, multiplier, 4)}</div>
                  </div>
                  <div className={stage.stat}>
                    <div className={stage.statLabel}>{t("casino.common.potentialWin")}</div>
                    <div className={`${stage.statValue} ${d.statAccent}`}>{formatMoney(potentialWin)}</div>
                  </div>
                </div>

                <div className={stage.playDock}>
                  <button type="button" onClick={placeBet} disabled={playing} className={stage.play}>
                    {playing ? (
                      <span className={d.spinner} aria-hidden="true" />
                    ) : (
                      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9} aria-hidden="true">
                        <rect x="3.75" y="3.75" width="16.5" height="16.5" rx="4" />
                        <circle cx="8.5" cy="8.5" r="1.1" fill="currentColor" stroke="none" />
                        <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
                        <circle cx="15.5" cy="15.5" r="1.1" fill="currentColor" stroke="none" />
                      </svg>
                    )}
                    {playing ? t("casino.dice.rollingButton") : t("casino.dice.rollButton")}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 @3xl:grid-cols-2 @3xl:items-start">
            <section className="card overflow-hidden p-0!">
              <div className="flex items-center justify-between gap-3 border-b border-metal-100 px-5 py-4">
                <h2 className="flex items-center gap-2 font-heading text-sm font-semibold text-metal-900">{t("casino.dice.recent")}{isDemo && <DemoTag />}</h2>
                <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-metal-50 px-2 text-xs font-semibold tabular-nums text-metal-600 ring-1 ring-inset ring-metal-100">{shownHistory.length}</span>
              </div>
              {shownHistory.length === 0 ? (
                <div className="flex flex-col items-center px-5 py-10 text-center">
                  <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-metal-50 text-metal-400 ring-1 ring-inset ring-metal-100" aria-hidden="true">
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><rect x="3.75" y="3.75" width="16.5" height="16.5" rx="4" /><circle cx="9" cy="9" r="1" fill="currentColor" stroke="none" /><circle cx="15" cy="15" r="1" fill="currentColor" stroke="none" /></svg>
                  </span>
                  <p className="max-w-xs text-sm text-metal-500">{t("casino.dice.empty")}</p>
                </div>
              ) : (
                <ul className="max-h-120 divide-y divide-metal-100 overflow-y-auto">
                  {shownHistory.map((r: DiceRound) => {
                    const rowWon = r.payout_cents > 0;
                    const res: NonNullable<DiceRound["result"]> = r.result || {};
                    const roll = res.roll ?? "—";
                    return (
                      <li key={r.id} className="flex items-center gap-3 px-5 py-3">
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold tabular-nums ring-1 ring-inset ${
                            rowWon ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20" : "bg-red-50 text-red-700 ring-red-600/15"
                          }`}
                        >
                          <span aria-hidden="true">{roll}</span>
                          <span className="sr-only">{t("casino.dice.rollLabel", { value: roll })}</span>
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold tabular-nums text-metal-900">{formatMoney(r.stake_cents)}</div>
                          <div className="truncate text-xs text-metal-500">
                            {typeof res.target === "number" ? t(res.bet_over ? "casino.dice.promptOver" : "casino.dice.promptUnder", { target: res.target }) : ""}
                            {typeof res.multiplier === "number" ? ` · ${formatMultiplier(locale, Number(res.multiplier), 4)}` : ""}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className={`text-sm font-semibold tabular-nums ${rowWon ? "text-emerald-700" : "text-red-700"}`}>
                            {rowWon ? `+${formatMoney(r.payout_cents)}` : `-${formatMoney(r.stake_cents)}`}
                          </div>
                          <div className="text-xs tabular-nums text-metal-500">{r.created_at ? timeFormat.format(new Date(r.created_at)) : ""}</div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
            {isDemo ? <DemoInfoCard game="dice" /> : <FairnessPanel userId={userId} game="dice" refreshKey={fairKey} />}
          </div>
        </>
      )}
    </div>
  );
}
