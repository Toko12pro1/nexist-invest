"use client";

import { useEffect, useMemo, useState, useCallback, useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { useT } from "@/i18n/LanguageProvider";
import { casinoError } from "../errors";
import FairnessPanel from "../FairnessPanel";
import GameHeader from "../GameHeader";
import { demoConfig } from "../demo/engine";
import { demoPause, useCasinoMode, useDemoCasino } from "../demo/useDemoCasino";
import { ConsoleSkeleton, DemoInfoCard, DemoTag, ExcludedNotice, ModeBar, balanceLabel } from "../demo/DemoUI";
import stage from "../stage.module.css";
import r from "./roulette.module.css";

const RED_NUMBERS = [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36];

function numberColor(n: number): "red" | "black" | "green" {
  if (n === 0) return "green";
  return RED_NUMBERS.includes(n) ? "red" : "black";
}

type BetType = "red" | "black" | "green" | "odd" | "even" | "1-18" | "19-36" | "number";

const BET_OPTIONS: { type: BetType; labelKey: string; payout: string }[] = [
  { type: "red", labelKey: "casino.roulette.bet.red", payout: "2×" },
  { type: "black", labelKey: "casino.roulette.bet.black", payout: "2×" },
  { type: "green", labelKey: "casino.roulette.bet.green", payout: "36×" },
  { type: "odd", labelKey: "casino.roulette.bet.odd", payout: "2×" },
  { type: "even", labelKey: "casino.roulette.bet.even", payout: "2×" },
  { type: "1-18", labelKey: "casino.roulette.bet.low", payout: "2×" },
  { type: "19-36", labelKey: "casino.roulette.bet.high", payout: "2×" },
];
const NUMBER_PAYOUT = "36×";

const QUICK_AMOUNTS = [500, 1000, 5000, 25000];

/* Pocket order of a single-zero wheel. Used only to draw the wheel and to settle
   it on the pocket the server has already chosen. */
const WHEEL_ORDER = [0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26];
const SECTOR = 360 / WHEEL_ORDER.length;

/* Wheel drawing (viewBox 240): wooden rim and ball track outside r 96, the
   turning rotor inside (number ring 78–96, pockets 64–78, cone, turret). */
const C = 120;
const R_NUM_OUT = 96;
const R_NUM_IN = 78;
const R_POCKET_IN = 64;

const NUMBER_FILL: Record<"red" | "black" | "green", string> = { red: "#b8142c", black: "#17191e", green: "#08874a" };
const POCKET_FILL: Record<"red" | "black" | "green", string> = { red: "#740a1b", black: "#08090b", green: "#04502b" };

function polar(rad: number, deg: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180;
  return [C + rad * Math.cos(a), C + rad * Math.sin(a)];
}

function ringSector(rOut: number, rIn: number, a0: number, a1: number): string {
  const [x0, y0] = polar(rOut, a0);
  const [x1, y1] = polar(rOut, a1);
  const [x2, y2] = polar(rIn, a1);
  const [x3, y3] = polar(rIn, a0);
  const f = (v: number) => v.toFixed(2);
  return `M${f(x0)} ${f(y0)} A${rOut} ${rOut} 0 0 1 ${f(x1)} ${f(y1)} L${f(x2)} ${f(y2)} A${rIn} ${rIn} 0 0 0 ${f(x3)} ${f(y3)} Z`;
}

const WHEEL_SECTORS = WHEEL_ORDER.map((n: number, i: number) => {
  const a0 = i * SECTOR - SECTOR / 2;
  const a1 = a0 + SECTOR;
  const [tx, ty] = polar(87, i * SECTOR);
  const [fx0, fy0] = polar(R_POCKET_IN, a0);
  const [fx1, fy1] = polar(R_NUM_OUT, a0);
  return {
    n,
    mid: i * SECTOR,
    color: numberColor(n),
    number: ringSector(R_NUM_OUT, R_NUM_IN, a0, a1),
    pocket: ringSector(R_NUM_IN, R_POCKET_IN, a0, a1),
    tx,
    ty,
    fret: `M${fx0.toFixed(2)} ${fy0.toFixed(2)} L${fx1.toFixed(2)} ${fy1.toFixed(2)}`,
  };
});
const WIN_WEDGE = ringSector(R_NUM_OUT + 0.5, R_POCKET_IN - 0.5, -SECTOR / 2, SECTOR / 2);
const TURRET_ARMS = [0, 90, 180, 270];

/* Motion (cosmetic). The rotor and ball spin while the server answers, then ease
   onto the pocket the server returned: the rotor stops at -(pocket index × sector),
   the ball at the top, so the ball always rests in the result pocket. */
const SPIN_W = 0.3; // rotor speed, degrees per ms (clockwise)
const SPIN_B = -0.6; // ball speed, degrees per ms (anticlockwise)
const RAMP_MS = 500;
const LAND_MS = 4200;
const SETTLE = 0.75; // share of the landing after which the ball rides in its pocket
const DROP_PCT = 287; // ball track → pocket, in % of the ball's own size

function mod(a: number, n: number): number {
  return ((a % n) + n) % n;
}

/** Cubic Hermite: from p0 (speed v0) to p1 (speed v1) over T ms, at s = t / T. */
function hermite(p0: number, v0: number, p1: number, v1: number, T: number, s: number): number {
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * T * v0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * T * v1;
}

/** Ball falling into the pocket with two small bounces (0 → 1). */
function dropCurve(u: number): number {
  if (u < 0.55) return (u / 0.55) ** 2;
  if (u < 0.8) return 1 - 0.18 * Math.sin((Math.PI * (u - 0.55)) / 0.25);
  return 1 - 0.05 * Math.sin((Math.PI * (u - 0.8)) / 0.2);
}

/** "1K", "2.5K", "500" for the chip on the table. */
function chipText(francs: number): string {
  if (!francs || francs <= 0) return "";
  if (francs >= 1000) {
    const k = francs / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1).replace(/\.0$/, "")}K`;
  }
  return String(francs);
}

function shortFrancs(francs: number): string {
  return formatMoney(francs * 100).replace(/\s*FCFA$/, "");
}

const DOT_CLASS: Record<"red" | "black" | "green", string> = { red: r.dotRed, black: r.dotBlack, green: r.dotGreen };
const BADGE_CLASS: Record<"red" | "black" | "green", string> = { red: r.badgeRed, black: r.badgeBlack, green: r.badgeGreen };
const NUM_CLASS: Record<"red" | "black" | "green", string> = { red: r.numRed, black: r.numBlack, green: r.numGreen };

/** The European wheel. Static rim + track, a rotor the script turns, then the lighting. */
function RouletteWheel({
  rotorRef,
  orbitRef,
  ballRef,
  showWin,
}: {
  rotorRef: RefObject<HTMLDivElement | null>;
  orbitRef: RefObject<HTMLDivElement | null>;
  ballRef: RefObject<HTMLDivElement | null>;
  showWin: boolean;
}) {
  return (
    <div className={r.wheelBox} aria-hidden="true">
      {/* Rim and ball track (static) */}
      <svg viewBox="0 0 240 240" className={r.layer}>
        <defs>
          <radialGradient id="rl-wood" cx="50%" cy="50%" r="50%">
            <stop offset="80%" stopColor="#4a1a0e" />
            <stop offset="92%" stopColor="#6e2a14" />
            <stop offset="100%" stopColor="#2a0d06" />
          </radialGradient>
          <radialGradient id="rl-track" cx="50%" cy="50%" r="50%">
            <stop offset="78%" stopColor="#0c0d10" />
            <stop offset="86%" stopColor="#2a2d33" />
            <stop offset="90%" stopColor="#15171b" />
          </radialGradient>
          <linearGradient id="rl-gold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fbe7a6" />
            <stop offset="45%" stopColor="#e2ae45" />
            <stop offset="100%" stopColor="#8a5f17" />
          </linearGradient>
          <radialGradient id="rl-cone" cx="50%" cy="50%" r="50%">
            <stop offset="40%" stopColor="#2a0f07" />
            <stop offset="75%" stopColor="#5b2410" />
            <stop offset="100%" stopColor="#7a3416" />
          </radialGradient>
          <radialGradient id="rl-turret" cx="40%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#fff4c9" />
            <stop offset="40%" stopColor="#e9b949" />
            <stop offset="100%" stopColor="#7d5410" />
          </radialGradient>
          <radialGradient id="rl-light" cx="36%" cy="26%" r="75%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity={0.16} />
            <stop offset="45%" stopColor="#ffffff" stopOpacity={0.03} />
            <stop offset="100%" stopColor="#000000" stopOpacity={0.28} />
          </radialGradient>
        </defs>
        <circle cx={C} cy={C} r={119} fill="url(#rl-wood)" />
        <circle cx={C} cy={C} r={119} fill="none" stroke="url(#rl-gold)" strokeWidth={1.6} />
        <circle cx={C} cy={C} r={108} fill="url(#rl-track)" />
        <circle cx={C} cy={C} r={108} fill="none" stroke="url(#rl-gold)" strokeWidth={1.4} />
        {/* Diamond deflectors on the track */}
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a: number) => {
          const [x, y] = polar(101.5, a + 22.5);
          return <rect key={a} x={x - 1.8} y={y - 3.4} width={3.6} height={6.8} rx={0.8} fill="url(#rl-gold)" transform={`rotate(${a + 22.5} ${x} ${y})`} opacity={0.9} />;
        })}
        <circle cx={C} cy={C} r={R_NUM_OUT + 1.5} fill="#0a0b0d" />
      </svg>

      {/* Rotor (turned by the script) */}
      <div ref={rotorRef} className={r.rotor}>
        <svg viewBox="0 0 240 240" className={r.layer}>
          {WHEEL_SECTORS.map((s) => (
            <g key={s.n}>
              <path d={s.number} fill={NUMBER_FILL[s.color]} />
              <path d={s.pocket} fill={POCKET_FILL[s.color]} />
              <text
                x={s.tx}
                y={s.ty}
                fill="#ffffff"
                fontSize={9.4}
                fontWeight={700}
                textAnchor="middle"
                dominantBaseline="central"
                transform={`rotate(${s.mid} ${s.tx} ${s.ty})`}
              >
                {s.n}
              </text>
            </g>
          ))}
          {WHEEL_SECTORS.map((s) => (
            <path key={`f${s.n}`} d={s.fret} stroke="url(#rl-gold)" strokeWidth={0.9} />
          ))}
          <circle cx={C} cy={C} r={R_NUM_OUT} fill="none" stroke="url(#rl-gold)" strokeWidth={1.4} />
          <circle cx={C} cy={C} r={R_NUM_IN} fill="none" stroke="url(#rl-gold)" strokeWidth={1} />
          <circle cx={C} cy={C} r={R_POCKET_IN} fill="url(#rl-cone)" stroke="url(#rl-gold)" strokeWidth={1.4} />
          {/* Cone inlays */}
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a: number) => {
            const [x0, y0] = polar(32, a);
            const [x1, y1] = polar(58, a);
            return <path key={a} d={`M${x0.toFixed(2)} ${y0.toFixed(2)} L${x1.toFixed(2)} ${y1.toFixed(2)}`} stroke="#e9b949" strokeOpacity={0.35} strokeWidth={0.8} />;
          })}
          <circle cx={C} cy={C} r={30} fill="none" stroke="url(#rl-gold)" strokeWidth={0.9} strokeOpacity={0.8} />
          {/* Turret */}
          {TURRET_ARMS.map((a: number) => {
            const [kx, ky] = polar(27, a);
            return (
              <g key={a}>
                <rect x={C - 2.2} y={C - 27} width={4.4} height={27} rx={2.2} fill="url(#rl-turret)" transform={`rotate(${a} ${C} ${C})`} />
                <circle cx={kx} cy={ky} r={4} fill="url(#rl-turret)" />
              </g>
            );
          })}
          <circle cx={C} cy={C} r={11} fill="url(#rl-turret)" stroke="#7d5410" strokeWidth={0.8} />
          <circle cx={C} cy={C} r={4.5} fill="#fff4c9" fillOpacity={0.7} />
        </svg>
      </div>

      {/* Lighting and the winning pocket highlight (static: the result pocket stops at the top) */}
      <svg viewBox="0 0 240 240" className={`${r.layer} pointer-events-none`}>
        {showWin && <path d={WIN_WEDGE} className={r.winGlow} fill="#fff6d5" fillOpacity={0.22} stroke="#f5c55a" strokeWidth={1.6} />}
        <circle cx={C} cy={C} r={119} fill="url(#rl-light)" />
      </svg>

      <div ref={orbitRef} className={r.orbit}>
        <div ref={ballRef} className={r.ball} />
      </div>

      <svg viewBox="0 0 20 22" className={r.pointer}>
        <path d="M2 2h16l-8 18z" fill="url(#rl-gold)" stroke="#7d5410" strokeWidth={1} strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export default function RoulettePage() {
  const t = useT();
  const [balance, setBalance] = useState(0);
  const [userId, setUserId] = useState("");
  const [gameId, setGameId] = useState("");
  // The casino_games row when readable (players only see enabled games); demo falls back to the live defaults.
  const [gameRow, setGameRow] = useState<{ house_edge_bps: number; min_bet_cents: number; max_bet_cents: number } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [betAmount, setBetAmount] = useState("");
  const [betType, setBetType] = useState<BetType>("red");
  const [betNumber, setBetNumber] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<{ number: number; won: boolean; payout: number } | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [error, setError] = useState("");
  // Bumped after each bet so the fairness panel shows the next nonce.
  const [fairKey, setFairKey] = useState(0);
  // Phone layout only: the 36 numbers fold away until "Number" is chosen.
  const [numbersOpen, setNumbersOpen] = useState(false);

  // Wheel motion lives in refs and is painted straight to the DOM (transforms only).
  const rotorRef = useRef<HTMLDivElement | null>(null);
  const orbitRef = useRef<HTMLDivElement | null>(null);
  const ballRef = useRef<HTMLDivElement | null>(null);
  const motion = useRef({ w: 0, b: 0, drop: 1, vW: 0, vB: 0, raf: 0 });
  const reduceMotion = useRef(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => { reduceMotion.current = media.matches; };
    update();
    media.addEventListener("change", update);
    const mo = motion.current;
    return () => {
      media.removeEventListener("change", update);
      cancelAnimationFrame(mo.raf);
    };
  }, []);

  const paint = useCallback(() => {
    const mo = motion.current;
    if (rotorRef.current) rotorRef.current.style.transform = `rotate(${mo.w.toFixed(2)}deg)`;
    if (orbitRef.current) orbitRef.current.style.transform = `rotate(${mo.b.toFixed(2)}deg)`;
    if (ballRef.current) ballRef.current.style.transform = `translateY(${(mo.drop * DROP_PCT).toFixed(1)}%)`;
  }, []);

  /** Rotor and ball wind up while the server answers. */
  const startSpin = useCallback(() => {
    const mo = motion.current;
    cancelAnimationFrame(mo.raf);
    if (reduceMotion.current) return;
    const t0 = performance.now();
    let last = t0;
    const step = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      const k = Math.min(1, (now - t0) / RAMP_MS);
      const ease = k * k * (3 - 2 * k);
      mo.vW = SPIN_W * ease;
      mo.vB = SPIN_B * ease;
      mo.w += mo.vW * dt;
      mo.b += mo.vB * dt;
      mo.drop = Math.max(0, mo.drop - dt / 300);
      paint();
      mo.raf = requestAnimationFrame(step);
    };
    mo.raf = requestAnimationFrame(step);
  }, [paint]);

  /** Ease onto the server's pocket, then call done(). */
  const land = useCallback((n: number, done: () => void) => {
    const mo = motion.current;
    cancelAnimationFrame(mo.raf);
    const idx = WHEEL_ORDER.indexOf(n);
    const landAngle = idx >= 0 ? -(idx * SECTOR) : 0;
    if (reduceMotion.current) {
      mo.w = mod(landAngle, 360);
      mo.b = 0;
      mo.drop = 1;
      mo.vW = 0;
      mo.vB = 0;
      paint();
      window.setTimeout(done, 50);
      return;
    }
    const T = LAND_MS;
    const Ts = T * SETTLE;
    const w0 = mo.w;
    const vW0 = mo.vW;
    let D = mod(landAngle - w0, 360);
    while (D < Math.max(360, (T * vW0) / 3)) D += 360;
    const w1 = w0 + D;
    // Ball angle relative to the result pocket: it slows to 0 (mod 360) and then rides along.
    const rel0 = mo.b - (w0 + idx * SECTOR);
    const vRel0 = mo.vB - vW0;
    let back = mod(rel0, 360);
    while (back < Math.max(360, (Ts * Math.abs(vRel0)) / 3)) back += 360;
    const rel1 = rel0 - back;
    const drop0 = mo.drop;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(T, now - t0);
      mo.w = hermite(w0, vW0, w1, 0, T, t / T);
      const rel = t < Ts ? hermite(rel0, vRel0, rel1, 0, Ts, t / Ts) : rel1;
      mo.b = mo.w + idx * SECTOR + rel;
      const u = (t - (Ts - 900)) / 900;
      mo.drop = u <= 0 ? drop0 : u >= 1 ? 1 : drop0 + (1 - drop0) * dropCurve(u);
      if (t >= T) {
        mo.w = mod(w1, 360);
        mo.b = mod(mo.b, 360);
        mo.drop = 1;
        mo.vW = 0;
        mo.vB = 0;
        paint();
        done();
        return;
      }
      paint();
      mo.raf = requestAnimationFrame(step);
    };
    mo.raf = requestAnimationFrame(step);
  }, [paint]);

  /** The server refused the bet: let the rotor coast to a stop. */
  const coast = useCallback(() => {
    const mo = motion.current;
    cancelAnimationFrame(mo.raf);
    if (reduceMotion.current) return;
    const T = 900;
    const w0 = mo.w;
    const b0 = mo.b;
    const vW0 = mo.vW;
    const vB0 = mo.vB;
    const t0 = performance.now();
    const step = (now: number) => {
      const s = Math.min(1, (now - t0) / T);
      mo.w = hermite(w0, vW0, w0 + (vW0 * T) / 3, 0, T, s);
      mo.b = hermite(b0, vB0, b0 + (vB0 * T) / 3, 0, T, s);
      paint();
      if (s < 1) mo.raf = requestAnimationFrame(step);
      else { mo.vW = 0; mo.vB = 0; }
    };
    mo.raf = requestAnimationFrame(step);
  }, [paint]);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoaded(true); return; }
      setUserId(user.id);

      const [gameRes, walletRes, historyRes] = await Promise.all([
        supabase.from("casino_games").select("*").eq("slug", "roulette").maybeSingle(),
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
        supabase.from("casino_rounds").select("*").eq("user_id", user.id).eq("result->>game_type", "roulette").order("created_at", { ascending: false }).limit(20),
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
  const cfg = useMemo(() => demoConfig("roulette", gameRow), [gameRow]);
  const minBet = cfg.min_bet_cents;
  const maxBet = cfg.max_bet_cents;
  const shownBalance = isDemo ? demo.balance : balance;
  const shownHistory: any[] = isDemo ? demo.history("roulette") : history;

  // A result from one mode is never shown in the other.
  useEffect(() => {
    setResult(null);
    setError("");
  }, [mode]);

  const placeBet = useCallback(async () => {
    if (!userId || spinning || (!isDemo && !gameId)) return;
    setError("");
    setResult(null);
    const cents = Math.floor(parseFloat(betAmount)) * 100; // whole francs
    if (isNaN(cents) || cents <= 0) { setError(t("casino.common.invalidAmount")); return; }
    if (cents < minBet) { setError(t("casino.common.minBet", { amount: formatMoney(minBet) })); return; }
    if (cents > maxBet) { setError(t("casino.common.maxBet", { amount: formatMoney(maxBet) })); return; }
    if (cents > shownBalance) { setError(t("casino.common.insufficientBalance")); return; }

    setSpinning(true);
    startSpin();
    const supabase = createClient();
    // Outcomes come from the committed seed pair (FairnessPanel); the server
    // only validates this argument, which older clients still send.
    const clientSeed = "committed-pair";
    const betValue = betType === "number" ? betNumber : 0;

    // Demo: same maths in the browser, play money only (never the wallet or the ledger).
    let outcome;
    if (isDemo) {
      outcome = demo.roulette(cfg, cents, betType, betValue);
      if (!outcome.error) await demoPause(); // the wheel winds up as it would while the server answers
    } else {
      outcome = await supabase.rpc("play_roulette", {
        p_user_id: userId,
        p_game_id: gameId,
        p_stake_cents: cents,
        p_client_seed: clientSeed,
        p_bet_type: betType,
        p_bet_value: betValue,
      });
    }
    const { data, error: rpcError } = outcome;

    if (rpcError || !data) { coast(); setError(casinoError(t, rpcError)); setSpinning(false); return; }
    setFairKey((k: number) => k + 1);

    // The wheel settles on the server's number; the result, balance and history
    // are shown once it has stopped, so the animation never gives it away early.
    land(Number(data.number), async () => {
      setResult({ number: data.number, won: data.won, payout: data.payout });
      setSpinning(false);
      if (data.won && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(30);

      if (isDemo) { demo.refresh(); return; }

      const walletRes = await supabase.from("wallets").select("balance_cents").eq("user_id", userId).single();
      if (walletRes.data) setBalance(walletRes.data.balance_cents);

      const historyRes = await supabase.from("casino_rounds").select("*").eq("user_id", userId).eq("result->>game_type", "roulette").order("created_at", { ascending: false }).limit(20);
      setHistory(historyRes.data || []);
    });
  }, [gameId, userId, spinning, isDemo, demo, cfg, betAmount, betType, betNumber, shownBalance, minBet, maxBet, t, startSpin, land, coast]);

  const resultColor = result ? numberColor(result.number) : null;
  const stakeFrancs = Math.max(0, Math.floor(parseFloat(betAmount) || 0));
  const chip = chipText(stakeFrancs);
  // The winning number gets a gold ring on the table once the wheel has stopped.
  const winNumber = result && !spinning ? Number(result.number) : null;
  const scaleBet = (factor: number) => setBetAmount((v: string) => {
    const next = Math.floor((Math.floor(parseFloat(v) || 0)) * factor);
    return next > 0 ? String(next) : v;
  });

  const choose = (type: BetType, n?: number) => {
    if (spinning) return;
    setBetType(type);
    if (type === "number" && n !== undefined) setBetNumber(n);
  };

  const betName = betType === "number"
    ? `${t("casino.roulette.bet.number")} ${betNumber}`
    : t(BET_OPTIONS.find((o) => o.type === betType)?.labelKey ?? "casino.roulette.bet.red");
  const betPayout = betType === "number" ? NUMBER_PAYOUT : BET_OPTIONS.find((o) => o.type === betType)?.payout ?? "2×";

  const outside = (type: BetType, extra: string, content: ReactNode) => {
    const opt = BET_OPTIONS.find((o) => o.type === type);
    const on = betType === type;
    return (
      <button
        type="button"
        aria-pressed={on}
        aria-disabled={spinning || undefined}
        aria-label={t("casino.roulette.betAria", { bet: t(opt?.labelKey ?? ""), payout: opt?.payout ?? "" })}
        onClick={() => choose(type)}
        className={`${r.cell} ${extra} ${on ? r.cellOn : ""}`}
      >
        {content}
        {on && <span key={`${type}-${chip}`} className={`${r.chip} ${r.chipCorner}`}>{chip}</span>}
      </button>
    );
  };

  const recentNumbers: number[] = shownHistory.slice(0, 14).map((h: any) => Number(h.result?.number ?? 0));

  return (
    <div>
      <GameHeader game="roulette" title={t("casino.roulette.title")} subtitle={t("casino.roulette.subtitle")} playing={spinning} demo={loaded && isDemo && !demo.excludedUntil} />

      {!loaded || !demo.ready ? (
        <ConsoleSkeleton game="roulette" />
      ) : demo.excludedUntil ? (
        <ExcludedNotice />
      ) : (
        <div className="space-y-6">
          <section className={`${stage.console} p-3 sm:p-5`} data-game="roulette" aria-label={t("casino.roulette.title")}>
            <ModeBar
              mode={mode}
              onMode={setMode}
              realOpen={!!gameId}
              locked={spinning}
              onReset={demo.reset}
              className="mb-3 sm:mb-4"
            />
            <div className={r.layout}>
              {/* Stage: wheel + result */}
              <div className={`${stage.stage} ${r.areaStage}`}>
                {result && !result.won && !spinning && <span key={`loss-${fairKey}`} className={r.lossFlash} aria-hidden="true" />}
                <div className={r.stageInner}>
                  <RouletteWheel rotorRef={rotorRef} orbitRef={orbitRef} ballRef={ballRef} showWin={!!result && !spinning} />

                  <div className={r.info}>
                    <div className={r.resultRow}>
                      {result && resultColor && !spinning ? (
                        <div className="flex flex-col items-center md:items-start">
                          <span key={`${result.number}-${fairKey}`} className={`${r.badge} ${BADGE_CLASS[resultColor]} ${r.badgePop}`}>{result.number}</span>
                          <span className={r.badgeColor}>{t(`casino.roulette.color.${resultColor}`)}</span>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center md:items-start">
                          <span className={`${r.badge} ${r.badgeIdle}`}>{spinning ? "…" : "?"}</span>
                          <span className={r.badgeColor}>{t("casino.roulette.lastResult")}</span>
                        </div>
                      )}
                      <div className={r.message} aria-live="polite">
                        {spinning ? (
                          <span className={r.messageText}>{t("casino.roulette.spinningMessage")}</span>
                        ) : result ? (
                          <span className={`${result.won ? stage.win : stage.lose} ${r.badgePop}`}>
                            {result.won
                              ? t("casino.roulette.resultWin", { number: result.number, amount: formatMoney(result.payout) })
                              : t("casino.roulette.resultLose", { number: result.number })}
                          </span>
                        ) : (
                          <span className={r.messageText}>{t("casino.roulette.idlePrompt")}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex w-full min-w-0 flex-col items-center gap-1.5 md:items-start">
                      <span className={r.recentLabel}>{t("casino.roulette.recentNumbers")}</span>
                      {recentNumbers.length === 0 ? (
                        <span className={r.messageText}>—</span>
                      ) : (
                        <ol className={r.recent} aria-label={t("casino.roulette.recentNumbers")}>
                          {recentNumbers.map((n: number, i: number) => (
                            <li key={`${i}-${n}`} className={`${r.dot} ${DOT_CLASS[numberColor(n)]} ${i === 0 ? r.dotLatest : ""}`}>{n}</li>
                          ))}
                        </ol>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Felt table */}
              <div className={`${r.felt} ${r.areaBoard}`}>
                <div className={r.feltHead}>
                  <span>{t("casino.roulette.board")}</span>
                  <span className="tabular-nums">{t("casino.roulette.pays", { payout: betPayout })}</span>
                </div>
                <div className={r.board} role="group" aria-label={t("casino.roulette.board")}>
                  {outside("green", `${r.zero} ${r.numGreen} ${winNumber === 0 ? r.cellWin : ""}`, (
                    <>
                      <span className={r.num}>0</span>
                      <span className={r.cellPay}>36×</span>
                    </>
                  ))}
                  {outside("red", `${r.red} ${r.colorBet}`, (
                    <>
                      <span className={`${r.diamond} ${r.diamondRed}`} aria-hidden="true" />
                      <span className={r.cellLabel}>{t("casino.roulette.bet.red")}</span>
                    </>
                  ))}
                  {outside("black", `${r.black} ${r.colorBet}`, (
                    <>
                      <span className={`${r.diamond} ${r.diamondBlack}`} aria-hidden="true" />
                      <span className={r.cellLabel}>{t("casino.roulette.bet.black")}</span>
                    </>
                  ))}
                  {outside("1-18", r.low, <span className={r.cellLabel}>{t("casino.roulette.bet.low")}</span>)}
                  {outside("even", r.even, <span className={r.cellLabel}>{t("casino.roulette.bet.even")}</span>)}
                  {outside("odd", r.odd, <span className={r.cellLabel}>{t("casino.roulette.bet.odd")}</span>)}
                  {outside("19-36", r.high, <span className={r.cellLabel}>{t("casino.roulette.bet.high")}</span>)}

                  <button
                    type="button"
                    aria-expanded={numbersOpen}
                    onClick={() => setNumbersOpen((o: boolean) => !o)}
                    className={`${r.cell} ${r.toggle} ${betType === "number" ? `${r.cellOn} ${r.toggleOn}` : ""}`}
                  >
                    <span className={r.cellLabel}>{betType === "number" ? betName : t("casino.roulette.straightUp")}</span>
                    <span className={r.cellPay}>{NUMBER_PAYOUT}</span>
                    <svg className={`${r.chevron} ${numbersOpen ? r.chevronOpen : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" /></svg>
                  </button>

                  {Array.from({ length: 36 }, (_: unknown, i: number) => i + 1).map((n: number) => {
                    const c = numberColor(n);
                    const on = betType === "number" && betNumber === n;
                    const open = numbersOpen;
                    const place = { "--c": Math.ceil(n / 3) + 1, "--r": 3 - ((n - 1) % 3) } as CSSProperties;
                    return (
                      <button
                        key={n}
                        type="button"
                        style={place}
                        aria-pressed={on}
                        aria-disabled={spinning || undefined}
                        aria-label={t("casino.roulette.numberAria", { number: n, color: t(`casino.roulette.color.${c}`), payout: NUMBER_PAYOUT })}
                        onClick={() => choose("number", n)}
                        className={`${r.cell} ${NUM_CLASS[c]} ${open ? `${r.numCell} ${r.numsIn}` : r.numCollapsed} ${on ? r.cellOn : ""} ${winNumber === n ? r.cellWin : ""}`}
                      >
                        <span className={r.num}>{n}</span>
                        {on && <span key={`n${n}-${chip}`} className={r.chip}>{chip}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bet amount + spin */}
              <div className={`${stage.panel} ${r.areaPanel} flex flex-col gap-4 p-4`}>
                <span className={`${stage.balance} self-start`}>
                  {balanceLabel(t, isDemo)} <strong className={isDemo ? "text-[#fde68a]!" : ""}>{formatMoney(shownBalance)}</strong>
                </span>

                {error && <div role="alert" className={stage.error}>{error}</div>}

                <div>
                  <label htmlFor="roulette-bet" className={stage.label}>{t("casino.common.betAmount")}</label>
                  <div className={r.betRow}>
                    <div className="relative">
                      <input id="roulette-bet" type="number" inputMode="numeric" min="100" step="100" value={betAmount} onChange={(e) => setBetAmount(e.target.value)} className={`${stage.field} pr-16`} placeholder="0" />
                      <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-[#9aa6b2]">FCFA</span>
                    </div>
                    <button type="button" onClick={() => scaleBet(0.5)} disabled={spinning} aria-label={t("casino.roulette.half")} className={`${stage.chip} ${r.betScale}`}>½</button>
                    <button type="button" onClick={() => scaleBet(2)} disabled={spinning} aria-label={t("casino.roulette.double")} className={`${stage.chip} ${r.betScale}`}>×2</button>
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

                <div className={r.betLine}>
                  <span className="text-[#9aa6b2]">{t("casino.roulette.yourBet")}</span>
                  <span className={r.betLineValue}>
                    <span className="truncate">{betName}</span>
                    <span className={r.betLinePay}>{betPayout}</span>
                  </span>
                </div>

                <div className={stage.playDock}>
                  <button type="button" onClick={placeBet} disabled={spinning} className={stage.play}>
                    {spinning ? t("casino.roulette.spinningButton") : t("casino.roulette.spinButton")}
                  </button>
                </div>
              </div>
            </div>
          </section>

          <div className="grid items-start gap-6 lg:grid-cols-3">
            <div className="card overflow-hidden p-0!">
              <div className="border-b border-metal-100 px-5 py-4">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-metal-900">{t("casino.roulette.recent")}{isDemo && <DemoTag />}</h2>
              </div>
              {shownHistory.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-metal-500">{t("casino.roulette.empty")}</p>
              ) : (
                <ul className="max-h-96 divide-y divide-metal-100 overflow-y-auto">
                  {shownHistory.map((h: any) => {
                    const n = h.result?.number ?? 0;
                    const c = numberColor(n);
                    return (
                      <li key={h.id} className="flex items-center justify-between gap-3 px-5 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className={`${r.dot} ${DOT_CLASS[c]} h-8! w-8!`}>{n}</span>
                          <div className="text-sm font-semibold tabular-nums text-metal-900">{formatMoney(h.stake_cents)}</div>
                        </div>
                        <span className={`shrink-0 text-sm font-semibold tabular-nums ${h.payout_cents > 0 ? "text-emerald-700" : "text-red-700"}`}>
                          {h.payout_cents > 0 ? `+${formatMoney(h.payout_cents)}` : `-${formatMoney(h.stake_cents)}`}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="card">
              <h3 className="mb-3 text-sm font-semibold text-metal-900">{t("casino.roulette.payouts")}</h3>
              <div className="divide-y divide-metal-100 text-sm">
                <div className="flex justify-between py-2"><span className="text-metal-500">{t("casino.roulette.payout.redBlack")}</span><span className="font-semibold tabular-nums text-metal-900">2×</span></div>
                <div className="flex justify-between py-2"><span className="text-metal-500">{t("casino.roulette.payout.oddEven")}</span><span className="font-semibold tabular-nums text-metal-900">2×</span></div>
                <div className="flex justify-between py-2"><span className="text-metal-500">{t("casino.roulette.payout.ranges")}</span><span className="font-semibold tabular-nums text-metal-900">2×</span></div>
                <div className="flex justify-between py-2"><span className="text-metal-500">{t("casino.roulette.payout.green")}</span><span className="font-semibold tabular-nums text-emerald-700">36×</span></div>
                <div className="flex justify-between py-2"><span className="text-metal-500">{t("casino.roulette.payout.exact")}</span><span className="font-semibold tabular-nums text-amber-700">36×</span></div>
              </div>
            </div>
            {isDemo ? <DemoInfoCard game="roulette" /> : <FairnessPanel userId={userId} game="roulette" refreshKey={fairKey} />}
          </div>
        </div>
      )}
    </div>
  );
}
