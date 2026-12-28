"use client";

import { useEffect, useState, useCallback, type CSSProperties } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import styles from "../casino.module.css";
import { useT } from "@/i18n/LanguageProvider";
import { casinoError } from "../errors";
import FairnessPanel from "../FairnessPanel";

const RED_NUMBERS = [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36];

function numberColor(n: number): "red" | "black" | "green" {
  if (n === 0) return "green";
  return RED_NUMBERS.includes(n) ? "red" : "black";
}

type BetType = "red" | "black" | "green" | "odd" | "even" | "1-18" | "19-36" | "number";

const BET_OPTIONS: { type: BetType; labelKey: string; payout: string; color: string }[] = [
  { type: "red", labelKey: "casino.roulette.bet.red", payout: "2×", color: "bg-red-600" },
  { type: "black", labelKey: "casino.roulette.bet.black", payout: "2×", color: "bg-metal-900" },
  { type: "green", labelKey: "casino.roulette.bet.green", payout: "36×", color: "bg-emerald-700" },
  { type: "odd", labelKey: "casino.roulette.bet.odd", payout: "2×", color: "bg-metal-300" },
  { type: "even", labelKey: "casino.roulette.bet.even", payout: "2×", color: "bg-metal-300" },
  { type: "1-18", labelKey: "casino.roulette.bet.low", payout: "2×", color: "bg-metal-300" },
  { type: "19-36", labelKey: "casino.roulette.bet.high", payout: "2×", color: "bg-metal-300" },
];

const QUICK_AMOUNTS = [500, 1000, 5000, 25000];

/* Pocket order of a single-zero wheel. Used only to draw the wheel and to settle
   it on the pocket the server has already chosen. */
const WHEEL_ORDER = [0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26];
const SECTOR = 360 / WHEEL_ORDER.length;

const POCKET_FILL: Record<"red" | "black" | "green", string> = {
  red: "#b91c1c",
  black: "#242c36",
  green: "#047857",
};

function polar(r: number, deg: number): [number, number] {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [60 + r * Math.cos(rad), 60 + r * Math.sin(rad)];
}

const WHEEL_SECTORS = WHEEL_ORDER.map((n: number, i: number) => {
  const a0 = i * SECTOR - SECTOR / 2;
  const a1 = a0 + SECTOR;
  const [x0, y0] = polar(55, a0);
  const [x1, y1] = polar(55, a1);
  const [x2, y2] = polar(32, a1);
  const [x3, y3] = polar(32, a0);
  return {
    n,
    fill: POCKET_FILL[numberColor(n)],
    d: `M${x0.toFixed(2)} ${y0.toFixed(2)} A55 55 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)} L${x2.toFixed(2)} ${y2.toFixed(2)} A32 32 0 0 0 ${x3.toFixed(2)} ${y3.toFixed(2)} Z`,
  };
});

const CHIP_CLASS: Record<"red" | "black" | "green", string> = {
  red: "bg-red-700 text-white",
  black: "bg-metal-900 text-white",
  green: "bg-emerald-700 text-white",
};

