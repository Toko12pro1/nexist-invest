"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageProvider";
import { casinoError } from "../errors";
import FairnessPanel from "../FairnessPanel";
import GameHeader from "../GameHeader";
import { wheelSegments, type WheelSegment } from "../fairness";
import { demoConfig } from "../demo/engine";
import { demoPause, useCasinoMode, useDemoCasino } from "../demo/useDemoCasino";
import { ConsoleSkeleton, DemoInfoCard, DemoTag, ExcludedNotice, ModeBar, balanceLabel } from "../demo/DemoUI";
import stage from "../stage.module.css";
import w from "./wheel.module.css";

const QUICK_AMOUNTS = [500, 1000, 5000, 10000];

/* Colour per segment (0x … 10x): deep indigo for 0×, slate for the partial refund, then vivid. */
const SEGMENT_FILL = ["#2a2c4a", "#5b6b80", "#38bdf8", "#34d399", "#a78bfa", "#f472b6", "#fb923c", "#fcd34d"];
const SEGMENT_TEXT = ["#c9cdea", "#ffffff", "#05263a", "#03291c", "#1c0b47", "#3b0820", "#3a1403", "#3a2402"];

/* Stake chips, coloured like four of the wheel's segments: [chip, face, edge, ink]. */
const CHIP_STYLE: [string, string, string, string][] = [
  ["#0ea5e9", "#e0f2fe", "#075985", "#0c4a6e"],
  ["#10b981", "#d1fae5", "#065f46", "#064e3b"],
  ["#8b5cf6", "#ede9fe", "#4c1d95", "#3b0764"],
  ["#f59e0b", "#fef3c7", "#92400e", "#78350f"],
];

/* Order the paying segments go round the wheel; a slice of 0x sits between each two. */
const VISUAL_ORDER = [2, 5, 1, 7, 3, 6, 4];

type Sector = { segment: number; start: number; size: number; zeroIndex: number };

/** Sectors sized by probability: the wheel's areas are the real odds. */
function buildSectors(segments: WheelSegment[]): Sector[] {
  const total = segments.reduce((s: number, g: WheelSegment) => s + g.weight, 0) || 1;
  const zero = segments.find((g: WheelSegment) => g.segment === 0);
  const zeroSize = zero ? ((zero.weight / total) * 360) / VISUAL_ORDER.length : 0;
  const sectors: Sector[] = [];
  let angle = 0;
  VISUAL_ORDER.forEach((segment: number, i: number) => {
    if (zeroSize > 0) {
      sectors.push({ segment: 0, start: angle, size: zeroSize, zeroIndex: i });
      angle += zeroSize;
    }
    const g = segments.find((x: WheelSegment) => x.segment === segment);
    const size = g ? (g.weight / total) * 360 : 0;
    if (size > 0) sectors.push({ segment, start: angle, size, zeroIndex: -1 });
    angle += size;
  });
  return sectors;
}

/** Point on the wheel (degrees clockwise from the top) that the server's roll stands for. */
function landingAngle(roll: number, segment: number, segments: WheelSegment[], sectors: Sector[]): number {
  let before = 0;
  let weight = 1;
  for (const g of [...segments].sort((a: WheelSegment, b: WheelSegment) => a.segment - b.segment)) {
    if (g.segment === segment) { weight = g.weight; break; }
    before += g.weight;
  }
  const frac = Math.min(0.999, Math.max(0.001, (roll - before + 0.5) / weight));
  if (segment === 0) {
    const chunks = sectors.filter((s: Sector) => s.segment === 0);
    const k = Math.min(chunks.length - 1, Math.floor(frac * chunks.length));
    const within = frac * chunks.length - k;
    const s = chunks[k];
    return s ? s.start + within * s.size : 0;
  }
  const s = sectors.find((x: Sector) => x.segment === segment);
  return s ? s.start + frac * s.size : 0;
}

/* Drawing (viewBox 240, centre 120): segments inside r 98, gold rim with bulbs outside. */
const CX = 120;
const R_DISC = 98;
const R_HUB = 24;
const BULBS = 24;

function point(r: number, deg: number): [number, number] {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [CX + r * Math.cos(rad), CX + r * Math.sin(rad)];
}

