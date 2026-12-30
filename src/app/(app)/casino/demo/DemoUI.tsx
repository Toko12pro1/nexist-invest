"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { formatMoney } from "@/lib/utils";
import { useT } from "@/i18n/LanguageProvider";
import type { CasinoGame } from "../fairness";
import stage from "../stage.module.css";
import type { CasinoMode } from "./useDemoCasino";
import { DEMO_START_CENTS } from "./wallet";
import s from "./demo.module.css";

/**
 * Top of a game console: Demo / Real money switch, and in demo the
 * "DEMO · virtual money" badge, the reset button and the odds note.
 */
export function ModeBar({
  mode,
  onMode,
  realOpen,
  locked,
  onReset,
  className = "",
}: {
  mode: CasinoMode;
  onMode: (mode: CasinoMode) => void;
  /** Real-money play is enabled for this game. */
  realOpen: boolean;
  /** A round is running: the mode and the demo balance cannot change. */
  locked: boolean;
  onReset: () => void;
  className?: string;
}) {
  const t = useT();
  const reasonId = useId();
  const lockedId = useId();
  const demo = mode === "demo";
  const [status, setStatus] = useState("");
  const timer = useRef<number | null>(null);

  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  function reset() {
    onReset();
    setStatus(t("casino.demo.resetDone", { amount: formatMoney(DEMO_START_CENTS) }));
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setStatus(""), 4000);
  }

  return (
    <div className={`${s.bar} ${className}`}>
      <div className={s.top}>
        <div role="group" aria-label={t("casino.demo.modeLabel")} className={`${stage.segmented} ${s.switch}`}>
          <button
            type="button"
            aria-pressed={demo}
            disabled={locked && !demo}
            aria-describedby={locked && !demo ? lockedId : undefined}
            onClick={() => { if (!demo) onMode("demo"); }}
            className={`${stage.segment} ${demo ? stage.segmentActive : ""} ${s.seg}`}
          >
            <span className={s.segLabel}>{t("casino.demo.demo")}</span>
          </button>
          <button
            type="button"
            aria-pressed={!demo}
            // Closed for real money: still focusable, so the reason can be read.
            aria-disabled={!realOpen || undefined}
            disabled={realOpen && locked && demo}
            aria-describedby={!realOpen ? reasonId : locked && demo ? lockedId : undefined}
            onClick={() => { if (realOpen && demo) onMode("real"); }}
            className={`${stage.segment} ${!demo ? stage.segmentActive : ""} ${s.seg} ${!realOpen ? s.segOff : ""}`}
          >
            <span className={s.segLabel}>
              {!realOpen && (
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                </svg>
              )}
              {t("casino.demo.real")}
            </span>
            {!realOpen && <span className={s.segSub} aria-hidden="true">{t("casino.demo.realSoon")}</span>}
          </button>
        </div>

        {demo && (
          <div className={s.tools}>
            <span className={s.badge}>
              <span className={s.badgeDot} aria-hidden="true" />
              <span className={s.badgeTag}>{t("casino.demo.badgeTag")}</span>
              <span aria-hidden="true">·</span>
              {t("casino.demo.badgeText")}
            </span>
            <button type="button" onClick={reset} disabled={locked} className={s.reset} aria-label={t("casino.demo.reset")} title={t("casino.demo.reset")}>
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992V4.356M2.985 14.652v4.992h4.992m-4.993-4.992l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182" />
              </svg>
              {t("casino.demo.resetShort")}
            </button>
          </div>
        )}
      </div>

      {!realOpen && <p id={reasonId} className="sr-only">{t("casino.demo.realUnavailable")}</p>}
      {locked && <p id={lockedId} className="sr-only">{t("casino.demo.locked")}</p>}
      {demo && <p className={s.note}>{t("casino.demo.note")}</p>}
      <p className="sr-only" aria-live="polite">{status}</p>
    </div>
  );
}

/** Small "Demo" marker next to a heading whose list holds demo rounds. */
export function DemoTag() {
  const t = useT();
  return (
    <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20">
      {t("casino.demo.demo")}
    </span>
  );
}

/** Label + amount for a game's balance pill: the demo balance (gold) in demo. */
export function balanceLabel(t: (key: string) => string, demo: boolean): string {
  return demo ? t("casino.demo.balance") : t("common.money.balance");
}

/**
 * Under the console in demo: how to play (dice, coin flip, roulette, wheel; Mines
 * already has its own card) and why demo rounds have no fairness proof.
 */
export function DemoInfoCard({ game, steps = true }: { game: CasinoGame; steps?: boolean }) {
  const t = useT();
  const keys = ["s1", "s2", "s3", "s4"];
  return (
    <section className="card overflow-hidden p-0!">
      {steps && (
        <div className="border-b border-metal-100 px-5 py-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-heading text-sm font-semibold text-metal-900">{t("casino.demo.infoTitle")}</h2>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20">
              {t("casino.demo.chip")}
            </span>
          </div>
          <ol className="space-y-3 text-sm leading-relaxed text-metal-600">
            {keys.map((key: string, i: number) => (
              <li key={key} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-50 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20" aria-hidden="true">{i + 1}</span>
                <span>{t(`casino.demo.steps.${game}.${key}`)}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      <div className="flex items-start gap-3 px-5 py-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20" aria-hidden="true">
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
          </svg>
        </span>
        <div className="min-w-0">
          <h3 className="font-heading text-sm font-semibold text-metal-900">{t("casino.demo.fairTitle")}</h3>
          <p className="mt-1 text-xs leading-relaxed text-metal-600">{t("casino.demo.fairBody")}</p>
        </div>
      </div>
    </section>
  );
}

/** Self-excluded players see this instead of the game, in demo and real mode alike. */
export function ExcludedNotice() {
  const t = useT();
  return (
    <div role="status" className="card max-w-xl">
      <div className="flex items-start gap-3.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-metal-50 text-metal-600 ring-1 ring-inset ring-metal-100" aria-hidden="true">
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
          </svg>
        </span>
        <div className="min-w-0">
          <p className="font-semibold text-metal-900">{t("limits.excludedTitle")}</p>
          <p className="mt-1 text-sm leading-relaxed text-metal-600">{t("common.serverError.selfExcluded")}</p>
          <Link
            href="/limits"
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-metal-200 bg-white px-4 text-sm font-semibold text-metal-800 transition-colors hover:border-emerald-600/40 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/25 motion-reduce:transition-none"
          >
            {t("limits.nav")}
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

/** Console-shaped placeholder while the game, the demo wallet and the limits load. */
export function ConsoleSkeleton({ game }: { game: CasinoGame }) {
  return (
    <div className={`${stage.console} ${s.skeleton}`} data-game={game} aria-busy="true" aria-hidden="true">
      <div className={s.skeletonGlow} />
    </div>
  );
}
