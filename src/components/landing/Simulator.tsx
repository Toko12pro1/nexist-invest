"use client";

import Link from "next/link";
import { useId, useState, type ChangeEvent, type CSSProperties, type ReactNode } from "react";
import CountUp from "@/components/motion/CountUp";
import Reveal from "@/components/motion/Reveal";
import { useT } from "@/i18n/LanguageProvider";
import { bpsToPercent, cn, formatMoney } from "@/lib/utils";
import { payoutPerCycle, type PublicMachine } from "./data";
import { Icon } from "./icons";

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** Long terms are sampled down to this many bars, so a daily machine never draws hundreds of nodes. */
const MAX_BARS = 36;
/** Cycles drawn for a machine without a fixed term (illustration only, no totals). */
const NO_TERM_PREVIEW = 12;

type Bar = { key: number; payout: number; capital: number };

function cycleText(t: Translate, days: number): string {
  return days === 1 ? t("simulator.cycleDaily") : t("simulator.cycleEvery", { days });
}

function cyclesText(t: Translate, count: number): string {
  return count === 1 ? t("simulator.cycleOne") : t("simulator.cycleOther", { count });
}

function formatCount(value: number): string {
  return String(value);
}

/**
 * A figure that tweens from its previous value whenever it changes. The first render
 * (server HTML, no JavaScript) shows the real value with no animation.
 */
function AnimatedFigure({ value, format = formatMoney }: { value: number; format?: (value: number) => string }) {
  const [track, setTrack] = useState({ value, from: value });
  if (track.value !== value) setTrack({ value, from: track.value });
  return <CountUp key={value} value={value} from={track.from} format={format} durationMs={650} className="whitespace-nowrap" />;
}

function MinusIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5" aria-hidden="true">
      <path strokeLinecap="round" d="M19.5 12h-15" />
    </svg>
  );
}

/** Cumulative cash received after each cycle; the last bar of a fixed term adds the capital. */
function buildBars(perCycle: number, invested: number, cycles: number, hasTerm: boolean): Bar[] {
  const count = Math.min(cycles, MAX_BARS);
  const bars: Bar[] = [];
  for (let j = 0; j < count; j++) {
    const cycle = Math.round(((j + 1) * cycles) / count);
    const last = j === count - 1;
    bars.push({ key: j, payout: perCycle * cycle, capital: last && hasTerm ? invested : 0 });
  }
  return bars;
}