function sectorPath(start: number, size: number, rOut = R_DISC, rIn = 0): string {
  const [x0, y0] = point(rOut, start);
  const [x1, y1] = point(rOut, start + size);
  const large = size > 180 ? 1 : 0;
  const f = (v: number) => v.toFixed(2);
  if (rIn <= 0) return `M${CX} ${CX} L${f(x0)} ${f(y0)} A${rOut} ${rOut} 0 ${large} 1 ${f(x1)} ${f(y1)} Z`;
  const [x2, y2] = point(rIn, start + size);
  const [x3, y3] = point(rIn, start);
  return `M${f(x0)} ${f(y0)} A${rOut} ${rOut} 0 ${large} 1 ${f(x1)} ${f(y1)} L${f(x2)} ${f(y2)} A${rIn} ${rIn} 0 ${large} 0 ${f(x3)} ${f(y3)} Z`;
}

/* Motion (cosmetic): the disc winds up while the server answers, then eases onto
   the rotation the landing maths asks for, so the pointer stops on the server's roll. */
const SPIN_SPEED = 0.36; // degrees per ms
const RAMP_MS = 450;
const LAND_MS = 3400;

function mod(a: number, n: number): number {
  return ((a % n) + n) % n;
}

/** Cubic Hermite from p0 (speed v0) to p1 (speed 0) over T ms, at s = t / T. */
function hermite(p0: number, v0: number, p1: number, T: number, s: number): number {
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * T * v0 + (-2 * s3 + 3 * s2) * p1;
}

/** "10K", "500" for a stake chip. */
function chipText(francs: number): string {
  return francs >= 1000 ? `${francs / 1000}K` : String(francs);
}

type SpinResult = { segment: number; multiplierBps: number; payout: number; stake: number; capped: boolean };