export default function RoulettePage() {
  const t = useT();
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
  // Bumped after each bet so the fairness panel shows the next nonce.
  const [fairKey, setFairKey] = useState(0);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);

      const [gameRes, walletRes, historyRes] = await Promise.all([
        supabase.from("casino_games").select("*").eq("slug", "roulette").eq("enabled", true).single(),
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
        supabase.from("casino_rounds").select("*").eq("user_id", user.id).eq("result->>game_type", "roulette").order("created_at", { ascending: false }).limit(20),
      ]);

      if (gameRes.data) {
        setGameId(gameRes.data.id);
        setMinBet(gameRes.data.min_bet_cents);
        setMaxBet(gameRes.data.max_bet_cents);
      }
      setBalance(walletRes.data?.balance_cents || 0);
      setHistory(historyRes.data || []);
    }
    load();
  }, []);

  const placeBet = useCallback(async () => {
    if (!gameId || !userId) return;
    setError("");
    setResult(null);
    const cents = Math.floor(parseFloat(betAmount)) * 100; // whole francs
    if (isNaN(cents) || cents <= 0) { setError(t("casino.common.invalidAmount")); return; }
    if (cents < minBet) { setError(t("casino.common.minBet", { amount: formatMoney(minBet) })); return; }
    if (cents > maxBet) { setError(t("casino.common.maxBet", { amount: formatMoney(maxBet) })); return; }
    if (cents > balance) { setError(t("casino.common.insufficientBalance")); return; }

    setSpinning(true);
    const supabase = createClient();
    // Outcomes come from the committed seed pair (FairnessPanel); the server
    // only validates this argument, which older clients still send.
    const clientSeed = "committed-pair";

    const { data, error: rpcError } = await supabase.rpc("play_roulette", {
      p_user_id: userId,
      p_game_id: gameId,
      p_stake_cents: cents,
      p_client_seed: clientSeed,
      p_bet_type: betType,
      p_bet_value: betType === "number" ? betNumber : 0,
    });

    if (rpcError) { setError(casinoError(t, rpcError)); setSpinning(false); return; }
    setFairKey((k: number) => k + 1);

    // Matches the 1.1s wheel-landing animation, so the wheel doesn't keep
    // spinning after it has already settled on the server's number.
    setTimeout(() => {
      setResult({ number: data.number, won: data.won, payout: data.payout });
      setSpinning(false);
    }, 1300);

    const walletRes = await supabase.from("wallets").select("balance_cents").eq("user_id", userId).single();
    if (walletRes.data) setBalance(walletRes.data.balance_cents);

    const historyRes = await supabase.from("casino_rounds").select("*").eq("user_id", userId).eq("result->>game_type", "roulette").order("created_at", { ascending: false }).limit(20);
    setHistory(historyRes.data || []);
  }, [gameId, userId, betAmount, betType, betNumber, balance, minBet, maxBet, t]);

  const resultColor = result ? numberColor(result.number) : null;

  // Settles the wheel on the pocket the server already returned (display only).
  const pocketIndex = result ? WHEEL_ORDER.indexOf(result.number) : -1;
  const landAngle = pocketIndex >= 0 ? -(pocketIndex * SECTOR) : 0;
  const wheelStyle = { "--land": `${landAngle.toFixed(3)}deg` } as CSSProperties;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-3 sm:gap-4">
        <Link
          href="/casino"
          aria-label={t("casino.common.backToCasino")}
          className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-metal-200 bg-white text-metal-600 shadow-sm transition hover:border-metal-300 hover:text-metal-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-500/20"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" /></svg>
        </Link>
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-600/15">
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z" />
          </svg>
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-xl font-semibold tracking-tight text-metal-900">{t("casino.roulette.title")}</h1>
          <p className="text-sm text-metal-500">{t("casino.roulette.subtitle")}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700 ring-1 ring-inset ring-violet-600/15">
          <span className="h-1.5 w-1.5 rounded-full bg-violet-600" aria-hidden="true" />
          {t("casino.common.provablyFair")}
        </span>
      </div>

      {!gameId ? (
        <div className="card max-w-lg"><p className="py-8 text-center text-sm text-metal-500">{t("casino.common.unavailable")}</p></div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:gap-8">
          <div className="lg:col-span-2">
            <div className="card">
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-heading text-lg font-semibold text-metal-900">{t("casino.common.placeBet")}</h2>
                <div className="rounded-full border border-metal-100 bg-metal-50 px-3 py-1.5 text-sm text-metal-500">
                  {t("common.money.balance")} <span className="ml-1 font-semibold tabular-nums text-metal-900">{formatMoney(balance)}</span>
                </div>
              </div>

              {error && <div role="alert" className={`mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 ${styles.pop}`}>{error}</div>}

              {/* Stage: wheel */}
              <div className="mb-6 flex flex-col items-center rounded-2xl border border-metal-100 bg-linear-to-b from-metal-50 to-white px-5 pb-6 pt-7">
                <div className="relative h-48 w-48" aria-hidden="true">
                  {/* Pointer */}
                  <div className="absolute left-1/2 top-0 z-20 h-0 w-0 -translate-x-1/2 border-x-[6px] border-t-[8px] border-x-transparent border-t-metal-800" />

                  {/* Rim */}
                  <div className="absolute inset-0 rounded-full bg-linear-to-b from-white to-metal-200 shadow-[0_8px_24px_-12px_rgba(27,33,40,0.45)] ring-1 ring-inset ring-metal-300/70" />

                  <svg
                    viewBox="0 0 120 120"
                    className={`absolute inset-1.5 ${spinning ? styles.wheelSpin : result ? styles.wheelLand : ""}`}
                    style={result ? wheelStyle : undefined}
                  >
                    {WHEEL_SECTORS.map((s: { n: number; fill: string; d: string }) => (
                      <path key={s.n} d={s.d} fill={s.fill} stroke="#ffffff" strokeWidth={0.6} strokeOpacity={0.55} />
                    ))}
                    <circle cx="60" cy="60" r="32" fill="none" stroke="#ffffff" strokeOpacity={0.5} strokeWidth={1.2} />
                  </svg>

                  {/* Ball */}
                  <div className={`absolute inset-0 ${spinning ? styles.ballSpin : result ? styles.ballLand : styles.ballTrack}`}>
                    <div className={`absolute left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-white shadow-[0_1px_3px_rgba(27,33,40,0.6)] ring-1 ring-metal-400/60 ${styles.ball} ${spinning ? "top-2" : "top-5"}`} />
                  </div>

                  {/* Hub */}
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="flex h-24 w-24 flex-col items-center justify-center rounded-full border border-metal-200 bg-white shadow-[0_2px_8px_-2px_rgba(27,33,40,0.25)]">
                      {spinning ? (
                        <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-metal-500">{t("casino.roulette.spinningShort")}</span>
                      ) : result && resultColor ? (
                        <>
                          <span className={`flex h-12 w-12 items-center justify-center rounded-full font-heading text-xl font-bold tabular-nums ${CHIP_CLASS[resultColor]} ${styles.pop}`}>
                            {result.number}
                          </span>
                          <span className="mt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-metal-500">{t(`casino.roulette.color.${resultColor}`)}</span>
                        </>
                      ) : (
                        <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-metal-400">{t("casino.roulette.spinIdle")}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex min-h-10 items-center justify-center text-center" aria-live="polite">
                  {spinning ? (
                    <span className="text-sm font-medium text-metal-500">{t("casino.roulette.spinningMessage")}</span>
                  ) : result ? (
                    <span
                      className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold ring-1 ring-inset ${styles.pop} ${
                        result.won ? "bg-emerald-50 text-emerald-800 ring-emerald-600/20" : "bg-red-50 text-red-700 ring-red-600/15"
                      }`}
                    >
                      {result.won
                        ? t("casino.roulette.resultWin", { number: result.number, amount: formatMoney(result.payout) })
                        : t("casino.roulette.resultLose", { number: result.number })}
                    </span>
                  ) : (
                    <span className="text-sm text-metal-500">{t("casino.roulette.idlePrompt")}</span>
                  )}
                </div>
              </div>

              <div className="space-y-6">
                <div>
                  <label htmlFor="roulette-bet" className="label">{t("casino.common.betAmount")}</label>
                  <div className="relative">
                    <input id="roulette-bet" type="number" inputMode="numeric" min="100" step="100" value={betAmount} onChange={(e) => setBetAmount(e.target.value)} className="input-field min-h-12 pr-16 tabular-nums" placeholder="0" />
                    <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-metal-500">FCFA</span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {QUICK_AMOUNTS.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setBetAmount(String(v))}
                        className={`min-h-11 cursor-pointer rounded-lg border px-3 text-sm font-medium tabular-nums transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-500/25 ${
                          betAmount === String(v)
                            ? "border-violet-300 bg-violet-50 text-violet-800"
                            : "border-metal-200 bg-white text-metal-700 hover:border-metal-300 hover:bg-metal-50"
                        }`}
                      >
                        {formatMoney(v * 100)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="label">{t("casino.roulette.betType")}</span>
                  <div role="group" aria-label={t("casino.roulette.betType")} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {BET_OPTIONS.map((opt) => {
                      const active = betType === opt.type;
                      return (
                        <button
                          key={opt.type}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setBetType(opt.type)}
                          className={`min-h-12 cursor-pointer rounded-xl border px-2 py-2 text-center text-xs transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-500/25 ${
                            active
                              ? "border-violet-300 bg-violet-50 text-metal-900 shadow-sm ring-4 ring-violet-500/10"
                              : "border-metal-200 bg-white text-metal-600 hover:border-metal-300 hover:bg-metal-50 hover:text-metal-900"
                          }`}
                        >
                          <span className="flex items-center justify-center gap-1.5">
                            <span className={`h-2.5 w-2.5 rounded-full ring-1 ring-inset ring-metal-900/10 ${opt.color}`} aria-hidden="true" />
                            <span className="font-semibold">{t(opt.labelKey)}</span>
                          </span>
                          <span className="mt-0.5 block text-[10px] text-metal-500">{opt.payout}</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      aria-pressed={betType === "number"}
                      onClick={() => setBetType("number")}
                      className={`min-h-12 cursor-pointer rounded-xl border px-2 py-2 text-center text-xs transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-500/25 ${
                        betType === "number"
                          ? "border-amber-300 bg-amber-50 text-metal-900 shadow-sm ring-4 ring-amber-500/10"
                          : "border-metal-200 bg-white text-metal-600 hover:border-metal-300 hover:bg-metal-50 hover:text-metal-900"
                      }`}
                    >
                      <span className="font-semibold">{t("casino.roulette.bet.number")}</span>
                      <span className="mt-0.5 block text-[10px] text-metal-500">36×</span>
                    </button>
                  </div>
                </div>

                {betType === "number" && (
                  <div className={styles.pop}>
                    <div className="flex items-baseline justify-between">
                      <span className="label">{t("casino.roulette.pickNumber")}</span>
                      <span className="text-sm font-semibold tabular-nums text-metal-900">{betNumber}</span>
                    </div>
                    <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-10">
                      {Array.from({ length: 37 }, (_: unknown, i: number) => i).map((n) => {
                        const c = numberColor(n);
                        const active = betNumber === n;
                        return (
                          <button
                            key={n}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setBetNumber(n)}
                            className={`aspect-square w-full cursor-pointer rounded-lg text-xs font-semibold tabular-nums transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-500/30 ${CHIP_CLASS[c]} ${
                              active ? "scale-110 ring-2 ring-amber-500 ring-offset-2 ring-offset-white" : "opacity-80 hover:scale-105 hover:opacity-100"
                            }`}
                          >
                            {n}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <button onClick={placeBet} disabled={spinning} className="btn-primary min-h-12 w-full text-base focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/25">
                  {spinning ? t("casino.roulette.spinningButton") : t("casino.roulette.spinButton")}
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="card overflow-hidden p-0!">
              <div className="border-b border-metal-100 px-5 py-4">
                <h2 className="text-sm font-semibold text-metal-900">{t("casino.roulette.recent")}</h2>
              </div>
              {history.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-metal-500">{t("casino.roulette.empty")}</p>
              ) : (
                <ul className="max-h-96 divide-y divide-metal-100 overflow-y-auto">
                  {history.map((r) => {
                    const n = r.result?.number ?? 0;
                    const c = numberColor(n);
                    return (
                      <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums ${CHIP_CLASS[c]}`}>{n}</span>
                          <div className="text-sm font-semibold tabular-nums text-metal-900">{formatMoney(r.stake_cents)}</div>
                        </div>
                        <span className={`shrink-0 text-sm font-semibold tabular-nums ${r.payout_cents > 0 ? "text-emerald-700" : "text-red-700"}`}>
                          {r.payout_cents > 0 ? `+${formatMoney(r.payout_cents)}` : `-${formatMoney(r.stake_cents)}`}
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
            <FairnessPanel userId={userId} game="roulette" refreshKey={fairKey} />
          </div>
        </div>
      )}
    </div>
  );
}