function PayoutChart({ bars, summary, cycles }: { bars: Bar[]; summary: string; cycles: number }) {
  const t = useT();
  const top = bars.reduce((max: number, bar: Bar) => Math.max(max, bar.payout + bar.capital), 0);
  const scale = (value: number): number => (top > 0 ? Math.min(1, value / top) : 0);
  const step = Math.max(8, Math.min(30, Math.round(540 / Math.max(1, bars.length))));
  const hasCapital = bars.some((bar: Bar) => bar.capital > 0);

  return (
    <figure className="mt-8">
      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <span className="text-sm font-medium text-metal-700">{t("simulator.chartTitle")}</span>
        <span className="flex items-center gap-4 text-xs text-metal-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" aria-hidden="true" />
            {t("simulator.chartPayouts")}
          </span>
          {hasCapital && (
            <span className="inline-flex items-center gap-1.5">
              <span className="nx-bar-capital h-2.5 w-2.5 rounded-sm bg-metal-700" aria-hidden="true" />
              {t("simulator.chartCapital")}
            </span>
          )}
        </span>
      </figcaption>

      <div
        role="img"
        aria-label={summary}
        className="relative mt-4 h-40 border-b border-metal-200 sm:h-48"
        style={{ "--nx-step": `${step}ms` } as CSSProperties}
      >
        {/* Quiet guide lines at a quarter, half and three quarters of the height. */}
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between" aria-hidden="true">
          <span className="border-t border-dashed border-metal-100" />
          <span className="border-t border-dashed border-metal-100" />
          <span className="border-t border-dashed border-metal-100" />
          <span />
        </div>
        <div className="absolute inset-0 flex items-end gap-0.5 sm:gap-1" aria-hidden="true">
          {bars.map((bar: Bar, i: number) => (
            <div key={bar.key} className="relative h-full min-w-0 flex-1">
              {bar.capital > 0 && (
                <span
                  className="nx-bar nx-bar-capital absolute inset-0 rounded-t-[3px] bg-metal-700"
                  style={{ "--nx-scale": scale(bar.payout + bar.capital), "--nx-i": i } as CSSProperties}
                />
              )}
              <span
                className={cn("nx-bar absolute inset-0 rounded-t-[3px]", bar.capital > 0 ? "bg-emerald-500" : "bg-emerald-600/85")}
                style={{ "--nx-scale": scale(bar.payout), "--nx-i": i } as CSSProperties}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="mt-2 flex justify-between text-xs tabular-nums text-metal-500" aria-hidden="true">
        <span>{t("simulator.chartStart")}</span>
        <span>{t("simulator.chartEnd", { count: cycles })}</span>
      </div>
    </figure>
  );
}

function Figure({ label, children, tone = "default" }: { label: string; children: ReactNode; tone?: "default" | "accent" }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-metal-500">{label}</dt>
      <dd
        className={cn(
          "mt-1 text-lg font-semibold tabular-nums tracking-tight sm:text-xl",
          tone === "accent" ? "text-emerald-700" : "text-metal-900"
        )}
      >
        {children}
      </dd>
    </div>
  );
}

function Estimator({ machines }: { machines: PublicMachine[] }) {
  const t = useT();
  const uid = useId();
  const [machineId, setMachineId] = useState<string>(machines[0].id);
  const [quantity, setQuantity] = useState<number>(1);

  const machine = machines.find((m: PublicMachine) => m.id === machineId) ?? machines[0];
  const maxQuantity = Math.max(1, Math.floor(machine.max_per_user) || 1);
  const qty = Math.min(Math.max(1, quantity), maxQuantity);

  const term = machine.term_cycles;
  const hasTerm = term !== null;
  const invested = machine.price_cents * qty;
  // The payout RPC rounds per machine owned, so round one machine first, then multiply.
  const perCycle = payoutPerCycle(machine.price_cents, machine.rate_bps) * qty;
  const totalPayouts = hasTerm ? perCycle * term : 0;
  const chartCycles = term ?? NO_TERM_PREVIEW;
  const bars = buildBars(perCycle, invested, chartCycles, hasTerm);

  const summary = hasTerm
    ? t("simulator.chartSummary", {
        cycles: cyclesText(t, term),
        payouts: formatMoney(totalPayouts),
        capital: formatMoney(invested),
        total: formatMoney(totalPayouts + invested),
      })
    : t("simulator.noTermNote", { count: NO_TERM_PREVIEW });

  const changeQuantity = (next: number) => setQuantity(Math.min(Math.max(1, Math.round(next)), maxQuantity));
  const selectMachine = (id: string) => {
    setMachineId(id);
    const next = machines.find((m: PublicMachine) => m.id === id);
    if (next) setQuantity((q: number) => Math.min(q, Math.max(1, next.max_per_user)));
  };

  const stepButton =
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-metal-200 bg-white text-metal-800 transition-colors hover:border-metal-300 hover:bg-metal-50 active:scale-95 active:duration-75 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/25 disabled:pointer-events-none disabled:opacity-40";

  return (
    <div className="mt-12 grid gap-6 lg:mt-14 lg:grid-cols-12 lg:gap-8">
      <Reveal className="l-card p-6 sm:p-8 lg:col-span-5">
        <fieldset>
          <legend className="l-label">{t("simulator.machineLabel")}</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {machines.map((m: PublicMachine) => {
              const selected = m.id === machine.id;
              return (
                <label
                  key={m.id}
                  className={cn(
                    "inline-flex min-h-11 cursor-pointer select-none items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-colors duration-200",
                    "has-focus-visible:ring-4 has-focus-visible:ring-emerald-600/25",
                    selected
                      ? "border-emerald-700 bg-emerald-50 text-emerald-800"
                      : "border-metal-200 bg-white text-metal-700 hover:border-metal-300 hover:text-metal-900"
                  )}
                >
                  <input
                    type="radio"
                    name={`${uid}-machine`}
                    value={m.id}
                    checked={selected}
                    onChange={() => selectMachine(m.id)}
                    className="sr-only"
                  />
                  {m.category && (
                    <Icon name={m.category} className={cn("h-4 w-4", selected ? "text-emerald-700" : "text-metal-500")} />
                  )}
                  {m.name}
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="mt-5 rounded-xl bg-metal-50 p-4 text-sm ring-1 ring-metal-100">
          <p className="font-semibold tabular-nums text-metal-900">
            {t("simulator.unitPrice", { price: formatMoney(machine.price_cents) })}
          </p>
          <p className="mt-1 text-metal-600">
            {t("simulator.rate", { rate: bpsToPercent(machine.rate_bps), cycle: cycleText(t, machine.period_days) })}
          </p>
        </div>

        <div className="mt-6">
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={`${uid}-quantity`} className="l-label mb-0">
              {t("simulator.quantityLabel")}
            </label>
            <span className="text-xs text-metal-500">{t("simulator.maxHint", { count: maxQuantity })}</span>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              className={stepButton}
              aria-label={t("simulator.decrease")}
              disabled={qty <= 1}
              onClick={() => changeQuantity(qty - 1)}
            >
              <MinusIcon />
            </button>
            <output
              htmlFor={`${uid}-quantity`}
              aria-live="polite"
              className="min-w-[2.5ch] text-center text-2xl font-semibold tabular-nums text-metal-900"
            >
              {qty}
            </output>
            <button
              type="button"
              className={stepButton}
              aria-label={t("simulator.increase")}
              disabled={qty >= maxQuantity}
              onClick={() => changeQuantity(qty + 1)}
            >
              <Icon name="plus" className="h-5 w-5" />
            </button>
            <input
              id={`${uid}-quantity`}
              type="range"
              min={1}
              max={maxQuantity}
              step={1}
              value={qty}
              disabled={maxQuantity <= 1}
              onChange={(e: ChangeEvent<HTMLInputElement>) => changeQuantity(Number(e.target.value))}
              className="ml-1 h-11 min-w-0 flex-1 cursor-pointer accent-emerald-700 disabled:cursor-default disabled:opacity-40"
            />
          </div>
        </div>
      </Reveal>

      <Reveal delay={120} className="l-card p-6 sm:p-8 lg:col-span-7">
        <p className="text-sm font-medium text-metal-500">{t("simulator.totalPayouts")}</p>
        <p
          className={cn(
            "mt-1 font-semibold tabular-nums tracking-tight",
            hasTerm ? "text-3xl text-emerald-700 sm:text-4xl" : "text-2xl text-metal-500"
          )}
        >
          {hasTerm ? <AnimatedFigure value={totalPayouts} /> : t("simulator.notDefined")}
        </p>

        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-metal-100 pt-6 sm:grid-cols-4">
          <Figure label={t("simulator.invested")}>
            <AnimatedFigure value={invested} />
          </Figure>
          <Figure label={t("simulator.perCycle")} tone="accent">
            <AnimatedFigure value={perCycle} />
          </Figure>
          <Figure label={t("simulator.cycles")}>
            {hasTerm ? <AnimatedFigure value={term} format={formatCount} /> : <span className="text-base">{t("simulator.noTerm")}</span>}
          </Figure>
          <Figure label={t("simulator.capitalBack")}>
            {hasTerm ? <AnimatedFigure value={invested} /> : <span className="text-base text-metal-500">{t("simulator.notDefined")}</span>}
          </Figure>
        </dl>

        <PayoutChart bars={bars} summary={summary} cycles={chartCycles} />
        {!hasTerm && <p className="mt-3 text-xs leading-relaxed text-metal-500">{t("simulator.noTermNote", { count: NO_TERM_PREVIEW })}</p>}

        <div className="mt-6 rounded-xl bg-amber-50 p-4 ring-1 ring-amber-200">
          <p className="text-sm font-semibold text-amber-900">{t("simulator.disclaimerTitle")}</p>
          <p className="mt-1 text-sm leading-relaxed text-amber-900">{t("simulator.disclaimer")}</p>
        </div>

        <Link href="/register" className="group/cta l-btn-primary mt-6 w-full sm:w-auto">
          {t("simulator.cta")}
          <Icon name="arrowRight" className="h-4 w-4 transition-transform duration-200 group-hover/cta:translate-x-0.5" />
        </Link>
      </Reveal>
    </div>
  );
}

/** Shown while the database has no active machines yet. */
function ComingSoon() {
  const t = useT();
  const ghost = [0.18, 0.26, 0.34, 0.42, 0.5, 0.58, 0.66, 0.74, 1];

  return (
    <Reveal className="l-card mt-12 overflow-hidden p-6 sm:p-10 lg:mt-14 lg:flex lg:items-center lg:justify-between lg:gap-12">
      <div className="max-w-xl">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
          <Icon name="bolt" className="h-5 w-5" />
        </span>
        <h3 className="mt-5 text-2xl font-semibold tracking-tight text-metal-900">{t("simulator.placeholderTitle")}</h3>
        <p className="mt-3 leading-relaxed text-pretty text-metal-600">{t("simulator.placeholderText")}</p>
        <Link href="/register" className="group/cta l-btn-primary mt-6">
          {t("simulator.cta")}
          <Icon name="arrowRight" className="h-4 w-4 transition-transform duration-200 group-hover/cta:translate-x-0.5" />
        </Link>
      </div>

      {/* An empty chart: shape only, no figures. */}
      <div
        className="mt-10 flex h-32 items-end gap-1.5 border-b border-metal-200 lg:mt-0 lg:h-40 lg:w-80 lg:shrink-0"
        style={{ "--nx-step": "40ms" } as CSSProperties}
        aria-hidden="true"
      >
        {ghost.map((h: number, i: number) => (
          <div key={i} className="relative h-full flex-1">
            <span
              className={cn("nx-bar absolute inset-0 rounded-t-[3px]", i === ghost.length - 1 ? "bg-metal-300" : "bg-metal-200")}
              style={{ "--nx-scale": h, "--nx-i": i } as CSSProperties}
            />
          </div>
        ))}
      </div>
    </Reveal>
  );
}

export default function Simulator({ machines }: { machines: PublicMachine[] }) {
  const t = useT();

  return (
    <section id="simulator" aria-labelledby="simulator-title" className="scroll-mt-20 border-t border-metal-100 py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <Reveal className="max-w-2xl">
          <p className="l-eyebrow">
            <Icon name="ledger" className="h-4 w-4" />
            {t("simulator.eyebrow")}
          </p>
          <h2
            id="simulator-title"
            className="mt-4 text-3xl font-semibold tracking-tight text-balance text-metal-900 sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1]"
          >
            {t("simulator.title")}
          </h2>
          <p className="mt-5 text-base leading-relaxed text-pretty text-metal-600 sm:text-lg">{t("simulator.intro")}</p>
        </Reveal>

        {machines.length > 0 ? <Estimator machines={machines} /> : <ComingSoon />}
      </div>
    </section>
  );
}