function MoneyWheel({
  sectors,
  label,
  discRef,
  pointerRef,
  state,
  win,
}: {
  sectors: Sector[];
  label: (segment: number) => string;
  discRef: RefObject<HTMLDivElement | null>;
  pointerRef: RefObject<HTMLDivElement | null>;
  state: "idle" | "spin" | "win";
  win: { start: number; size: number } | null;
}) {
  const bulbs = Array.from({ length: BULBS }, (_: unknown, i: number) => point(106, (i * 360) / BULBS));
  return (
    <div className={w.wheelBox} data-state={state} aria-hidden="true">
      {/* Rim with unlit bulbs */}
      <svg viewBox="0 0 240 240" className={w.layer}>
        <defs>
          <linearGradient id="wh-gold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff1b8" />
            <stop offset="35%" stopColor="#f2c14e" />
            <stop offset="70%" stopColor="#b9821d" />
            <stop offset="100%" stopColor="#f3cf6a" />
          </linearGradient>
          <radialGradient id="wh-bulb" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fffbe8" stopOpacity={1} />
            <stop offset="35%" stopColor="#ffe28a" stopOpacity={0.95} />
            <stop offset="100%" stopColor="#ffb020" stopOpacity={0} />
          </radialGradient>
          <radialGradient id="wh-shade" cx="50%" cy="50%" r="50%">
            <stop offset="20%" stopColor="#000000" stopOpacity={0.4} />
            <stop offset="55%" stopColor="#000000" stopOpacity={0} />
            <stop offset="92%" stopColor="#000000" stopOpacity={0.06} />
            <stop offset="100%" stopColor="#000000" stopOpacity={0.3} />
          </radialGradient>
          <radialGradient id="wh-light" cx="34%" cy="24%" r="70%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity={0.22} />
            <stop offset="50%" stopColor="#ffffff" stopOpacity={0} />
          </radialGradient>
          <radialGradient id="wh-hub" cx="40%" cy="32%" r="70%">
            <stop offset="0%" stopColor="#4c3d8f" />
            <stop offset="60%" stopColor="#1e1740" />
            <stop offset="100%" stopColor="#0d0a1f" />
          </radialGradient>
          <linearGradient id="wh-ruby" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fda4af" />
            <stop offset="45%" stopColor="#e11d48" />
            <stop offset="100%" stopColor="#881337" />
          </linearGradient>
        </defs>
        <circle cx={CX} cy={CX} r={117} fill="#1a1230" />
        <circle cx={CX} cy={CX} r={115} fill="url(#wh-gold)" />
        <circle cx={CX} cy={CX} r={111} fill="#2a1d0a" />
        <circle cx={CX} cy={CX} r={110} fill="url(#wh-gold)" opacity={0.92} />
        <circle cx={CX} cy={CX} r={101.5} fill="#120d24" />
        {bulbs.map(([x, y]: [number, number], i: number) => (
          <g key={i}>
            <circle cx={x} cy={y} r={3.4} fill="#5a3d0f" stroke="#3a2707" strokeWidth={0.8} />
            <circle cx={x - 0.9} cy={y - 0.9} r={1} fill="#ffffff" fillOpacity={0.35} />
          </g>
        ))}
      </svg>

      {/* Lit bulbs: three layers, every third bulb each */}
      {[0, 1, 2].map((k: number) => (
        <svg key={k} viewBox="0 0 240 240" className={`${w.layer} ${w.bulbs}`} style={{ "--k": k } as CSSProperties}>
          {bulbs.map(([x, y]: [number, number], i: number) =>
            i % 3 === k ? (
              <g key={i}>
                <circle cx={x} cy={y} r={7.5} fill="url(#wh-bulb)" />
                <circle cx={x} cy={y} r={2.6} fill="#fffdf2" />
              </g>
            ) : null
          )}
        </svg>
      ))}

      {/* Disc (turned by the script) */}
      <div ref={discRef} className={w.disc}>
        <svg viewBox="0 0 240 240" className={w.layer}>
          {sectors.map((s: Sector, i: number) => {
            const mid = s.start + s.size / 2;
            const [lx, ly] = point(74, mid);
            return (
              <g key={i}>
                <path d={sectorPath(s.start, s.size)} fill={SEGMENT_FILL[s.segment]} stroke="#ffffff" strokeOpacity={0.5} strokeWidth={0.8} />
                {s.size >= 10 && (
                  <text
                    x={lx}
                    y={ly}
                    fill={SEGMENT_TEXT[s.segment]}
                    fontSize={s.size >= 30 ? 14 : s.size >= 18 ? 11 : 8}
                    fontWeight={800}
                    textAnchor="middle"
                    dominantBaseline="central"
                    transform={`rotate(${mid} ${lx} ${ly})`}
                  >
                    {label(s.segment)}
                  </text>
                )}
              </g>
            );
          })}
          {/* Pegs at each segment edge */}
          {sectors.map((s: Sector, i: number) => {
            const [px, py] = point(94, s.start);
            return <circle key={`p${i}`} cx={px} cy={py} r={1.7} fill="url(#wh-gold)" stroke="#6b4a10" strokeWidth={0.5} />;
          })}
        </svg>
      </div>

      {/* Lighting, landed segment, hub (static) */}
      <svg viewBox="0 0 240 240" className={`${w.layer} pointer-events-none`}>
        <circle cx={CX} cy={CX} r={R_DISC} fill="url(#wh-shade)" />
        {win && <path d={sectorPath(win.start, win.size, R_DISC - 0.5, R_HUB + 2)} className={w.winGlow} fill="#ffffff" fillOpacity={0.2} stroke="#fde68a" strokeWidth={2} strokeLinejoin="round" />}
        <circle cx={CX} cy={CX} r={R_DISC} fill="url(#wh-light)" />
        <circle cx={CX} cy={CX} r={R_DISC} fill="none" stroke="#f2c14e" strokeOpacity={0.6} strokeWidth={1} />
        <circle cx={CX} cy={CX} r={R_HUB + 3} fill="url(#wh-gold)" />
        <circle cx={CX} cy={CX} r={R_HUB} fill="url(#wh-hub)" />
        <path d={`M${CX} ${CX - 11} l3 8 8 3-8 3-3 8-3-8-8-3 8-3z`} fill="url(#wh-gold)" />
        <ellipse cx={CX - 7} cy={CX - 10} rx={9} ry={4.5} transform={`rotate(-30 ${CX - 7} ${CX - 10})`} fill="#ffffff" fillOpacity={0.12} />
      </svg>

      <div ref={pointerRef} className={w.pointer}>
        <svg viewBox="0 0 32 44" className="block w-full">
          <path d="M16 43 3.5 15.5a13 13 0 1 1 25 0z" fill="url(#wh-gold)" stroke="#7a5212" strokeWidth={1.2} strokeLinejoin="round" />
          <circle cx="16" cy="13" r="6.5" fill="url(#wh-ruby)" stroke="#7a5212" strokeWidth={1} />
          <circle cx="14" cy="11" r="2" fill="#ffffff" fillOpacity={0.6} />
        </svg>
      </div>
    </div>
  );
}

