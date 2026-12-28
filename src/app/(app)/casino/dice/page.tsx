"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageProvider";
import { casinoError } from "../errors";
import FairnessPanel from "../FairnessPanel";
import { formatMultiplier, formatPercent } from "../format";
import styles from "../casino.module.css";

const QUICK_AMOUNTS = [500, 1000, 5000, 25000];

export default function DicePage() {
  const { t, locale } = useLanguage();
  const [balance, setBalance] = useState(0);
  const [userId, setUserId] = useState("");
  const [gameId, setGameId] = useState("");
  const [minBet, setMinBet] = useState(100);
  const [maxBet, setMaxBet] = useState(10000);
  const [houseEdgeBps, setHouseEdgeBps] = useState(200);
  const [betAmount, setBetAmount] = useState("");
  const [target, setTarget] = useState(50);
  const [betOver, setBetOver] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [result, setResult] = useState<{ roll: number; won: boolean; payout: number } | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [error, setError] = useState("");
  // Display only: a scrambling number shown while the server call is in flight.
  const [scramble, setScramble] = useState(50);
  // Bumped after each bet so the fairness panel shows the next nonce.
  const [fairKey, setFairKey] = useState(0);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);

      const [gameRes, walletRes, historyRes] = await Promise.all([
        supabase.from("casino_games").select("*").eq("slug", "dice").eq("enabled", true).single(),
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
        supabase.from("casino_rounds").select("*").eq("user_id", user.id).eq("result->>game_type", "dice").order("created_at", { ascending: false }).limit(20),
      ]);

      if (gameRes.data) {
        setGameId(gameRes.data.id);
        setMinBet(gameRes.data.min_bet_cents);
        setMaxBet(gameRes.data.max_bet_cents);
        setHouseEdgeBps(gameRes.data.house_edge_bps);
      }
      setBalance(walletRes.data?.balance_cents || 0);
      setHistory(historyRes.data || []);
    }
    load();
  }, []);

  useEffect(() => {
    if (!playing) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setScramble(Math.floor(Math.random() * 100) + 1), 55);
    return () => window.clearInterval(id);
  }, [playing]);

  const winChance = betOver ? 100 - target : target - 1;
  const multiplier = winChance > 0 ? (100 / winChance) * ((10000 - houseEdgeBps) / 10000) : 0;

  const placeBet = useCallback(async () => {
    if (!gameId || !userId) return;
    setError("");
    setResult(null);
    const cents = Math.floor(parseFloat(betAmount)) * 100; // whole francs
    if (isNaN(cents) || cents <= 0) { setError(t("casino.common.invalidAmount")); return; }
    if (cents < minBet) { setError(t("casino.common.minBet", { amount: formatMoney(minBet) })); return; }
    if (cents > maxBet) { setError(t("casino.common.maxBet", { amount: formatMoney(maxBet) })); return; }
    if (cents > balance) { setError(t("casino.common.insufficientBalance")); return; }

    setPlaying(true);
    const supabase = createClient();
    // Outcomes come from the committed seed pair (FairnessPanel); the server
    // only validates this argument, which older clients still send.
    const clientSeed = "committed-pair";

    const { data, error: rpcError } = await supabase.rpc("play_dice", {
      p_user_id: userId,
      p_game_id: gameId,
      p_stake_cents: cents,
      p_client_seed: clientSeed,
      p_target: target,
      p_bet_over: betOver,
    });

    if (rpcError) { setError(casinoError(t, rpcError)); setPlaying(false); return; }

    setResult({ roll: data.roll, won: data.won, payout: data.payout });
    setPlaying(false);
    setFairKey((k: number) => k + 1);

    const walletRes = await supabase.from("wallets").select("balance_cents").eq("user_id", userId).single();
    if (walletRes.data) setBalance(walletRes.data.balance_cents);

    const historyRes = await supabase.from("casino_rounds").select("*").eq("user_id", userId).eq("result->>game_type", "dice").order("created_at", { ascending: false }).limit(20);
    setHistory(historyRes.data || []);
  }, [gameId, userId, betAmount, target, betOver, balance, minBet, maxBet, t]);

  // Visual track: where the winning zone sits and where the marker points.
  const zoneLeft = betOver ? target : 0;
  const zoneWidth = betOver ? 100 - target : target;
  const markerRaw = playing ? scramble : result ? Number(result.roll) : null;
  const markerPos = markerRaw === null || isNaN(markerRaw) ? null : Math.min(100, Math.max(0, markerRaw));

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-3 sm:gap-4">
        <Link
          href="/casino"
          aria-label={t("casino.common.backToCasino")}
          className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-metal-200 bg-white text-metal-600 shadow-sm transition hover:border-metal-300 hover:text-metal-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/20"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" /></svg>
        </Link>
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/15">
          <svg className={`h-6 w-6 ${playing ? styles.dieShake : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 7.5l-9-5.25L3 7.5m18 0l-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9" />
          </svg>
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-xl font-semibold tracking-tight text-metal-900">{t("casino.dice.title")}</h1>
          <p className="text-sm text-metal-500">{t("casino.dice.subtitle")}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/15">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-hidden="true" />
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

              {/* Stage */}
              <div className="mb-6 rounded-2xl border border-metal-100 bg-linear-to-b from-metal-50 to-white px-5 pb-6 pt-7 sm:px-8">
                <div className="flex flex-col items-center text-center" aria-live="polite">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-metal-500">
                    {playing
                      ? t("casino.dice.rolling")
                      : result
                        ? t("casino.dice.youRolled")
                        : t(betOver ? "casino.dice.promptOver" : "casino.dice.promptUnder", { target })}
                  </div>
                  <div className="mt-1 flex h-20 items-center justify-center font-heading text-6xl font-semibold tabular-nums tracking-tight">
                    {playing ? (
                      <span className="text-metal-400" aria-hidden="true">{scramble}</span>
                    ) : result ? (
                      <span className={`${styles.rollLand} ${result.won ? "text-emerald-700" : "text-red-700"}`}>{result.roll}</span>
                    ) : (
                      <span className="text-metal-200" aria-hidden="true">00</span>
                    )}
                  </div>
                  {result && !playing && (
                    <div
                      className={`mt-2 inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 ring-inset ${styles.pop} ${
                        result.won ? "bg-emerald-50 text-emerald-800 ring-emerald-600/20" : "bg-red-50 text-red-700 ring-red-600/15"
                      }`}
                    >
                      {result.won ? t("casino.dice.win", { amount: formatMoney(result.payout) }) : t("casino.dice.lose")}
                    </div>
                  )}
                </div>

                {/* Track */}
                <div className="relative mt-11" aria-hidden="true">
                  <div className="relative h-2.5 overflow-hidden rounded-full bg-red-100">
                    <div
                      className="absolute inset-y-0 bg-emerald-500 transition-all duration-300"
                      style={{ left: `${zoneLeft}%`, width: `${zoneWidth}%` }}
                    />
                  </div>
                  <div className="absolute -top-1 h-4.5 w-0.5 -translate-x-1/2 rounded-full bg-metal-900/70 transition-all duration-300" style={{ left: `${target}%` }} />
                  {markerPos !== null && (
                    <div
                      className={`absolute -top-9 -translate-x-1/2 ${playing ? styles.markerLive : styles.marker}`}
                      style={{ left: `${markerPos}%` }}
                    >
                      <div
                        className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white shadow-sm ${
                          playing ? "bg-metal-700" : result?.won ? "bg-emerald-700" : "bg-red-700"
                        }`}
                      >
                        {playing ? scramble : result?.roll}
                      </div>
                      <div
                        className={`mx-auto h-0 w-0 border-x-4 border-t-4 border-x-transparent ${
                          playing ? "border-t-metal-700" : result?.won ? "border-t-emerald-700" : "border-t-red-700"
                        }`}
                      />
                    </div>
                  )}
                  <div className="mt-2 flex justify-between text-[11px] font-medium tabular-nums text-metal-500"><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div>
                </div>
              </div>

              <div className="space-y-6">
                <div>
                  <label htmlFor="dice-bet" className="label">{t("casino.common.betAmount")}</label>
                  <div className="relative">
                    <input id="dice-bet" type="number" inputMode="numeric" min="100" step="100" value={betAmount} onChange={(e) => setBetAmount(e.target.value)} className="input-field min-h-12 pr-16 tabular-nums" placeholder="0" />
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
                    <label htmlFor="dice-target" className="label">{t(betOver ? "casino.dice.rollOver" : "casino.dice.rollUnder")}</label>
                    <span className="font-heading text-lg font-semibold tabular-nums text-metal-900">{target}</span>
                  </div>
                  <input id="dice-target" type="range" min="2" max="98" value={target} onChange={(e) => setTarget(Number(e.target.value))} className="h-11 w-full cursor-pointer accent-emerald-700" />
                  <div className="flex justify-between text-xs text-metal-500"><span>2</span><span>50</span><span>98</span></div>
                </div>

                <div role="group" aria-label={t("casino.dice.direction")} className="grid grid-cols-2 gap-1 rounded-xl bg-metal-100 p-1">
                  <button
                    type="button"
                    aria-pressed={betOver}
                    onClick={() => setBetOver(true)}
                    className={`min-h-11 cursor-pointer rounded-lg text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40 ${betOver ? "bg-white text-emerald-800 shadow-sm ring-1 ring-emerald-600/15" : "text-metal-600 hover:text-metal-900"}`}
                  >
                    {t("casino.dice.rollOver")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={!betOver}
                    onClick={() => setBetOver(false)}
                    className={`min-h-11 cursor-pointer rounded-lg text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40 ${!betOver ? "bg-white text-emerald-800 shadow-sm ring-1 ring-emerald-600/15" : "text-metal-600 hover:text-metal-900"}`}
                  >
                    {t("casino.dice.rollUnder")}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-metal-100 bg-metal-100">
                  <div className="bg-metal-50 px-2 py-3 text-center"><div className="mb-1 text-xs text-metal-500">{t("casino.common.winChance")}</div><div className="text-sm font-semibold tabular-nums text-metal-900">{formatPercent(locale, winChance)}</div></div>
                  <div className="bg-metal-50 px-2 py-3 text-center"><div className="mb-1 text-xs text-metal-500">{t("casino.common.multiplier")}</div><div className="text-sm font-semibold tabular-nums text-amber-700">{formatMultiplier(locale, multiplier, 4)}</div></div>
                  <div className="bg-metal-50 px-2 py-3 text-center"><div className="mb-1 text-xs text-metal-500">{t("casino.common.potentialWin")}</div><div className="text-sm font-semibold tabular-nums text-emerald-700">{formatMoney(Math.floor((parseFloat(betAmount) || 0) * 100 * multiplier))}</div></div>
                </div>

                <button onClick={placeBet} disabled={playing} className="btn-primary min-h-12 w-full text-base focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/25">
                  {playing ? t("casino.dice.rollingButton") : t("casino.dice.rollButton")}
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="card overflow-hidden p-0!">
              <div className="flex items-center justify-between border-b border-metal-100 px-5 py-4">
                <h2 className="text-sm font-semibold text-metal-900">{t("casino.dice.recent")}</h2>
              </div>
              {history.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-metal-500">{t("casino.dice.empty")}</p>
              ) : (
                <ul className="max-h-[36rem] divide-y divide-metal-100 overflow-y-auto">
                  {history.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${r.payout_cents > 0 ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`} aria-hidden="true">
                          {r.payout_cents > 0 ? (
                            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}><path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" /></svg>
                          ) : (
                            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}><path strokeLinecap="round" strokeLinejoin="round" d="M19.5 12h-15" /></svg>
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold tabular-nums text-metal-900">{formatMoney(r.stake_cents)}</div>
                          <div className="text-xs text-metal-500">{t("casino.dice.rollLabel", { value: r.result?.roll || "—" })}</div>
                        </div>
                      </div>
                      <span className={`shrink-0 text-sm font-semibold tabular-nums ${r.payout_cents > 0 ? "text-emerald-700" : "text-red-700"}`}>
                        {r.payout_cents > 0 ? `+${formatMoney(r.payout_cents)}` : `-${formatMoney(r.stake_cents)}`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <FairnessPanel userId={userId} game="dice" refreshKey={fairKey} />
          </div>
        </div>
      )}
    </div>
  );
}
