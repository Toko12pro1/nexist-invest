"use client";

import { useEffect, useId, useMemo, useState, useCallback, type CSSProperties } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageProvider";
import { casinoError } from "../errors";
import FairnessPanel from "../FairnessPanel";
import GameHeader from "../GameHeader";
import { formatMultiplier, formatPercent } from "../format";
import { demoConfig } from "../demo/engine";
import { demoPause, useCasinoMode, useDemoCasino } from "../demo/useDemoCasino";
import { ConsoleSkeleton, DemoInfoCard, DemoTag, ExcludedNotice, ModeBar, balanceLabel } from "../demo/DemoUI";
import stage from "../stage.module.css";
import c from "./coinflip.module.css";

const QUICK_AMOUNTS = [500, 1000, 5000, 25000];

/** Display only: time the coin takes to land once the server has answered. */
const LAND_MS = 1200;

type Side = "heads" | "tails";

type CoinRound = {
  id: string;
  stake_cents: number;
  payout_cents: number;
  created_at: string;
  result: { side?: string; choice?: string; multiplier?: number } | null;
};

/** Win burst: angle, extra distance, delay and colour of each spark. */
const SPARKS = Array.from({ length: 14 }, (_: unknown, i: number) => ({
  a: `${i * (360 / 14) + (i % 2 ? 6 : 0)}deg`,
  r: `${i % 3 === 0 ? 3 : i % 3 === 1 ? 2.25 : 1.75}rem`,
  d: `${(i % 4) * 0.03}s`,
  k: i % 3 === 2 ? "#6ee7b7" : i % 2 ? "#fff7d6" : "#fcd34d",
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

const RIM_RINGS = (tone: { dark: string; light: string }) => (
  <>
    <circle cx="100" cy="100" r="97.6" fill="none" stroke={tone.dark} strokeWidth="4" strokeDasharray="1.4 2.25" />
    <circle cx="100" cy="100" r="87.6" fill="none" stroke={tone.dark} strokeWidth="1.2" />
    <circle cx="100" cy="100" r="86.4" fill="none" stroke={tone.light} strokeWidth="0.9" />
    <circle cx="100.6" cy="100.6" r="79" fill="none" stroke={tone.dark} strokeWidth="3.6" strokeDasharray="0.01 8.263" strokeLinecap="round" />
    <circle cx="99.6" cy="99.6" r="79" fill="none" stroke={tone.light} strokeWidth="2.2" strokeDasharray="0.01 8.263" strokeLinecap="round" />
  </>
);

/** Heads: gold, embossed Nexis "N" monogram. */
function HeadsArt({ id }: { id: string }) {
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-hrim`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff3c4" />
          <stop offset="0.45" stopColor="#e3ab3e" />
          <stop offset="1" stopColor="#8a5c16" />
        </linearGradient>
        <linearGradient id={`${id}-hn`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fffaea" />
          <stop offset="0.5" stopColor="#f3c95f" />
          <stop offset="1" stopColor="#a8741f" />
        </linearGradient>
        <path id={`${id}-htop`} d="M 36 100 A 64 64 0 0 1 164 100" />
        <path id={`${id}-hbot`} d="M 29 100 A 71 71 0 0 0 171 100" />
      </defs>
      <circle cx="100" cy="100" r="92.6" fill="none" stroke={`url(#${id}-hrim)`} strokeWidth="10" />
      {RIM_RINGS({ dark: "rgb(96 60 12 / 0.5)", light: "rgb(255 248 220 / 0.6)" })}
      <text className="font-display" fontSize="13" fontWeight="700" letterSpacing="5" textAnchor="middle" fill="rgb(104 66 12 / 0.7)">
        <textPath href={`#${id}-htop`} startOffset="50%">NEXIS</textPath>
      </text>
      <text className="font-display" fontSize="10" fontWeight="700" letterSpacing="4" textAnchor="middle" fill="rgb(104 66 12 / 0.6)">
        <textPath href={`#${id}-hbot`} startOffset="50%">INVEST</textPath>
      </text>
      <g className="font-display" fontSize="88" fontWeight="700" textAnchor="middle">
        <text x="102.4" y="133.4" fill="rgb(78 46 6 / 0.72)">N</text>
        <text x="98.6" y="128.8" fill="rgb(255 251 236 / 0.95)">N</text>
        <text x="100" y="130.2" fill={`url(#${id}-hn)`} stroke="rgb(150 100 25 / 0.35)" strokeWidth="0.6">N</text>
      </g>
    </svg>
  );
}

/** Tails: silver, a radiant sun with an emerald heart (the platform's energy theme). */
function TailsArt({ id }: { id: string }) {
  const rays = Array.from({ length: 16 }, (_: unknown, i: number) => i);
  const ray = (i: number) => (i % 2 === 0 ? "100,35 105.4,66 94.6,66" : "100,46 103.6,66 96.4,66");
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-trim`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.45" stopColor="#c3ccd5" />
          <stop offset="1" stopColor="#56606c" />
        </linearGradient>
        <linearGradient id={`${id}-tray`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.6" stopColor="#dde3e9" />
          <stop offset="1" stopColor="#a3adb8" />
        </linearGradient>
        <radialGradient id={`${id}-gem`} cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" stopColor="#d1fae5" />
          <stop offset="0.32" stopColor="#34d399" />
          <stop offset="0.7" stopColor="#059669" />
          <stop offset="1" stopColor="#064e3b" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="100" r="92.6" fill="none" stroke={`url(#${id}-trim)`} strokeWidth="10" />
      {RIM_RINGS({ dark: "rgb(40 48 58 / 0.42)", light: "rgb(255 255 255 / 0.75)" })}
      <g>
        {rays.map((i: number) => (
          <polygon key={`s${i}`} points={ray(i)} transform={`translate(1.2 1.6) rotate(${i * 22.5} 100 100)`} fill="rgb(30 38 48 / 0.45)" />
        ))}
        {rays.map((i: number) => (
          <polygon key={`h${i}`} points={ray(i)} transform={`translate(-0.8 -0.8) rotate(${i * 22.5} 100 100)`} fill="rgb(255 255 255 / 0.85)" />
        ))}
        {rays.map((i: number) => (
          <polygon key={`m${i}`} points={ray(i)} transform={`rotate(${i * 22.5} 100 100)`} fill={`url(#${id}-tray)`} />
        ))}
      </g>
      <circle cx="101.2" cy="101.6" r="28" fill="rgb(30 38 48 / 0.4)" />
      <circle cx="100" cy="100" r="28" fill={`url(#${id}-tray)`} stroke="rgb(255 255 255 / 0.8)" strokeWidth="1" />
      <circle cx="100" cy="100" r="21.5" fill="rgb(20 28 36 / 0.35)" />
      <circle cx="100" cy="100" r="20.5" fill={`url(#${id}-gem)`} />
      <ellipse cx="93" cy="92" rx="8" ry="4.6" transform="rotate(-32 93 92)" fill="rgb(255 255 255 / 0.5)" />
    </svg>
  );
}

/** Small coin for picks, the results strip and the history list. Decorative. */
function MiniCoin({ side, className = "", style }: { side: Side; className?: string; style?: CSSProperties }) {
  return (
    <span className={`${c.mini} ${side === "heads" ? c.miniHeads : c.miniTails} ${className}`} style={style} aria-hidden="true">
      <svg viewBox="0 0 40 40">
        {side === "heads" ? (
          <g className="font-display" fontSize="21" fontWeight="700" textAnchor="middle">
            <text x="20.7" y="28.4" fill="rgb(255 250 232 / 0.75)">N</text>
            <text x="20" y="27.6" fill="#7a4d0c">N</text>
          </g>
        ) : (
          <g>
            {Array.from({ length: 8 }, (_: unknown, i: number) => (
              <polygon key={i} points="20,5.5 22,12.5 18,12.5" transform={`rotate(${i * 45} 20 20)`} fill="#56616d" />
            ))}
            <circle cx="20" cy="20" r="6.6" fill="#10b981" stroke="#065f46" strokeWidth="0.9" />
            <circle cx="18.2" cy="18.1" r="1.9" fill="rgb(255 255 255 / 0.55)" />
          </g>
        )}
      </svg>
    </span>
  );
}

export default function CoinFlipPage() {
  const { t, locale } = useLanguage();
  const artId = useId().replace(/:/g, "");
  const [balance, setBalance] = useState(0);
  const [userId, setUserId] = useState("");
  const [gameId, setGameId] = useState("");
  // The casino_games row when readable (players only see enabled games); demo falls back to the live defaults.
  const [gameRow, setGameRow] = useState<{ house_edge_bps: number; min_bet_cents: number; max_bet_cents: number } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [betAmount, setBetAmount] = useState("");
  const [choice, setChoice] = useState<Side>("heads");
  const [playing, setPlaying] = useState(false);
  const [result, setResult] = useState<{ side: string; won: boolean; payout: number } | null>(null);
  const [history, setHistory] = useState<CoinRound[]>([]);
  const [error, setError] = useState("");
  const [animating, setAnimating] = useState(false);
  // Display only: the side the server returned, so the coin can start landing on it
  // while the result text waits for the landing to finish.
  const [landing, setLanding] = useState<Side | null>(null);
  // Display only: counts settled rounds so the win effects replay each time.
  const [round, setRound] = useState(0);
  // Bumped after each bet so the fairness panel shows the next nonce.
  const [fairKey, setFairKey] = useState(0);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoaded(true); return; }
      setUserId(user.id);

      const [gameRes, walletRes, historyRes] = await Promise.all([
        supabase.from("casino_games").select("*").eq("slug", "coinflip").maybeSingle(),
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
        supabase.from("casino_rounds").select("*").eq("user_id", user.id).eq("result->>game_type", "coinflip").order("created_at", { ascending: false }).limit(20),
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
  const cfg = useMemo(() => demoConfig("coinflip", gameRow), [gameRow]);
  const minBet = cfg.min_bet_cents;
  const maxBet = cfg.max_bet_cents;
  const houseEdgeBps = cfg.house_edge_bps;
  const shownBalance = isDemo ? demo.balance : balance;
  const shownHistory: CoinRound[] = isDemo ? demo.history<CoinRound>("coinflip") : history;

  // A result from one mode is never shown in the other.
  useEffect(() => {
    setResult(null);
    setLanding(null);
    setError("");
  }, [mode]);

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
    setAnimating(true);
    setLanding(null);
    const supabase = createClient();
    // Outcomes come from the committed seed pair (FairnessPanel); the server
    // only validates this argument, which older clients still send.
    const clientSeed = "committed-pair";

    // Demo: same maths in the browser, play money only (never the wallet or the ledger).
    let outcome;
    if (isDemo) {
      outcome = demo.coinflip(cfg, cents, choice);
      if (!outcome.error) await demoPause(); // the coin is tossed for a moment, like a server round trip
    } else {
      outcome = await supabase.rpc("play_coinflip", {
        p_user_id: userId,
        p_game_id: gameId,
        p_stake_cents: cents,
        p_client_seed: clientSeed,
        p_choice: choice,
      });
    }
    const { data, error: rpcError } = outcome;

    if (rpcError || !data) { setError(casinoError(t, rpcError)); setPlaying(false); setAnimating(false); return; }
    if (!isDemo) setFairKey((k: number) => k + 1);

    // The coin lands on the server's side, then the result (and the new balance) shows.
    setLanding(data.side === "tails" ? "tails" : "heads");
    await new Promise<void>((resolve) => window.setTimeout(resolve, prefersReducedMotion() ? 0 : LAND_MS));
    setAnimating(false);
    setResult({ side: data.side, won: data.won, payout: data.payout });
    setRound((n: number) => n + 1);
    setPlaying(false);
    if (data.won) buzz();

    if (isDemo) { demo.refresh(); return; }

    const walletRes = await supabase.from("wallets").select("balance_cents").eq("user_id", userId).single();
    if (walletRes.data) setBalance(walletRes.data.balance_cents);

    const historyRes = await supabase.from("casino_rounds").select("*").eq("user_id", userId).eq("result->>game_type", "coinflip").order("created_at", { ascending: false }).limit(20);
    setHistory(historyRes.data || []);
  }, [gameId, userId, isDemo, demo, cfg, betAmount, choice, shownBalance, minBet, maxBet, t]);

  // Same formula as play_coinflip: 2 × (1 − house edge).
  const coinMultiplier = 2 * ((10000 - houseEdgeBps) / 10000);

  /** ½ and ×2: adjust the typed stake, kept inside the game's bet range. */
  function scaleBet(factor: number) {
    const current = Math.floor(parseFloat(betAmount)) || 0;
    const min = Math.ceil(minBet / 100);
    const max = Math.floor(maxBet / 100);
    const next = current <= 0 ? min : Math.min(max, Math.max(min, Math.floor(current * factor)));
    setBetAmount(String(next));
  }

  const timeFormat = useMemo(() => new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }), [locale]);

  // Visual state of the 3D coin: tossed while waiting, landing on the server's side, resting.
  const finalSide: Side | null = landing ?? (result ? (result.side === "tails" ? "tails" : "heads") : null);
  const phase: "idle" | "toss" | "land" = animating ? (landing ? "land" : "toss") : result ? "land" : "idle";
  const won = !animating && !!result?.won;
  const coinStyle = {
    "--rest": choice === "tails" ? "180deg" : "0deg",
    "--from": choice === "tails" ? "180deg" : "0deg",
    // Six half-turns for heads, seven for tails.
    "--to": finalSide === "tails" ? "1260deg" : "1080deg",
  } as CSSProperties;

  const potentialWin = Math.floor((parseFloat(betAmount) || 0) * 100 * coinMultiplier);
  const sideLabel = (side: string) => t(`casino.coinflip.side.${side === "tails" ? "tails" : "heads"}`);
  const resultText = result
    ? result.won
      ? t("casino.coinflip.resultWin", { side: sideLabel(result.side), amount: formatMoney(result.payout) })
      : t("casino.coinflip.resultLose", { side: sideLabel(result.side) })
    : "";
  const announcement = animating ? t("casino.coinflip.flipping") : resultText;
  const countedPayout = useCountUp(result?.payout ?? 0, won, round);

  const strip = shownHistory.slice(0, 10);

  return (
    <div className="@container">
      <GameHeader game="coinflip" title={t("casino.coinflip.title")} subtitle={t("casino.coinflip.subtitle")} playing={playing} demo={loaded && isDemo && !demo.excludedUntil} />

      {!loaded || !demo.ready ? (
        <ConsoleSkeleton game="coinflip" />
      ) : demo.excludedUntil ? (
        <ExcludedNotice />
      ) : (
        <>
          <div className={stage.console} data-game="coinflip">
            <ModeBar
              mode={mode}
              onMode={setMode}
              realOpen={!!gameId}
              locked={playing}
              onReset={demo.reset}
              className="px-2.5 pt-2.5 sm:px-3.5 sm:pt-3.5"
            />
            <div className={`${c.grid} @4xl:grid-cols-[minmax(0,1fr)_22rem]`}>
              {/* ---------- Stage ---------- */}
              <section className={`${stage.stage} ${c.stage}`} aria-label={t("casino.coinflip.title")}>
                <div className={c.ambient} aria-hidden="true" />
                {won && <div key={`flash-${round}`} className={c.flash} aria-hidden="true" />}
                {!animating && result && !result.won && <div key={`lflash-${round}`} className={c.loseFlash} aria-hidden="true" />}

                <p className="sr-only" aria-live="polite">{announcement}</p>

                <div className={c.topRow}>
                  <ol className={c.strip} aria-label={t("casino.coinflip.lastResults")}>
                    {strip.map((r: CoinRound, i: number) => {
                      const side: Side = r.result?.side === "tails" ? "tails" : "heads";
                      return (
                        <li
                          key={r.id}
                          className={`${c.stripItem} ${r.payout_cents > 0 ? c.stripWin : c.stripLose} ${i === 0 && round > 0 ? c.stripNew : ""}`}
                        >
                          <MiniCoin side={side} style={{ "--m": "1.5rem" } as CSSProperties} />
                          <span className="sr-only">{sideLabel(side)}</span>
                        </li>
                      );
                    })}
                    {Array.from({ length: Math.max(0, 10 - strip.length) }, (_: unknown, i: number) => (
                      <li key={`ghost-${i}`} className={c.ghost} aria-hidden="true" />
                    ))}
                  </ol>
                </div>

                <div className={c.arena} aria-hidden="true">
                  <div className={c.pedestal} />
                  <div className={`${c.halo} ${won ? c.haloOn : ""}`} />
                  <div className={`${c.landGlow} ${phase === "land" ? c.glowLand : ""}`} />
                  <div className={`${c.shadow} ${phase === "toss" ? c.shadowToss : phase === "land" ? c.shadowLand : ""}`} />
                  <div className={`${c.lift} ${phase === "toss" ? c.liftToss : phase === "land" ? c.liftLand : ""}`}>
                    <div
                      className={`${c.coin} ${phase === "toss" ? c.coinSpin : phase === "land" ? c.coinLand : c.coinIdle}`}
                      style={coinStyle}
                    >
                      <div className={`${c.face} ${c.heads}`}><HeadsArt id={artId} /></div>
                      <span className={`${c.edge} ${c.edgeGold}`} style={{ transform: "translateZ(calc(var(--half) * 0.6))" }} />
                      <span className={`${c.edge} ${c.edgeGold}`} style={{ transform: "translateZ(calc(var(--half) * 0.25))" }} />
                      <span className={`${c.edge} ${c.edgeMix}`} style={{ transform: "translateZ(0)" }} />
                      <span className={`${c.edge} ${c.edgeSilver}`} style={{ transform: "translateZ(calc(var(--half) * -0.25))" }} />
                      <span className={`${c.edge} ${c.edgeSilver}`} style={{ transform: "translateZ(calc(var(--half) * -0.6))" }} />
                      <div className={`${c.face} ${c.tails}`}><TailsArt id={artId} /></div>
                    </div>
                  </div>
                  {won && <span key={`mult-${round}`} className={c.multPop}>{formatMultiplier(locale, coinMultiplier)}</span>}
                  {won && (
                    <div key={`burst-${round}`} className={c.burst}>
                      <span className={c.ring} />
                      {SPARKS.map((s: { a: string; r: string; d: string; k: string }, i: number) => (
                        <span key={i} className={c.spark} style={{ "--a": s.a, "--r": s.r, "--d": s.d, "--k": s.k } as CSSProperties} />
                      ))}
                    </div>
                  )}
                </div>

                <div className={c.status} aria-hidden="true">
                  {animating ? (
                    <span className={c.flipping}>{t("casino.coinflip.flipping")}</span>
                  ) : result ? (
                    <span key={`res-${round}`} className={`${result.won ? stage.win : stage.lose} ${c.resultPill} ${c.pop}`}>
                      <MiniCoin side={result.side === "tails" ? "tails" : "heads"} style={{ "--m": "1.375rem" } as CSSProperties} />
                      {result.won
                        ? t("casino.coinflip.resultWin", { side: sideLabel(result.side), amount: formatMoney(countedPayout) })
                        : resultText}
                    </span>
                  ) : (
                    <span className={c.picked}>
                      <MiniCoin side={choice} style={{ "--m": "1.5rem" } as CSSProperties} />
                      {t("casino.coinflip.pickedPrefix")} <strong>{sideLabel(choice)}</strong>
                    </span>
                  )}
                </div>
              </section>

              {/* ---------- Controls ---------- */}
              <div className={`${stage.panel} ${c.controls}`}>
                {error && <div role="alert" className={`${stage.error} ${c.pop}`}>{error}</div>}

                <div>
                  <span className={`${c.lbl} mb-2`} id="coin-pick-label">{t("casino.coinflip.yourPick")}</span>
                  <div role="group" aria-labelledby="coin-pick-label" className={c.picks}>
                    {(["heads", "tails"] as const).map((side: Side) => {
                      const active = choice === side;
                      return (
                        <button
                          key={side}
                          type="button"
                          aria-pressed={active}
                          disabled={playing}
                          onClick={() => setChoice(side)}
                          className={`${c.pick} ${active ? c.pickActive : ""}`}
                        >
                          <MiniCoin side={side} className={c.pickCoin} />
                          <span className={c.pickText}>
                            <span className={c.pickName}>{sideLabel(side)}</span>
                            <span className={c.pickMeta}>{formatMultiplier(locale, coinMultiplier)}</span>
                          </span>
                          {active && (
                            <span className={c.pickCheck} aria-hidden="true">
                              <svg className="h-2.5 w-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={4}><path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" /></svg>
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className={c.labelRow}>
                    <label htmlFor="coin-bet" className={c.lbl}>{t("casino.common.betAmount")}</label>
                    <span className={c.balance}>
                      <span className={c.balanceDot} aria-hidden="true" />
                      {balanceLabel(t, isDemo)} <strong className={isDemo ? "text-[#fde68a]!" : ""}>{formatMoney(shownBalance)}</strong>
                    </span>
                  </div>
                  <div className={c.betField}>
                    <input
                      id="coin-bet"
                      type="number"
                      inputMode="numeric"
                      min="100"
                      step="100"
                      value={betAmount}
                      onChange={(e) => setBetAmount(e.target.value)}
                      className={`${stage.field} ${c.betInput}`}
                      placeholder="0"
                    />
                    <span className={c.suffix} aria-hidden="true">FCFA</span>
                    <div className={c.adjust}>
                      <button type="button" className={c.adjustBtn} onClick={() => scaleBet(0.5)} disabled={playing} aria-label={t("casino.coinflip.halve")}>½</button>
                      <button type="button" className={c.adjustBtn} onClick={() => scaleBet(2)} disabled={playing} aria-label={t("casino.coinflip.double")}>×2</button>
                    </div>
                  </div>
                  <div className={c.chips}>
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

                <div className={stage.stats}>
                  <div className={stage.stat}>
                    <div className={stage.statLabel}>{t("casino.common.winChance")}</div>
                    <div className={stage.statValue}>{formatPercent(locale, 50)}</div>
                  </div>
                  <div className={stage.stat}>
                    <div className={stage.statLabel}>{t("casino.common.multiplier")}</div>
                    <div className={`${stage.statValue} ${c.statGold}`}>{formatMultiplier(locale, coinMultiplier, 4)}</div>
                  </div>
                  <div className={stage.stat}>
                    <div className={stage.statLabel}>{t("casino.common.potentialWin")}</div>
                    <div className={`${stage.statValue} ${c.statAccent}`}>{formatMoney(potentialWin)}</div>
                  </div>
                </div>

                <div className={stage.playDock}>
                  <button type="button" onClick={placeBet} disabled={playing} className={stage.play}>
                    {playing ? (
                      <span className={c.spinner} aria-hidden="true" />
                    ) : (
                      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9} aria-hidden="true">
                        <ellipse cx="12" cy="12" rx="8.25" ry="8.25" />
                        <ellipse cx="12" cy="12" rx="4.5" ry="4.5" />
                      </svg>
                    )}
                    {playing ? t("casino.coinflip.flipping") : t("casino.coinflip.flipButton")}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 @3xl:grid-cols-2 @3xl:items-start">
            <section className="card overflow-hidden p-0!">
              <div className="flex items-center justify-between gap-3 border-b border-metal-100 px-5 py-4">
                <h2 className="flex items-center gap-2 font-heading text-sm font-semibold text-metal-900">{t("casino.coinflip.recent")}{isDemo && <DemoTag />}</h2>
                <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-metal-50 px-2 text-xs font-semibold tabular-nums text-metal-600 ring-1 ring-inset ring-metal-100">{shownHistory.length}</span>
              </div>
              {shownHistory.length === 0 ? (
                <div className="flex flex-col items-center px-5 py-10 text-center">
                  <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-metal-50 text-metal-400 ring-1 ring-inset ring-metal-100" aria-hidden="true">
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}><circle cx="12" cy="12" r="8.25" /><circle cx="12" cy="12" r="4.5" /></svg>
                  </span>
                  <p className="max-w-xs text-sm text-metal-500">{t("casino.coinflip.empty")}</p>
                </div>
              ) : (
                <ul className="max-h-120 divide-y divide-metal-100 overflow-y-auto">
                  {shownHistory.map((r: CoinRound) => {
                    const side: Side = r.result?.side === "tails" ? "tails" : "heads";
                    const rowWon = r.payout_cents > 0;
                    return (
                      <li key={r.id} className="flex items-center gap-3 px-5 py-3">
                        <MiniCoin side={side} style={{ "--m": "2.25rem" } as CSSProperties} />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold tabular-nums text-metal-900">{formatMoney(r.stake_cents)}</div>
                          <div className="truncate text-xs text-metal-500">{sideLabel(side)}</div>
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
            {isDemo ? <DemoInfoCard game="coinflip" /> : <FairnessPanel userId={userId} game="coinflip" refreshKey={fairKey} />}
          </div>
        </>
      )}
    </div>
  );
}