export default function WheelPage() {
  const { t, locale } = useLanguage();
  const [balance, setBalance] = useState(0);
  const [userId, setUserId] = useState("");
  // The casino_games row when readable (players only see enabled games); demo falls back to the live defaults.
  const [game, setGame] = useState<{ id: string; enabled: boolean; min_bet_cents: number; max_bet_cents: number; house_edge_bps: number; max_win_cents: number | null } | null>(null);
  const [loaded, setLoaded] = useState(false);
  // The server's table for the real game (casino_wheel_segments).
  const [serverSegments, setServerSegments] = useState<WheelSegment[]>([]);
  const [betAmount, setBetAmount] = useState("");
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<SpinResult | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [fairKey, setFairKey] = useState(0);
  // Where the disc came to rest (degrees), to light up the segment under the pointer.
  const [restAngle, setRestAngle] = useState(0);

  // Disc motion lives in refs and is painted straight to the DOM (transform only).
  const discRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef<HTMLDivElement | null>(null);
  const motion = useRef({ rot: 0, v: 0, raf: 0, sector: -1, lastTick: 0 });
  const reduceMotion = useRef(false);
  const timer = useRef<number | null>(null);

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

  const loadHistory = useCallback(async (uid: string) => {
    const supabase = createClient();
    const res = await supabase.from("casino_rounds").select("id, stake_cents, payout_cents, result")
      .eq("user_id", uid).eq("result->>game_type", "wheel").order("created_at", { ascending: false }).limit(20);
    setHistory(res.data || []);
  }, []);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoaded(true); return; }
      setUserId(user.id);

      const [gameRes, walletRes] = await Promise.all([
        supabase.from("casino_games").select("*").eq("slug", "wheel").maybeSingle(),
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
      ]);
      setBalance(walletRes.data?.balance_cents || 0);
      loadHistory(user.id);
      if (gameRes.data) {
        setGame(gameRes.data);
        // The server's table is the reference; the local formula is only a fallback.
        const segRes = await supabase.rpc("casino_wheel_segments", { p_house_edge_bps: gameRes.data.house_edge_bps });
        setServerSegments(Array.isArray(segRes.data) && segRes.data.length ? (segRes.data as WheelSegment[]) : wheelSegments(gameRes.data.house_edge_bps));
      }
      setLoaded(true);
    }
    load();
    return () => { if (timer.current) window.clearTimeout(timer.current); };
  }, [loadHistory]);

  // Real money only when the game is enabled; otherwise (or on request) the demo.
  const realOpen = !!game?.enabled;
  const { mode, isDemo, setMode } = useCasinoMode(realOpen);
  const demo = useDemoCasino(userId);
  const cfg = useMemo(() => demoConfig("wheel", game), [game]);
  const shownBalance = isDemo ? demo.balance : balance;
  const shownHistory: any[] = isDemo ? demo.history("wheel") : history;
  // Demo spins use the port of casino_wheel_segments (what the demo engine draws from).
  const segments = useMemo(
    () => (isDemo || serverSegments.length === 0 ? wheelSegments(cfg.house_edge_bps) : serverSegments),
    [isDemo, serverSegments, cfg.house_edge_bps]
  );

  // A result from one mode is never shown in the other.
  useEffect(() => {
    setResult(null);
    setError("");
  }, [mode]);

  const sectors = useMemo(() => buildSectors(segments), [segments]);
  const totalWeight = segments.reduce((s: number, g: WheelSegment) => s + g.weight, 0) || 1;
  const stakeCents = Math.max(0, Math.floor(parseFloat(betAmount) || 0) * 100);
  const maxWin = cfg.max_win_cents;

  const payFor = useCallback((stake: number, multiplierBps: number) => {
    const raw = Math.floor((stake * multiplierBps) / 10000);
    return maxWin !== null && raw > maxWin ? maxWin : raw;
  }, [maxWin]);

  const rtp = segments.reduce((s: number, g: WheelSegment) => s + g.weight * g.multiplier_bps, 0) / totalWeight / 10000;
  const rtpAtStake = stakeCents > 0
    ? segments.reduce((s: number, g: WheelSegment) => s + g.weight * payFor(stakeCents, g.multiplier_bps), 0) / totalWeight / stakeCents
    : rtp;
  const lossShare = segments.filter((g: WheelSegment) => g.multiplier_bps < 10000).reduce((s: number, g: WheelSegment) => s + g.weight, 0) / totalWeight;

  const pct = (v: number) => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format(v);
  const mult = (bps: number) => `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(bps / 10000)}×`;
  const segmentLabel = (segment: number) => mult(segments.find((g: WheelSegment) => g.segment === segment)?.multiplier_bps ?? 0);

  const paint = useCallback(() => {
    const mo = motion.current;
    if (discRef.current) discRef.current.style.transform = `rotate(${mo.rot.toFixed(2)}deg)`;
    // Pointer tick: each time a segment edge passes under it.
    const under = mod(-mo.rot, 360);
    const idx = sectors.findIndex((s: Sector) => under >= s.start && under < s.start + s.size);
    if (idx !== mo.sector) {
      const now = performance.now();
      if (mo.sector !== -1 && now - mo.lastTick > 45 && pointerRef.current && typeof pointerRef.current.animate === "function") {
        pointerRef.current.animate(
          [{ transform: "rotate(-12deg)" }, { transform: "rotate(0deg)" }],
          { duration: 160, easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" }
        );
        mo.lastTick = now;
      }
      mo.sector = idx;
    }
  }, [sectors]);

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
      mo.v = SPIN_SPEED * k * k * (3 - 2 * k);
      mo.rot += mo.v * dt;
      paint();
      mo.raf = requestAnimationFrame(step);
    };
    mo.raf = requestAnimationFrame(step);
  }, [paint]);

  /** Ease onto a rest angle (mod 360) given by the landing maths, then call done(). */
  const land = useCallback((target: number, done: () => void) => {
    const mo = motion.current;
    cancelAnimationFrame(mo.raf);
    if (reduceMotion.current) {
      mo.rot = mod(target, 360);
      mo.v = 0;
      paint();
      timer.current = window.setTimeout(done, 50);
      return;
    }
    const T = LAND_MS;
    const r0 = mo.rot;
    const v0 = mo.v;
    let D = mod(target - r0, 360);
    while (D < Math.max(360, (T * v0) / 3)) D += 360;
    const r1 = r0 + D;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(T, now - t0);
      mo.rot = hermite(r0, v0, r1, T, t / T);
      paint();
      if (t >= T) {
        mo.rot = mod(r1, 360);
        mo.v = 0;
        paint();
        done();
        return;
      }
      mo.raf = requestAnimationFrame(step);
    };
    mo.raf = requestAnimationFrame(step);
  }, [paint]);

  /** The server refused the spin: let the disc coast to a stop. */
  const coast = useCallback(() => {
    const mo = motion.current;
    cancelAnimationFrame(mo.raf);
    if (reduceMotion.current || mo.v <= 0) return;
    const T = 900;
    const r0 = mo.rot;
    const v0 = mo.v;
    const t0 = performance.now();
    const step = (now: number) => {
      const s = Math.min(1, (now - t0) / T);
      mo.rot = hermite(r0, v0, r0 + (v0 * T) / 3, T, s);
      paint();
      if (s < 1) mo.raf = requestAnimationFrame(step);
      else mo.v = 0;
    };
    mo.raf = requestAnimationFrame(step);
  }, [paint]);

  const spin = useCallback(async () => {
    if (!userId || spinning || (!isDemo && !realOpen)) return;
    setError("");
    const cents = Math.floor(parseFloat(betAmount)) * 100; // whole francs
    if (isNaN(cents) || cents <= 0) { setError(t("casino.common.invalidAmount")); return; }
    if (cents < cfg.min_bet_cents) { setError(t("casino.common.minBet", { amount: formatMoney(cfg.min_bet_cents) })); return; }
    if (cents > cfg.max_bet_cents) { setError(t("casino.common.maxBet", { amount: formatMoney(cfg.max_bet_cents) })); return; }
    if (cents > shownBalance) { setError(t("casino.common.insufficientBalance")); return; }

    setSpinning(true);
    setResult(null);
    startSpin();
    const supabase = createClient();
    // Demo: same segments and weights in the browser, play money only (never the wallet or the ledger).
    let outcome;
    if (isDemo) {
      outcome = demo.wheel(cfg, cents);
      if (!outcome.error) await demoPause(); // the disc winds up as it would while the server answers
    } else {
      outcome = await supabase.rpc("play_wheel", { p_user_id: userId, p_stake_cents: cents });
    }
    const { data, error: rpcError } = outcome;
    if (rpcError || !data) { coast(); setError(casinoError(t, rpcError)); setSpinning(false); return; }
    setFairKey((k: number) => k + 1);

    // Turn the wheel so the point the server's roll stands for stops under the pointer.
    const target = (360 - landingAngle(Number(data.roll), Number(data.segment), segments, sectors)) % 360;

    const settled: SpinResult = {
      segment: Number(data.segment),
      multiplierBps: Number(data.multiplier_bps),
      payout: Number(data.payout),
      stake: cents,
      capped: Boolean(data.capped),
    };
    land(target, async () => {
      setRestAngle(mod(target, 360));
      setResult(settled);
      setSpinning(false);
      if (settled.payout > settled.stake && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(30);
      if (isDemo) { demo.refresh(); return; }
      const walletRes = await supabase.from("wallets").select("balance_cents").eq("user_id", userId).single();
      if (walletRes.data) setBalance(walletRes.data.balance_cents);
      loadHistory(userId);
    });
  }, [realOpen, userId, spinning, isDemo, demo, cfg, betAmount, shownBalance, segments, sectors, t, loadHistory, startSpin, land, coast]);

  // Segment under the pointer once the disc has stopped (display only).
  const winSector = useMemo(() => {
    if (!result) return null;
    const under = mod(-restAngle, 360);
    const s = sectors.find((x: Sector) => under >= x.start && under < x.start + x.size);
    return s ? { start: s.start + restAngle, size: s.size } : null;
  }, [result, restAngle, sectors]);

  const wheelState: "idle" | "spin" | "win" = spinning ? "spin" : result && result.payout > result.stake ? "win" : "idle";
  const sortedSegments = [...segments].sort((a: WheelSegment, b: WheelSegment) => a.segment - b.segment);
  const scaleBet = (factor: number) => setBetAmount((v: string) => {
    const next = Math.floor((Math.floor(parseFloat(v) || 0)) * factor);
    return next > 0 ? String(next) : v;
  });

  return (
    <div>
      <GameHeader game="wheel" title={t("casino.wheel.title")} subtitle={t("casino.wheel.subtitle")} playing={spinning} demo={loaded && isDemo && !demo.excludedUntil} />

      {!loaded || !demo.ready ? (
        <ConsoleSkeleton game="wheel" />
      ) : demo.excludedUntil ? (
        <ExcludedNotice />
      ) : (
        <div className="space-y-6">
          <section className={`${stage.console} p-3 sm:p-5`} data-game="wheel" aria-label={t("casino.wheel.title")}>
            <ModeBar
              mode={mode}
              onMode={setMode}
              realOpen={realOpen}
              locked={spinning}
              onReset={demo.reset}
              className="mb-3 sm:mb-4"
            />
            <div className={w.layout}>
              {/* Stage: the wheel */}
              <div className={stage.stage}>
                {result && result.payout === 0 && !spinning && <span key={`loss-${fairKey}`} className={w.lossFlash} aria-hidden="true" />}
                <div className={w.stageInner}>
                  {shownHistory.length > 0 && (
                    <ol className={`${w.recent} self-stretch sm:self-center`} aria-label={t("casino.wheel.recent")}>
                      {shownHistory.slice(0, 12).map((h: any, i: number) => {
                        const seg = Number(h.result?.segment ?? 0);
                        return (
                          <li
                            key={h.id}
                            className={`${w.recentPill} ${i === 0 ? w.recentLatest : ""}`}
                            style={{ background: SEGMENT_FILL[seg] ?? SEGMENT_FILL[0], color: SEGMENT_TEXT[seg] ?? SEGMENT_TEXT[0] }}
                          >
                            {mult(Number(h.result?.multiplier_bps ?? 0))}
                          </li>
                        );
                      })}
                    </ol>
                  )}

                  <MoneyWheel
                    sectors={sectors}
                    label={segmentLabel}
                    discRef={discRef}
                    pointerRef={pointerRef}
                    state={wheelState}
                    win={!spinning ? winSector : null}
                  />

                  <div className={w.result} aria-live="polite">
                    {spinning ? (
                      <span className={w.prompt}>{t("casino.wheel.spinningMessage")}</span>
                    ) : result ? (
                      <>
                        <span
                          key={fairKey}
                          className={`${w.resultMult} ${w.resultPop}`}
                          style={{ background: SEGMENT_FILL[result.segment] ?? SEGMENT_FILL[0], color: SEGMENT_TEXT[result.segment] ?? SEGMENT_TEXT[0] }}
                          aria-hidden="true"
                        >
                          {mult(result.multiplierBps)}
                        </span>
                        <span className={`${result.payout > result.stake ? stage.win : result.payout > 0 ? w.partial : stage.lose} ${w.resultPop}`}>
                          {result.payout > result.stake
                            ? t("casino.wheel.resultWin", { multiplier: mult(result.multiplierBps), amount: formatMoney(result.payout) })
                            : result.payout > 0
                              ? t("casino.wheel.resultPartial", { multiplier: mult(result.multiplierBps), amount: formatMoney(result.payout) })
                              : t("casino.wheel.resultLose")}
                        </span>
                        {result.capped && maxWin !== null && (
                          <span className={w.note}>{t("casino.wheel.cappedNote", { amount: formatMoney(maxWin) })}</span>
                        )}
                      </>
                    ) : (
                      <span className={w.prompt}>{t("casino.wheel.idlePrompt")}</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Controls */}
              <div className={`${stage.panel} flex flex-col gap-4 p-4`}>
                <span className={`${stage.balance} self-start`}>
                  {balanceLabel(t, isDemo)} <strong className={isDemo ? "text-[#fde68a]!" : ""}>{formatMoney(shownBalance)}</strong>
                </span>

                {error && <div role="alert" className={stage.error}>{error}</div>}

                <div>
                  <label htmlFor="wheel-bet" className={stage.label}>{t("casino.common.betAmount")}</label>
                  <div className={w.betRow}>
                    <div className="relative">
                      <input id="wheel-bet" type="number" inputMode="numeric" min="100" step="100" value={betAmount} onChange={(e) => setBetAmount(e.target.value)} className={`${stage.field} pr-16`} placeholder="0" />
                      <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-[#9aa6b2]">FCFA</span>
                    </div>
                    <button type="button" onClick={() => scaleBet(0.5)} disabled={spinning} aria-label={t("casino.wheel.half")} className={`${stage.chip} ${w.betScale}`}>½</button>
                    <button type="button" onClick={() => scaleBet(2)} disabled={spinning} aria-label={t("casino.wheel.double")} className={`${stage.chip} ${w.betScale}`}>×2</button>
                  </div>
                  <div className={`${w.chips} mt-3`} role="group" aria-label={t("casino.wheel.chips")}>
                    {QUICK_AMOUNTS.map((v: number, i: number) => {
                      const [chip, face, edge, ink] = CHIP_STYLE[i % CHIP_STYLE.length];
                      const on = betAmount === String(v);
                      return (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setBetAmount(String(v))}
                          aria-pressed={on}
                          aria-label={formatMoney(v * 100)}
                          className={`${w.chipBtn} ${on ? w.chipOn : ""}`}
                          style={{ "--chip": chip, "--chip-face": face, "--chip-edge": edge, "--chip-ink": ink } as CSSProperties}
                        >
                          <span className={w.chipText}>{chipText(v)}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-3 text-xs text-[#9aa6b2]">
                    {t("casino.wheel.betRange", { min: formatMoney(cfg.min_bet_cents), max: formatMoney(cfg.max_bet_cents) })}
                  </p>
                </div>

                <div>
                  <span className={stage.label}>{stakeCents > 0 ? t("casino.wheel.legend") : t("casino.wheel.legendOdds")}</span>
                  <ul className={w.legend}>
                    {sortedSegments.map((g: WheelSegment) => (
                      <li key={result && !spinning && result.segment === g.segment ? `${g.segment}-on-${fairKey}` : g.segment} className={`${w.legendItem} ${result && !spinning && result.segment === g.segment ? w.legendItemOn : ""}`}>
                        <span className={w.legendMult} style={{ background: SEGMENT_FILL[g.segment], color: SEGMENT_TEXT[g.segment] }}>{mult(g.multiplier_bps)}</span>
                        <span className={w.legendPay}>{stakeCents > 0 ? formatMoney(payFor(stakeCents, g.multiplier_bps)).replace(/\s*FCFA$/, "") : pct(g.weight / totalWeight)}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className={stage.playDock}>
                  <button type="button" onClick={spin} disabled={spinning} className={stage.play}>
                    {spinning ? t("casino.wheel.spinningButton") : t("casino.wheel.spinButton")}
                  </button>
                </div>
              </div>
            </div>
          </section>

          <div className="grid items-start gap-6 lg:grid-cols-3">
            {/* Odds, in full */}
            <div className="card">
              <h2 className="mb-1 text-sm font-semibold text-metal-900">{t("casino.wheel.oddsTitle")}</h2>
              <p className="mb-4 text-xs leading-relaxed text-metal-600">
                {t("casino.wheel.rtp", { rtp: pct(rtp) })} {t("casino.wheel.lossShare", { share: pct(lossShare) })}
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-metal-500">
                      <th className="py-2 pr-3 font-medium">{t("casino.wheel.colMultiplier")}</th>
                      <th className="py-2 pr-3 text-right font-medium">{t("casino.wheel.colChance")}</th>
                      <th className="py-2 text-right font-medium">{t("casino.wheel.colPays", { amount: formatMoney(stakeCents) })}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-metal-100">
                    {sortedSegments.map((g: WheelSegment) => (
                      <tr key={g.segment}>
                        <td className="py-2 pr-3">
                          <span className="inline-flex min-w-12 items-center justify-center rounded-md px-1.5 py-0.5 text-xs font-bold tabular-nums" style={{ background: SEGMENT_FILL[g.segment], color: SEGMENT_TEXT[g.segment] }}>
                            {mult(g.multiplier_bps)}
                          </span>
                        </td>
                        <td className="py-2 pr-3 text-right tabular-nums text-metal-700">{pct(g.weight / totalWeight)}</td>
                        <td className="py-2 text-right tabular-nums text-metal-700">{formatMoney(payFor(stakeCents, g.multiplier_bps))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-4 text-xs leading-relaxed text-metal-600">
                {maxWin !== null ? t("casino.wheel.maxWin", { amount: formatMoney(maxWin) }) : t("casino.wheel.noMaxWin")}
                {stakeCents > 0 && rtpAtStake < rtp - 1e-9 && <> {t("casino.wheel.rtpAtStake", { rtp: pct(rtpAtStake) })}</>}
              </p>
            </div>

            <div className="card overflow-hidden p-0!">
              <div className="border-b border-metal-100 px-5 py-4">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-metal-900">{t("casino.wheel.recent")}{isDemo && <DemoTag />}</h2>
              </div>
              {shownHistory.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-metal-500">{t("casino.wheel.empty")}</p>
              ) : (
                <ul className="max-h-96 divide-y divide-metal-100 overflow-y-auto">
                  {shownHistory.map((h: any) => {
                    const net = h.payout_cents - h.stake_cents;
                    const segment = Number(h.result?.segment ?? 0);
                    return (
                      <li key={h.id} className="flex items-center justify-between gap-3 px-5 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-8 min-w-12 shrink-0 items-center justify-center rounded-lg px-1.5 text-xs font-bold tabular-nums" style={{ background: SEGMENT_FILL[segment] ?? SEGMENT_FILL[0], color: SEGMENT_TEXT[segment] ?? SEGMENT_TEXT[0] }}>
                            {mult(Number(h.result?.multiplier_bps ?? 0))}
                          </span>
                          <div className="text-sm font-semibold tabular-nums text-metal-900">{formatMoney(h.stake_cents)}</div>
                        </div>
                        <span className={`shrink-0 text-sm font-semibold tabular-nums ${net > 0 ? "text-emerald-700" : net < 0 ? "text-red-700" : "text-metal-600"}`}>
                          {net > 0 ? `+${formatMoney(net)}` : net < 0 ? `-${formatMoney(-net)}` : formatMoney(0)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            {isDemo ? <DemoInfoCard game="wheel" /> : <FairnessPanel userId={userId} game="wheel" refreshKey={fairKey} />}
          </div>
        </div>
      )}
    </div>
  );
}
