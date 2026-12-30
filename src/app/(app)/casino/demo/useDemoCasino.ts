"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CasinoGame } from "../fairness";
import {
  DemoError,
  drawCoinflip,
  drawDice,
  drawRoulette,
  drawWheel,
  type CoinSide,
  type CoinflipData,
  type DiceData,
  type DemoGameConfig,
  type RouletteBet,
  type RouletteData,
  type WheelData,
} from "./engine";
import {
  activeDemoMines,
  cashoutDemoMines,
  loadDemo,
  playDemoRound,
  resetDemo,
  revealDemoMine,
  startDemoMines,
  type DemoRoundRow,
  type DemoState,
} from "./wallet";

export type CasinoMode = "demo" | "real";

/** Same { data, error } pair as supabase.rpc(), so a page can call either the same way. */
export type DemoResponse<T> = { data: T; error: null } | { data: null; error: { message: string } };

function attempt<T>(run: () => T): DemoResponse<T> {
  try {
    return { data: run(), error: null };
  } catch (e: unknown) {
    return { data: null, error: { message: e instanceof Error ? e.message : String(e) } };
  }
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/**
 * Display only: a demo answer is instant, so the wheel or coin would skip its
 * wind-up. Waiting about as long as a server round trip keeps the motion the
 * same as real play (no wait with reduced motion).
 */
export function demoPause(ms = 450): Promise<void> {
  if (prefersReducedMotion()) return Promise.resolve();
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

/**
 * Demo or real money. Demo is forced while real play is closed; otherwise real
 * is the default unless the page was opened with ?mode=demo (lobby "Demo" link).
 */
export function useCasinoMode(realOpen: boolean): { mode: CasinoMode; isDemo: boolean; setMode: (mode: CasinoMode) => void } {
  const [choice, setChoice] = useState<CasinoMode | null>(null);

  useEffect(() => {
    try {
      if (new URLSearchParams(window.location.search).get("mode") === "demo") setChoice("demo");
    } catch {
      // No URL access: keep the default.
    }
  }, []);

  const setMode = useCallback((next: CasinoMode) => {
    setChoice(next);
    // Keep the choice on reload and in a shared link; other parameters stay.
    try {
      const url = new URL(window.location.href);
      if (next === "demo") url.searchParams.set("mode", "demo");
      else url.searchParams.delete("mode");
      window.history.replaceState(null, "", url.toString());
    } catch {
      // Cosmetic only.
    }
  }, []);

  const mode: CasinoMode = realOpen ? choice ?? "real" : "demo";
  return { mode, isDemo: mode === "demo", setMode };
}

type View = { balance: number; history: DemoState["history"] };

/**
 * The player's demo wallet and self-exclusion status.
 *
 * Rounds are settled and stored at once, but the balance and history the page
 * shows only move when it calls refresh(), at the point where the real page
 * re-reads the wallet: the result is never given away before the animation ends.
 */
export function useDemoCasino(userId: string) {
  const [view, setView] = useState<View | null>(null);
  const [excludedUntil, setExcludedUntil] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const excludedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    const state = loadDemo(userId);
    setView({ balance: state.balance, history: state.history });

    let cancelled = false;
    (async () => {
      // Self-exclusion blocks demo play too (0005, read like the /limits page does).
      try {
        const supabase = createClient();
        const { data } = await supabase.rpc("get_casino_limits", { p_user_id: userId });
        if (cancelled) return;
        const until = (data as { self_excluded_until?: string | null } | null)?.self_excluded_until ?? null;
        const active = until && new Date(until).getTime() > Date.now() ? until : null;
        excludedRef.current = active;
        setExcludedUntil(active);
      } catch {
        // Unreadable: real play is still refused by the server; demo stays open.
      }
      if (!cancelled) setChecked(true);
    })();
    return () => { cancelled = true; };
  }, [userId]);

  const refresh = useCallback(() => {
    if (!userId) return;
    const state = loadDemo(userId);
    setView({ balance: state.balance, history: state.history });
  }, [userId]);

  const reset = useCallback(() => {
    if (!userId) return;
    const state = resetDemo(userId);
    setView({ balance: state.balance, history: state.history });
  }, [userId]);

  const guard = useCallback(() => {
    if (!userId) throw new DemoError("Not authorized.");
    if (excludedRef.current) throw new DemoError(`You are self-excluded until ${excludedRef.current}.`);
  }, [userId]);

  const history = useCallback(
    <T = DemoRoundRow>(game: CasinoGame): T[] => ((view?.history[game] ?? []) as unknown as T[]),
    [view]
  );

  const dice = useCallback((cfg: DemoGameConfig, stakeCents: number, target: number, betOver: boolean): DemoResponse<DiceData> =>
    attempt(() => {
      guard();
      return playDemoRound(userId, "dice", cfg, stakeCents, () => drawDice(cfg, stakeCents, target, betOver));
    }), [userId, guard]);

  const coinflip = useCallback((cfg: DemoGameConfig, stakeCents: number, choice: CoinSide): DemoResponse<CoinflipData> =>
    attempt(() => {
      guard();
      return playDemoRound(userId, "coinflip", cfg, stakeCents, () => drawCoinflip(cfg, stakeCents, choice));
    }), [userId, guard]);

  const roulette = useCallback((cfg: DemoGameConfig, stakeCents: number, betType: RouletteBet, betValue: number): DemoResponse<RouletteData> =>
    attempt(() => {
      guard();
      return playDemoRound(userId, "roulette", cfg, stakeCents, () => drawRoulette(stakeCents, betType, betValue));
    }), [userId, guard]);

  const wheel = useCallback((cfg: DemoGameConfig, stakeCents: number): DemoResponse<WheelData> =>
    attempt(() => {
      guard();
      return playDemoRound(userId, "wheel", cfg, stakeCents, () => drawWheel(cfg, stakeCents));
    }), [userId, guard]);

  const minesStart = useCallback((cfg: DemoGameConfig, stakeCents: number, mineCount: number) =>
    attempt(() => {
      guard();
      return startDemoMines(userId, cfg, stakeCents, mineCount);
    }), [userId, guard]);

  const minesReveal = useCallback((roundId: string, tile: number) =>
    attempt(() => {
      guard();
      return revealDemoMine(userId, roundId, tile);
    }), [userId, guard]);

  const minesCashout = useCallback((roundId: string) =>
    attempt(() => {
      guard();
      return cashoutDemoMines(userId, roundId);
    }), [userId, guard]);

  const minesActive = useCallback(() => (userId ? activeDemoMines(userId) : null), [userId]);

  return useMemo(() => ({
    /** Demo wallet loaded and self-exclusion checked. */
    ready: !!view && checked,
    balance: view?.balance ?? 0,
    excludedUntil,
    history,
    refresh,
    reset,
    dice,
    coinflip,
    roulette,
    wheel,
    minesStart,
    minesReveal,
    minesCashout,
    minesActive,
  }), [view, checked, excludedUntil, history, refresh, reset, dice, coinflip, roulette, wheel, minesStart, minesReveal, minesCashout, minesActive]);
}
