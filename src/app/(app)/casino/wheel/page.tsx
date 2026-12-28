"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageProvider";
import { casinoError } from "../errors";
import FairnessPanel from "../FairnessPanel";
import { wheelSegments, type WheelSegment } from "../fairness";
import styles from "../casino.module.css";

const QUICK_AMOUNTS = [500, 1000, 5000, 10000];
const SPIN_MS = 4200;

/* Colour per segment (0x … 10x). Grey for the segments that return less than the stake. */
const SEGMENT_FILL = ["#dfe3e8", "#bcc4ce", "#a7f3d0", "#6ee7b7", "#34d399", "#10b981", "#047857", "#b45309"];
const SEGMENT_TEXT = ["#4a5562", "#2f3842", "#065f46", "#065f46", "#064e3b", "#ffffff", "#ffffff", "#ffffff"];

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

function point(r: number, deg: number): [number, number] {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [100 + r * Math.cos(rad), 100 + r * Math.sin(rad)];
}

function sectorPath(start: number, size: number): string {
  const [x0, y0] = point(96, start);
  const [x1, y1] = point(96, start + size);
  const large = size > 180 ? 1 : 0;
  return `M100 100 L${x0.toFixed(2)} ${y0.toFixed(2)} A96 96 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;
}

type SpinResult = { segment: number; multiplierBps: number; payout: number; stake: number; capped: boolean };

export default function WheelPage() {
  const { t, locale } = useLanguage();
  const [balance, setBalance] = useState(0);
  const [userId, setUserId] = useState("");
  const [game, setGame] = useState<{ id: string; min_bet_cents: number; max_bet_cents: number; house_edge_bps: number; max_win_cents: number | null } | null>(null);
  const [segments, setSegments] = useState<WheelSegment[]>([]);
  const [betAmount, setBetAmount] = useState("");
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [result, setResult] = useState<SpinResult | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [fairKey, setFairKey] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduceMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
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
      if (!user) return;
      setUserId(user.id);

      const [gameRes, walletRes] = await Promise.all([
        supabase.from("casino_games").select("*").eq("slug", "wheel").eq("enabled", true).maybeSingle(),
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
      ]);
      setBalance(walletRes.data?.balance_cents || 0);
      loadHistory(user.id);
      if (!gameRes.data) return;
      setGame(gameRes.data);

      // The server's table is the reference; the local formula is only a fallback.
      const segRes = await supabase.rpc("casino_wheel_segments", { p_house_edge_bps: gameRes.data.house_edge_bps });
      setSegments(Array.isArray(segRes.data) && segRes.data.length ? (segRes.data as WheelSegment[]) : wheelSegments(gameRes.data.house_edge_bps));
    }
    load();
    return () => { if (timer.current) window.clearTimeout(timer.current); };
  }, [loadHistory]);

  const sectors = useMemo(() => buildSectors(segments), [segments]);
  const totalWeight = segments.reduce((s: number, g: WheelSegment) => s + g.weight, 0) || 1;
  const stakeCents = Math.max(0, Math.floor(parseFloat(betAmount) || 0) * 100);
  const maxWin = game?.max_win_cents ?? null;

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

  const spin = useCallback(async () => {
    if (!game || !userId || spinning) return;
    setError("");
    const cents = Math.floor(parseFloat(betAmount)) * 100; // whole francs
    if (isNaN(cents) || cents <= 0) { setError(t("casino.common.invalidAmount")); return; }
    if (cents < game.min_bet_cents) { setError(t("casino.common.minBet", { amount: formatMoney(game.min_bet_cents) })); return; }
    if (cents > game.max_bet_cents) { setError(t("casino.common.maxBet", { amount: formatMoney(game.max_bet_cents) })); return; }
    if (cents > balance) { setError(t("casino.common.insufficientBalance")); return; }

    setSpinning(true);
    setResult(null);
    const supabase = createClient();
    const { data, error: rpcError } = await supabase.rpc("play_wheel", { p_user_id: userId, p_stake_cents: cents });
    if (rpcError) { setError(casinoError(t, rpcError)); setSpinning(false); return; }
    setFairKey((k: number) => k + 1);

    // Turn the wheel so the point the server's roll stands for stops under the pointer.
    const reduced = reduceMotion;
    const target = (360 - landingAngle(Number(data.roll), Number(data.segment), segments, sectors)) % 360;
    setRotation((current: number) => {
      const base = current - (((current % 360) + 360) % 360);
      let next = base + target + (reduced ? 0 : 360 * 5);
      if (next <= current) next += 360;
      return next;
    });

    const settled: SpinResult = {
      segment: Number(data.segment),
      multiplierBps: Number(data.multiplier_bps),
      payout: Number(data.payout),
      stake: cents,
      capped: Boolean(data.capped),
    };
    timer.current = window.setTimeout(async () => {
      setResult(settled);
      setSpinning(false);
      const walletRes = await supabase.from("wallets").select("balance_cents").eq("user_id", userId).single();
      if (walletRes.data) setBalance(walletRes.data.balance_cents);
      loadHistory(userId);
    }, reduced ? 50 : SPIN_MS);
  }, [game, userId, spinning, betAmount, balance, segments, sectors, t, loadHistory, reduceMotion]);

  const wheelStyle: CSSProperties = {
    transform: `rotate(${rotation}deg)`,
    transition: spinning && !reduceMotion ? `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.72, 0.16, 1)` : "none",
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-3 sm:gap-4">
        <Link
          href="/casino"
          aria-label={t("casino.common.backToCasino")}
          className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-metal-200 bg-white text-metal-600 shadow-sm transition hover:border-metal-300 hover:text-metal-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sky-500/20"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" /></svg>
        </Link>
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/15">
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path strokeLinecap="round" d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" />
          </svg>
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-xl font-semibold tracking-tight text-metal-900">{t("casino.wheel.title")}</h1>
          <p className="text-sm text-metal-500">{t("casino.wheel.subtitle")}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800 ring-1 ring-inset ring-sky-600/15">
          <span className="h-1.5 w-1.5 rounded-full bg-sky-600" aria-hidden="true" />
          {t("casino.common.provablyFair")}
        </span>
      </div>

      {!game ? (
        <div className="card max-w-lg"><p className="py-8 text-center text-sm text-metal-500">{t("casino.common.unavailable")}</p></div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:gap-8">
          <div className="space-y-6 lg:col-span-2">
            <div className="card">
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-heading text-lg font-semibold text-metal-900">{t("casino.common.placeBet")}</h2>
                <div className="rounded-full border border-metal-100 bg-metal-50 px-3 py-1.5 text-sm text-metal-500">
                  {t("common.money.balance")} <span className="ml-1 font-semibold tabular-nums text-metal-900">{formatMoney(balance)}</span>
                </div>
              </div>

              {error && <div role="alert" className={`mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 ${styles.pop}`}>{error}</div>}

              {/* Stage: the wheel */}
              <div className="mb-6 flex flex-col items-center rounded-2xl border border-metal-100 bg-linear-to-b from-metal-50 to-white px-5 pb-6 pt-6">
                <div className="relative w-full max-w-[16rem]" aria-hidden="true">
                  <div className="absolute left-1/2 top-0 z-20 h-0 w-0 -translate-x-1/2 -translate-y-1 border-x-[9px] border-t-[14px] border-x-transparent border-t-metal-900 drop-shadow" />
                  <div className="rounded-full bg-linear-to-b from-white to-metal-200 p-1.5 shadow-[0_10px_28px_-14px_rgba(27,33,40,0.5)] ring-1 ring-inset ring-metal-300/70">
                    <svg viewBox="0 0 200 200" className="block w-full" style={wheelStyle}>
                      {sectors.map((s: Sector, i: number) => {
                        const mid = s.start + s.size / 2;
                        const [lx, ly] = point(68, mid);
                        return (
                          <g key={i}>
                            <path d={sectorPath(s.start, s.size)} fill={SEGMENT_FILL[s.segment]} stroke="#ffffff" strokeWidth={0.8} strokeOpacity={0.8} />
                            {s.size >= 10 && (
                              <text
                                x={lx}
                                y={ly}
                                fill={SEGMENT_TEXT[s.segment]}
                                fontSize={s.size >= 24 ? 11 : s.size >= 14 ? 9 : 7.5}
                                fontWeight={700}
                                textAnchor="middle"
                                dominantBaseline="central"
                                transform={`rotate(${mid} ${lx} ${ly})`}
                              >
                                {mult(segments.find((g: WheelSegment) => g.segment === s.segment)?.multiplier_bps ?? 0)}
                              </text>
                            )}
                          </g>
                        );
                      })}
                      <circle cx="100" cy="100" r="22" fill="#ffffff" stroke="#cbd2da" strokeWidth={1.2} />
                      <circle cx="100" cy="100" r="5" fill="#1b2128" />
                    </svg>
                  </div>
                </div>

                <div className="mt-5 flex min-h-10 flex-col items-center justify-center gap-1 text-center" aria-live="polite">
                  {spinning ? (
                    <span className="text-sm font-medium text-metal-500">{t("casino.wheel.spinningMessage")}</span>
                  ) : result ? (
                    <>
                      <span
                        className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold ring-1 ring-inset ${styles.pop} ${
                          result.payout > result.stake
                            ? "bg-emerald-50 text-emerald-800 ring-emerald-600/20"
                            : result.payout > 0
                              ? "bg-amber-50 text-amber-900 ring-amber-600/20"
                              : "bg-red-50 text-red-700 ring-red-600/15"
                        }`}
                      >
                        {result.payout > result.stake
                          ? t("casino.wheel.resultWin", { multiplier: mult(result.multiplierBps), amount: formatMoney(result.payout) })
                          : result.payout > 0
                            ? t("casino.wheel.resultPartial", { multiplier: mult(result.multiplierBps), amount: formatMoney(result.payout) })
                            : t("casino.wheel.resultLose")}
                      </span>
                      {result.capped && maxWin !== null && (
                        <span className="text-xs text-metal-500">{t("casino.wheel.cappedNote", { amount: formatMoney(maxWin) })}</span>
                      )}
                    </>
                  ) : (
                    <span className="text-sm text-metal-500">{t("casino.wheel.idlePrompt")}</span>
                  )}
                </div>
              </div>

              <div className="space-y-6">
                <div>
                  <label htmlFor="wheel-bet" className="label">{t("casino.common.betAmount")}</label>
                  <div className="relative">
                    <input id="wheel-bet" type="number" inputMode="numeric" min="100" step="100" value={betAmount} onChange={(e) => setBetAmount(e.target.value)} className="input-field min-h-12 pr-16 tabular-nums" placeholder="0" />
                    <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-metal-500">FCFA</span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {QUICK_AMOUNTS.map((v: number) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setBetAmount(String(v))}
                        className={`min-h-11 cursor-pointer rounded-lg border px-3 text-sm font-medium tabular-nums transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sky-500/25 ${
                          betAmount === String(v)
                            ? "border-sky-300 bg-sky-50 text-sky-900"
                            : "border-metal-200 bg-white text-metal-700 hover:border-metal-300 hover:bg-metal-50"
                        }`}
                      >
                        {formatMoney(v * 100)}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-metal-500">
                    {t("casino.wheel.betRange", { min: formatMoney(game.min_bet_cents), max: formatMoney(game.max_bet_cents) })}
                  </p>
                </div>

                <button onClick={spin} disabled={spinning} className="btn-primary min-h-12 w-full text-base focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/25">
                  {spinning ? t("casino.wheel.spinningButton") : t("casino.wheel.spinButton")}
                </button>
              </div>
            </div>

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
                    {[...segments].sort((a: WheelSegment, b: WheelSegment) => a.segment - b.segment).map((g: WheelSegment) => (
                      <tr key={g.segment}>
                        <td className="py-2 pr-3">
                          <span className="inline-flex items-center gap-2 font-semibold tabular-nums text-metal-900">
                            <span className="h-3 w-3 rounded-sm ring-1 ring-inset ring-metal-900/10" style={{ background: SEGMENT_FILL[g.segment] }} aria-hidden="true" />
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
          </div>

          <div className="space-y-4">
            <div className="card overflow-hidden p-0!">
              <div className="border-b border-metal-100 px-5 py-4">
                <h2 className="text-sm font-semibold text-metal-900">{t("casino.wheel.recent")}</h2>
              </div>
              {history.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-metal-500">{t("casino.wheel.empty")}</p>
              ) : (
                <ul className="max-h-96 divide-y divide-metal-100 overflow-y-auto">
                  {history.map((r: any) => {
                    const net = r.payout_cents - r.stake_cents;
                    const segment = Number(r.result?.segment ?? 0);
                    return (
                      <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-8 min-w-12 shrink-0 items-center justify-center rounded-lg px-1.5 text-xs font-bold tabular-nums" style={{ background: SEGMENT_FILL[segment] ?? SEGMENT_FILL[0], color: SEGMENT_TEXT[segment] ?? SEGMENT_TEXT[0] }}>
                            {mult(Number(r.result?.multiplier_bps ?? 0))}
                          </span>
                          <div className="text-sm font-semibold tabular-nums text-metal-900">{formatMoney(r.stake_cents)}</div>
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
            <FairnessPanel userId={userId} game="wheel" refreshKey={fairKey} />
          </div>
        </div>
      )}
    </div>
  );
}
