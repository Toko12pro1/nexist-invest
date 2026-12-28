"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageProvider";
import { casinoError } from "../errors";
import FairnessPanel from "../FairnessPanel";
import { formatPercent } from "../format";
import styles from "../casino.module.css";

const QUICK_AMOUNTS = [500, 1000, 5000, 25000];

export default function CoinFlipPage() {
  const { t, locale } = useLanguage();
  const [balance, setBalance] = useState(0);
  const [userId, setUserId] = useState("");
  const [gameId, setGameId] = useState("");
  const [minBet, setMinBet] = useState(100);
  const [maxBet, setMaxBet] = useState(10000);
  const [houseEdgeBps, setHouseEdgeBps] = useState(200);
  const [betAmount, setBetAmount] = useState("");
  const [choice, setChoice] = useState<"heads" | "tails">("heads");
  const [playing, setPlaying] = useState(false);
  const [result, setResult] = useState<{ side: string; won: boolean; payout: number } | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [animating, setAnimating] = useState(false);
  // Bumped after each bet so the fairness panel shows the next nonce.
  const [fairKey, setFairKey] = useState(0);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);

      const [gameRes, walletRes, historyRes] = await Promise.all([
        supabase.from("casino_games").select("*").eq("slug", "coinflip").eq("enabled", true).single(),
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
        supabase.from("casino_rounds").select("*").eq("user_id", user.id).eq("result->>game_type", "coinflip").order("created_at", { ascending: false }).limit(20),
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
    setAnimating(true);
    const supabase = createClient();
    // Outcomes come from the committed seed pair (FairnessPanel); the server
    // only validates this argument, which older clients still send.
    const clientSeed = "committed-pair";

    const { data, error: rpcError } = await supabase.rpc("play_coinflip", {
      p_user_id: userId,
      p_game_id: gameId,
      p_stake_cents: cents,
      p_client_seed: clientSeed,
      p_choice: choice,
    });

    if (rpcError) { setError(casinoError(t, rpcError)); setPlaying(false); setAnimating(false); return; }
    setFairKey((k: number) => k + 1);

    setTimeout(() => {
      setAnimating(false);
      setResult({ side: data.side, won: data.won, payout: data.payout });
      setPlaying(false);
    }, 1200);

    const walletRes = await supabase.from("wallets").select("balance_cents").eq("user_id", userId).single();
    if (walletRes.data) setBalance(walletRes.data.balance_cents);

    const historyRes = await supabase.from("casino_rounds").select("*").eq("user_id", userId).eq("result->>game_type", "coinflip").order("created_at", { ascending: false }).limit(20);
    setHistory(historyRes.data || []);
  }, [gameId, userId, betAmount, choice, balance, minBet, maxBet, t]);

  // Same formula as play_coinflip: 2 × (1 − house edge).
  const coinMultiplier = 2 * ((10000 - houseEdgeBps) / 10000);

  // Visual state of the 3D coin: spinning while waiting, then settling on the server's side.
  const coinMotion = animating
    ? styles.coinSpin
    : result
      ? result.side === "heads" ? styles.coinLandHeads : styles.coinLandTails
      : choice === "tails" ? styles.coinShowTails : "";
  const liftMotion = animating ? styles.coinLift : result ? styles.coinDrop : "";

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-3 sm:gap-4">
        <Link
          href="/casino"
          aria-label={t("casino.common.backToCasino")}
          className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-metal-200 bg-white text-metal-600 shadow-sm transition hover:border-metal-300 hover:text-metal-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-500/25"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" /></svg>
        </Link>
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20">
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-xl font-semibold tracking-tight text-metal-900">{t("casino.coinflip.title")}</h1>
          <p className="text-sm text-metal-500">{t("casino.coinflip.subtitle")}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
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

              {/* Stage: 3D coin */}
              <div className="mb-6 flex flex-col items-center rounded-2xl border border-metal-100 bg-linear-to-b from-metal-50 to-white px-5 pb-6 pt-8">
                <div className={`${styles.coinScene} relative`} aria-hidden="true">
                  <div className={liftMotion}>
                    <div className="h-36 w-36">
                      <div className={`${styles.coin} ${coinMotion}`}>
                        <div className={`${styles.coinFace} ${styles.faceHeads}`}>
                          <span className="font-heading text-5xl font-bold leading-none text-amber-900">{t("casino.coinflip.initial.heads")}</span>
                          <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.24em] text-amber-900/80">{t("casino.coinflip.side.heads")}</span>
                        </div>
                        <div className={`${styles.coinFace} ${styles.coinBack} ${styles.faceTails}`}>
                          <span className="font-heading text-5xl font-bold leading-none text-metal-800">{t("casino.coinflip.initial.tails")}</span>
                          <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.24em] text-metal-700">{t("casino.coinflip.side.tails")}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className={`mx-auto mt-5 h-3 w-24 rounded-[50%] bg-metal-900/20 blur-[3px] ${styles.coinShadow} ${animating ? styles.coinShadowLift : ""}`} />
                </div>

                <div className="mt-5 flex min-h-10 items-center justify-center text-center" aria-live="polite">
                  {animating ? (
                    <span className="text-sm font-medium text-metal-500">{t("casino.coinflip.flipping")}</span>
                  ) : result ? (
                    <span
                      className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold ring-1 ring-inset ${styles.pop} ${
                        result.won ? "bg-emerald-50 text-emerald-800 ring-emerald-600/20" : "bg-red-50 text-red-700 ring-red-600/15"
                      }`}
                    >
                      {result.won
                        ? t("casino.coinflip.resultWin", {
                            side: t(`casino.coinflip.side.${result.side}`),
                            amount: formatMoney(result.payout),
                          })
                        : t("casino.coinflip.resultLose", { side: t(`casino.coinflip.side.${result.side}`) })}
                    </span>
                  ) : (
                    <span className="text-sm text-metal-500">{t("casino.coinflip.pickedPrefix")} <span className="font-semibold capitalize text-metal-800">{t(`casino.coinflip.side.${choice}`)}</span></span>
                  )}
                </div>
              </div>

              <div className="space-y-6">
                <div>
                  <label htmlFor="coin-bet" className="label">{t("casino.common.betAmount")}</label>
                  <div className="relative">
                    <input id="coin-bet" type="number" inputMode="numeric" min="100" step="100" value={betAmount} onChange={(e) => setBetAmount(e.target.value)} className="input-field min-h-12 pr-16 tabular-nums" placeholder="0" />
                    <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-metal-500">FCFA</span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {QUICK_AMOUNTS.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setBetAmount(String(v))}
                        className={`min-h-11 cursor-pointer rounded-lg border px-3 text-sm font-medium tabular-nums transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-500/25 ${
                          betAmount === String(v)
                            ? "border-amber-300 bg-amber-50 text-amber-900"
                            : "border-metal-200 bg-white text-metal-700 hover:border-metal-300 hover:bg-metal-50"
                        }`}
                      >
                        {formatMoney(v * 100)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="label">{t("casino.coinflip.yourPick")}</span>
                  <div role="group" aria-label={t("casino.coinflip.yourPick")} className="grid grid-cols-2 gap-3">
                    {(["heads", "tails"] as const).map((side) => {
                      const active = choice === side;
                      return (
                        <button
                          key={side}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setChoice(side)}
                          className={`flex min-h-16 cursor-pointer items-center justify-center gap-3 rounded-xl border px-4 py-3 font-heading text-base font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-500/25 ${
                            active
                              ? "border-amber-300 bg-amber-50 text-metal-900 shadow-sm ring-4 ring-amber-500/10"
                              : "border-metal-200 bg-white text-metal-600 hover:border-metal-300 hover:bg-metal-50 hover:text-metal-900"
                          }`}
                        >
                          <span
                            className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold ${side === "heads" ? `${styles.faceHeads} ${styles.coinChip} text-amber-900` : `${styles.faceTails} ${styles.coinChip} text-metal-800`}`}
                            aria-hidden="true"
                          >
                            {side === "heads" ? t("casino.coinflip.initial.heads") : t("casino.coinflip.initial.tails")}
                          </span>
                          {side === "heads" ? t("casino.coinflip.side.heads") : t("casino.coinflip.side.tails")}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-metal-100 bg-metal-100">
                  <div className="bg-metal-50 px-2 py-3 text-center"><div className="mb-1 text-xs text-metal-500">{t("casino.common.winChance")}</div><div className="text-sm font-semibold tabular-nums text-metal-900">{formatPercent(locale, 50)}</div></div>
                  <div className="bg-metal-50 px-2 py-3 text-center"><div className="mb-1 text-xs text-metal-500">{t("casino.common.potentialWin")}</div><div className="text-sm font-semibold tabular-nums text-emerald-700">{formatMoney(Math.floor((parseFloat(betAmount) || 0) * 100 * coinMultiplier))}</div></div>
                </div>

                <button
                  onClick={placeBet}
                  disabled={playing}
                  className="btn-gold min-h-12 w-full text-base focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-500/30 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {playing ? t("casino.coinflip.flipping") : t("casino.coinflip.flipButton")}
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="card overflow-hidden p-0!">
              <div className="border-b border-metal-100 px-5 py-4">
                <h2 className="text-sm font-semibold text-metal-900">{t("casino.coinflip.recent")}</h2>
              </div>
              {history.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-metal-500">{t("casino.coinflip.empty")}</p>
              ) : (
                <ul className="max-h-[36rem] divide-y divide-metal-100 overflow-y-auto">
                  {history.map((r) => {
                    const heads = r.result?.side === "heads";
                    return (
                      <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${heads ? `${styles.faceHeads} ${styles.coinChip} text-amber-900` : `${styles.faceTails} ${styles.coinChip} text-metal-800`}`}
                            aria-hidden="true"
                          >
                            {heads ? t("casino.coinflip.initial.heads") : t("casino.coinflip.initial.tails")}
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold tabular-nums text-metal-900">{formatMoney(r.stake_cents)}</div>
                            <div className="text-xs text-metal-500">{heads ? t("casino.coinflip.side.heads") : t("casino.coinflip.side.tails")}</div>
                          </div>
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
            <FairnessPanel userId={userId} game="coinflip" refreshKey={fairKey} />
          </div>
        </div>
      )}
    </div>
  );
}
