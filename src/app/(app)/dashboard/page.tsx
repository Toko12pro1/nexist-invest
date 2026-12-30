"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatDate, formatMoney } from "@/lib/utils";
import NexisLogo from "@/components/brand/NexisLogo";
import CountUp from "@/components/motion/CountUp";
import Reveal from "@/components/motion/Reveal";
import { useT } from "@/i18n/LanguageProvider";
import { categoryOf, categoryVars, toneVars, type MachineCategory, type Tone } from "@/lib/machine-visuals";
import { CategoryEmblem } from "@/components/machines/MachineArt";
import PromoCarousel from "@/components/home/PromoCarousel";
import { useHomeSlides } from "@/components/home/HomeSlides";
import { useFlyerSlides } from "@/components/flyers/useFlyers";
import v from "@/components/machines/visuals.module.css";
import d from "./dashboard.module.css";

/** An active machine, for the portfolio list (the user's own rows, RLS). */
interface ActiveMachine {
  id: string;
  name: string | null;
  category: MachineCategory | null;
  paid: number;
  term: number;
  nextPayoutAt: string | null;
}

interface DashboardData {
  balance: number;
  totalEarned: number;
  activeMachines: number;
  /** Machines the user has ever bought, in any status: hides the "Get started" guide for good. */
  ownedMachines: number;
  pendingWithdrawals: number;
  /** Sum of price_paid_cents over active machines (cents). */
  investedActive: number;
  /** Sum of machine_payout ledger entries (cents): the per-cycle returns, not returned capital. */
  payoutsReceived: number;
  /** Earliest next_payout_at among active machines, or null when none is scheduled. */
  nextPayoutAt: string | null;
  activeList: ActiveMachine[];
  announcements: { id: string; title: string; body: string; publish_at: string }[];
  recentLedger: { id: number; amount_cents: number; entry_type: string; created_at: string }[];
}

type ActiveRow = {
  id: string;
  price_paid_cents: number;
  next_payout_at: string | null;
  cycles_paid: number | null;
  term_cycles: number | null;
  machines: { name: string | null; category: string | null } | null;
};

function Icon({ d: path, className = "w-5 h-5" }: { d: string; className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={path} />
    </svg>
  );
}

const ICONS = {
  trend: "M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941",
  cpu: "M8.25 3v1.5M4.5 8.25H3m18 0h-1.5M4.5 12H3m18 0h-1.5m-15 3.75H3m18 0h-1.5M8.25 19.5V21M12 3v1.5m0 15V21m3.75-18v1.5m0 15V21m-9-1.5h10.5a2.25 2.25 0 002.25-2.25V6.75a2.25 2.25 0 00-2.25-2.25H6.75A2.25 2.25 0 004.5 6.75v10.5a2.25 2.25 0 002.25 2.25z",
  clock: "M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z",
  calendar: "M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5",
  plus: "M12 4.5v15m7.5-7.5h-15",
  play: "M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.985V5.653z",
  down: "M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3",
  arrowIn: "M19.5 4.5l-15 15m0 0h11.25m-11.25 0V8.25",
  arrowOut: "M4.5 19.5l15-15m0 0H8.25m11.25 0v11.25",
  chevron: "M8.25 4.5l7.5 7.5-7.5 7.5",
  check: "M4.5 12.75l6 6 9-13.5",
  checkCircle: "M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  dice: "M21 7.5l-9-5.25L3 7.5m18 0l-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9",
  gift: "M21 11.25v8.25a1.5 1.5 0 01-1.5 1.5H5.25a1.5 1.5 0 01-1.5-1.5v-8.25M12 4.875A2.625 2.625 0 109.375 7.5H12m0-2.625V7.5m0-2.625A2.625 2.625 0 1114.625 7.5H12m0 0V21m-8.625-9.75h18c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125h-18c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z",
  wrench: "M11.42 15.17L17.25 21A2.652 2.652 0 0021 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.317-.384.74-.626 1.208-.766M11.42 15.17l-4.655 5.653a2.548 2.548 0 11-3.586-3.586l6.837-5.63m5.108-.233c.55-.164 1.163-.188 1.743-.14a4.5 4.5 0 004.486-6.336l-3.276 3.277a3.004 3.004 0 01-2.25-2.25l3.276-3.276a4.5 4.5 0 00-6.336 4.486c.091 1.076-.071 2.264-.904 2.95l-.102.085m-1.745 1.437L5.909 7.5H4.5L2.25 3.75l1.5-1.5L7.5 4.5v1.409l4.26 4.26m-1.745 1.437l1.745-1.437",
  wallet: "M21 12a2.25 2.25 0 00-2.25-2.25H15a3 3 0 110-6h5.25A2.25 2.25 0 0121 6v6zm0 0v6a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 18V6a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 6m-19.5 6h19.5",
  megaphone: "M10.34 15.84c-.688-.06-1.386-.09-2.09-.09H7.5a4.5 4.5 0 110-9h.75c.704 0 1.402-.03 2.09-.09m0 9.18c.253.962.584 1.892.985 2.783.247.55.06 1.21-.463 1.511l-.657.38c-.551.318-1.26.117-1.527-.461a20.845 20.845 0 01-1.44-4.282m3.102.069a18.03 18.03 0 01-.59-4.59c0-1.586.205-3.124.59-4.59m0 9.18a23.848 23.848 0 018.835 2.535M10.34 6.66a23.847 23.847 0 008.835-2.535m0 0A23.74 23.74 0 0018.795 3m.38 1.125a23.91 23.91 0 011.014 5.395m-1.014 8.855c-.118.38-.245.754-.38 1.125m.38-1.125a23.91 23.91 0 001.014-5.395m0-3.46c.495.413.811 1.035.811 1.73 0 .695-.316 1.317-.811 1.73m0-3.46a24.347 24.347 0 010 3.46",
};

/** Colour and icon per `ledger_entries.entry_type`, so the activity list reads at a glance. */
const ENTRY_STYLE: Record<string, { tone: Tone; icon: string }> = {
  deposit: { tone: "emerald", icon: ICONS.arrowIn },
  withdrawal: { tone: "sky", icon: ICONS.arrowOut },
  withdrawal_fee: { tone: "sky", icon: ICONS.arrowOut },
  withdrawal_refund: { tone: "sky", icon: ICONS.arrowIn },
  machine_purchase: { tone: "indigo", icon: ICONS.cpu },
  machine_payout: { tone: "amber", icon: ICONS.trend },
  machine_capital_return: { tone: "indigo", icon: ICONS.arrowIn },
  video_reward: { tone: "rose", icon: ICONS.play },
  task_reward: { tone: "violet", icon: ICONS.checkCircle },
  casino_stake: { tone: "violet", icon: ICONS.dice },
  casino_win: { tone: "violet", icon: ICONS.dice },
  promo_bonus: { tone: "amber", icon: ICONS.gift },
  referral_reward: { tone: "amber", icon: ICONS.gift },
  casino_cashback: { tone: "violet", icon: ICONS.gift },
  admin_adjustment: { tone: "slate", icon: ICONS.wrench },
};

function entryStyle(type: string, positive: boolean): { tone: Tone; icon: string } {
  return ENTRY_STYLE[type] ?? { tone: "slate", icon: positive ? ICONS.arrowIn : ICONS.arrowOut };
}

/**
 * Translated name for a `ledger_entries.entry_type`. An unknown type (added to
 * the database before the dictionary) falls back to its prettified raw value.
 */
function entryLabel(t: (key: string) => string, type: string): string {
  const key = `app.ledger.${type}`;
  const label = t(key);
  if (label !== key) return label;
  return type.replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase());
}

/** Gradient tile with a white icon, in one of the shared tones. */
function ToneTile({ tone, icon, className = "h-10 w-10 rounded-xl", iconClassName = "h-5 w-5" }: { tone: Tone; icon: string; className?: string; iconClassName?: string }) {
  return (
    <span aria-hidden="true" className={`${v.emblem} ${className}`} style={toneVars(tone)}>
      <Icon d={icon} className={iconClassName} />
    </span>
  );
}

function SectionTitle({ children, action, id }: { children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 mb-4">
      <h2 id={id} className="text-sm font-semibold text-metal-900">{children}</h2>
      {action}
    </div>
  );
}

/** Stagger index for a list item that arrives with data (see .nx-stagger in globals.css). */
const staggerStyle = (i: number): CSSProperties => ({ "--nx-i": Math.min(i, 8) }) as CSSProperties;

function Bone({ className }: { className: string }) {
  return <span aria-hidden="true" className={`nx-skeleton block ${className}`} />;
}

/**
 * Balance hero beside the stats on desktop; stacked on phones and tablets, where the
 * stats become a compact 2-column grid (the money tile spans both columns).
 */
const TOP_GRID = "grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,3fr)]";
const STAT_GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4";
const STAT_TILE_PAD = "p-3.5 sm:p-4 lg:p-5";

/** Same shapes as the loaded dashboard, so nothing jumps when the data arrives. */
function DashboardSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" className={`${TOP_GRID} mb-6`}>
      <span className="sr-only">{label}</span>
      <div className="rounded-2xl bg-metal-100 p-5 sm:p-6">
        <Bone className="h-3 w-28 rounded-full bg-metal-200" />
        <Bone className="mt-4 h-8 w-40 rounded-lg bg-metal-200" />
        <Bone className="mt-5 h-3 w-20 rounded-full bg-metal-200" />
      </div>
      <div className={STAT_GRID}>
        {[0, 1, 2].map((i: number) => (
          <div
            key={i}
            className={`card flex !p-3.5 sm:!p-4 lg:!p-5 ${
              i === 0 ? "col-span-2 flex-row items-center gap-3 sm:col-span-1 sm:flex-col sm:items-stretch sm:gap-0" : "flex-col"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <Bone className="h-10 w-10 rounded-xl" />
            </div>
            <Bone className={`h-3 w-20 rounded-full sm:mt-3 ${i === 0 ? "" : "mt-3"}`} />
            <Bone className="mt-2 h-6 w-24 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}

function ActivitySkeleton() {
  return (
    <div aria-hidden="true">
      {[0, 1, 2, 3].map((i: number) => (
        <div key={i} className="flex items-center justify-between gap-4 py-3 border-b border-metal-100 last:border-0">
          <div className="flex items-center gap-3">
            <Bone className="h-9 w-9 rounded-full" />
            <div>
              <Bone className="h-3.5 w-28 rounded-full" />
              <Bone className="mt-2 h-3 w-20 rounded-full" />
            </div>
          </div>
          <Bone className="h-3.5 w-20 rounded-full" />
        </div>
      ))}
    </div>
  );
}

function PortfolioSkeleton() {
  return (
    <div className="card mb-6" aria-hidden="true">
      <div className="flex items-center justify-between gap-4 mb-5">
        <Bone className="h-3.5 w-36 rounded-full" />
        <Bone className="h-3 w-20 rounded-full" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[0, 1, 2].map((i: number) => (
          <div key={i} className="rounded-xl bg-metal-50 p-4">
            <Bone className="h-3 w-28 rounded-full" />
            <Bone className="mt-3 h-6 w-32 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** One active machine: its sector emblem, cycle progress in the sector colour, next payout. */
function ActiveMachineRow({ m, index }: { m: ActiveMachine; index: number }) {
  const t = useT();
  const term = Math.max(1, m.term);
  const paid = Math.min(m.paid, term);
  const progress = Math.round((paid / term) * 100);
  const label = t("app.machines.cycleOf", { current: paid, total: term });
  return (
    <li className="nx-stagger flex items-center gap-3 py-3" style={{ ...staggerStyle(index + 2), ...categoryVars(m.category) }}>
      <CategoryEmblem category={m.category} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="truncate text-sm font-semibold text-metal-900">{m.name || t("app.machines.unnamed")}</p>
          <span className={`shrink-0 text-xs font-semibold tabular-nums ${v.ink}`}>{progress}%</span>
        </div>
        <div className={`mt-1.5 ${v.track} !h-1.5`} role="progressbar" aria-valuemin={0} aria-valuemax={term} aria-valuenow={paid} aria-label={label}>
          <div className={`${v.fill} animate-nx-grow-x`} style={{ width: `${progress}%`, animationDelay: `${250 + Math.min(index, 5) * 70}ms` }} />
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-3 text-xs text-metal-500">
          <span>{label}</span>
          {m.nextPayoutAt && (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <Icon d={ICONS.calendar} className="h-3.5 w-3.5" />
              {formatDate(m.nextPayoutAt)}
            </span>
          )}
        </div>
      </div>
    </li>
  );
}

/**
 * Capital in active machines, machine payouts received so far and the next payout
 * date, then the active machines themselves in their sector colours. Figures come
 * from the user's own rows (RLS); nothing here writes money.
 */
function PortfolioCard({ data }: { data: DashboardData }) {
  const t = useT();
  const empty = data.activeMachines === 0 && data.payoutsReceived === 0;

  if (empty) {
    return (
      <Reveal className="mb-6">
        <div className="card flex flex-col sm:flex-row sm:items-center gap-4">
          <ToneTile tone="indigo" icon={ICONS.cpu} className="h-11 w-11 rounded-xl" />
          <div className="flex-1 min-w-0">
            <h2 className="text-sm font-semibold text-metal-900">{t("app.dashboard.portfolioEmptyTitle")}</h2>
            <p className="text-sm text-metal-500 mt-0.5">{t("app.dashboard.portfolioEmptyBody")}</p>
          </div>
          <Link href="/machines" className="btn-primary text-sm !py-2.5 !px-5 text-center shrink-0">
            {t("app.dashboard.portfolioEmptyCta")}
          </Link>
        </div>
      </Reveal>
    );
  }

  const figures: { label: string; icon: string; tone: Tone; value: ReactNode }[] = [
    {
      label: t("app.dashboard.portfolioInvested"),
      icon: ICONS.cpu,
      tone: "indigo",
      value: <CountUp value={data.investedActive} format={formatMoney} onceKey="dashboard-invested" delayMs={250} durationMs={1000} />,
    },
    {
      label: t("app.dashboard.portfolioPayouts"),
      icon: ICONS.trend,
      tone: "emerald",
      value: <CountUp value={data.payoutsReceived} format={formatMoney} onceKey="dashboard-payouts" delayMs={350} durationMs={1000} />,
    },
    {
      label: t("app.dashboard.portfolioNextPayout"),
      icon: ICONS.calendar,
      tone: "amber",
      value: data.nextPayoutAt ? (
        formatDate(data.nextPayoutAt)
      ) : (
        <span className="text-base font-medium text-metal-500">{t("app.dashboard.portfolioNoPayout")}</span>
      ),
    },
  ];

  const shown = data.activeList.slice(0, 4);
  const more = data.activeList.length - shown.length;

  return (
    <Reveal className="mb-6">
      <section className="card" aria-labelledby="portfolio-title">
        <SectionTitle
          id="portfolio-title"
          action={
            <Link href="/machines" className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800">
              {t("app.dashboard.portfolioSeeMachines")}
              <Icon d={ICONS.chevron} className="w-3.5 h-3.5" />
            </Link>
          }
        >
          {t("app.dashboard.portfolioTitle")}
        </SectionTitle>
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {figures.map((f, i) => (
            <div key={f.label} className={`nx-stagger flex items-center gap-3 rounded-xl p-3.5 sm:p-4 ${v.tint}`} style={{ ...staggerStyle(i + 1), ...toneVars(f.tone) }}>
              <ToneTile tone={f.tone} icon={f.icon} className="h-10 w-10 rounded-xl" />
              <div className="min-w-0">
                <dt className="text-xs font-medium leading-snug text-metal-600">{f.label}</dt>
                <dd className="mt-0.5 text-lg font-semibold tracking-tight tabular-nums text-metal-900 break-words sm:text-xl">{f.value}</dd>
              </div>
            </div>
          ))}
        </dl>

        {shown.length > 0 && (
          <div className="mt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-metal-500">{t("app.dashboard.activeMachines")}</h3>
            <ul className="mt-1 divide-y divide-metal-100">
              {shown.map((m: ActiveMachine, i: number) => (
                <ActiveMachineRow key={m.id} m={m} index={i} />
              ))}
            </ul>
            {more > 0 && (
              <Link href="/machines" className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-emerald-700 hover:text-emerald-800">
                {t("invest.dashboard.moreMachines", { count: more })}
                <Icon d={ICONS.chevron} className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        )}

        <p className="mt-4 text-xs leading-relaxed text-metal-500">{t("app.dashboard.portfolioRisk")}</p>
      </section>
    </Reveal>
  );
}

type GuideStep = { title: string; body: string; href?: string; done: boolean; tone: Tone; icon: string };

/**
 * First-run guide, shown until the user owns a machine. Steps tick off as they are
 * reached (a balance means the deposit is done), so it doubles as progress.
 */
function GetStartedCard({ hasBalance, hasMachine }: { hasBalance: boolean; hasMachine: boolean }) {
  const t = useT();
  const steps: GuideStep[] = [
    { title: t("app.dashboard.guideStep1Title"), body: t("app.dashboard.guideStep1Body"), href: "/deposit", done: hasBalance || hasMachine, tone: "emerald", icon: ICONS.wallet },
    { title: t("app.dashboard.guideStep2Title"), body: t("app.dashboard.guideStep2Body"), href: "/machines", done: hasMachine, tone: "indigo", icon: ICONS.cpu },
    { title: t("app.dashboard.guideStep3Title"), body: t("app.dashboard.guideStep3Body"), done: false, tone: "amber", icon: ICONS.trend },
  ];
  const doneCount = steps.filter((s: GuideStep) => s.done).length;
  const currentIndex = steps.findIndex((s: GuideStep) => !s.done);
  const needsDeposit = !steps[0].done;
  const primary = needsDeposit
    ? { href: "/deposit", label: t("app.dashboard.guideCtaDeposit") }
    : { href: "/machines", label: t("app.dashboard.guideCtaChoose") };
  const secondary = needsDeposit
    ? { href: "/machines", label: t("app.dashboard.guideCtaMachines") }
    : { href: "/deposit", label: t("app.dashboard.guideCtaDepositMore") };

  return (
    <section aria-labelledby="guide-title" className="card relative overflow-hidden !p-5 sm:!p-6">
      <span aria-hidden="true" className={`absolute inset-x-0 top-0 ${v.spectrum}`} />
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-700">{t("app.dashboard.guideEyebrow")}</p>
        <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold tabular-nums text-emerald-800 ring-1 ring-emerald-600/15">
          {t("app.dashboard.guideProgress", { done: doneCount, total: steps.length })}
        </span>
      </div>
      <h2 id="guide-title" className="mt-1.5 text-base font-semibold leading-snug text-metal-900 sm:mt-1 sm:text-lg">
        {t("app.dashboard.guideTitle")}
      </h2>

      {/* Segmented progress: one bar per step, filled in the step's colour once it is done. */}
      <div aria-hidden="true" className="mt-3 grid grid-cols-3 gap-1.5">
        {steps.map((s: GuideStep, i: number) => (
          <span key={s.title} className={`${v.track} !h-1.5`} style={toneVars(s.tone)}>
            {s.done && <span className={`block ${v.fill} animate-nx-grow-x`} style={{ animationDelay: `${200 + i * 120}ms` }} />}
          </span>
        ))}
      </div>

      <ol className="mt-4 grid gap-2.5 sm:mt-5 sm:grid-cols-3 sm:gap-3">
        {steps.map((s: GuideStep, i: number) => {
          const current = i === currentIndex;
          const tone = current ? v.tint : s.done ? "bg-white ring-1 ring-metal-100" : "bg-metal-50 ring-1 ring-metal-100";
          const inner = (
            <>
              <span className="relative mt-0.5 shrink-0 sm:mt-0">
                <ToneTile tone={s.done ? "emerald" : s.tone} icon={s.done ? ICONS.check : s.icon} className={`h-10 w-10 rounded-xl ${!s.done && !current ? "opacity-80" : ""}`} />
                <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-white text-[10px] font-bold tabular-nums text-metal-700 shadow-sm ring-1 ring-metal-200">
                  {i + 1}
                </span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className={`text-sm font-semibold ${s.done ? "text-metal-600" : "text-metal-900"}`}>{s.title}</span>
                  {s.done && (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-600/15">
                      {t("app.dashboard.guideDone")}
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block text-xs leading-snug text-metal-500 sm:leading-relaxed">{s.body}</span>
              </span>
              {s.href && (
                <Icon
                  d={ICONS.chevron}
                  className="mt-3 h-4 w-4 shrink-0 text-metal-400 transition-colors group-hover:text-metal-700 sm:absolute sm:right-3 sm:top-3.5 sm:mt-0"
                />
              )}
            </>
          );
          const box = `relative flex h-full items-start gap-3 rounded-xl px-3 py-3 sm:flex-col sm:gap-3 sm:p-4 ${tone}`;
          return (
            <li key={s.title} aria-current={current ? "step" : undefined} className="nx-stagger" style={{ ...staggerStyle(i + 1), ...toneVars(s.tone) }}>
              {s.href ? (
                <Link
                  href={s.href}
                  className={`group ${box} ${v.washHover} transition duration-200 ease-out`}
                >
                  {inner}
                </Link>
              ) : (
                <div className={box}>{inner}</div>
              )}
            </li>
          );
        })}
      </ol>

      <div className="mt-4 grid gap-2.5 sm:mt-5 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
        <Link href={primary.href} className="btn-primary text-sm !py-2.5 !px-5">
          {primary.label}
          <Icon d={ICONS.chevron} className="h-4 w-4" />
        </Link>
        <Link href={secondary.href} className="btn-secondary text-sm !py-2.5 !px-5">
          {secondary.label}
        </Link>
      </div>

      <p className="mt-4 border-t border-metal-100 pt-3.5 text-xs leading-relaxed text-metal-500">
        {t("common.risk")}{" "}
        <Link href="/legal/risks" className="font-semibold text-metal-700 underline underline-offset-2 hover:text-emerald-800">
          {t("app.dashboard.guideRiskLink")}
        </Link>
      </p>
    </section>
  );
}

type StatCard = { label: string; value: string; href: string; hint: string; icon: string; tone: Tone };

/**
 * Compact secondary figure: tinted icon tile, label, value. The `wide` tile spans both
 * phone columns, so there it lays out as one row instead.
 */
function StatTile({ s, wide = false }: { s: StatCard; wide?: boolean }) {
  return (
    <Link
      href={s.href}
      className={`nx-lift group flex h-full rounded-2xl ${v.wash} ${v.washHover} ${STAT_TILE_PAD} ${
        wide ? "flex-row items-center gap-3 sm:flex-col sm:items-stretch sm:gap-0" : "flex-col"
      }`}
      style={toneVars(s.tone)}
    >
      <div className={wide ? "flex items-center justify-between gap-2 sm:items-start" : "flex items-start justify-between gap-2"}>
        <ToneTile tone={s.tone} icon={s.icon} className="h-9 w-9 rounded-xl lg:h-10 lg:w-10" iconClassName="h-4.5 w-4.5" />
        <Icon d={ICONS.chevron} className={`h-4 w-4 text-metal-300 transition-colors group-hover:text-metal-600 ${wide ? "hidden sm:block" : ""}`} />
      </div>
      <div className={wide ? "min-w-0 flex-1 sm:mt-3" : "mt-3"}>
        <div className="text-xs font-medium leading-snug text-metal-500">{s.label}</div>
        <div className="mt-0.5 text-lg font-semibold tracking-tight tabular-nums text-metal-900 break-words sm:text-xl lg:text-2xl">{s.value}</div>
      </div>
      {wide && <Icon d={ICONS.chevron} className="h-4 w-4 shrink-0 text-metal-300 sm:hidden" />}
      <div className={`mt-2 hidden items-center gap-1 text-xs font-semibold lg:inline-flex ${v.ink}`}>
        {s.hint}
        <Icon d={ICONS.chevron} className="h-3.5 w-3.5" />
      </div>
    </Link>
  );
}

export default function DashboardPage() {
  const t = useT();
  const homeSlides = useHomeSlides();
  const { slides: flyerSlides } = useFlyerSlides();
  // Admin flyers first, then the built-in slides; the carousel shows at most five.
  const slides = [...flyerSlides, ...homeSlides].slice(0, 5);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }

      const nowIso = new Date().toISOString();
      const [walletRes, machinesRes, withdrawalsRes, announcementsRes, ledgerRes, earningsRes, payoutsRes, ownedRes] = await Promise.all([
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
        // Active machines with their sector and cycle progress, for the portfolio list.
        supabase
          .from("user_machines")
          .select("id, price_paid_cents, next_payout_at, cycles_paid, term_cycles, machines(name, category)")
          .eq("user_id", user.id)
          .eq("status", "active")
          .order("next_payout_at", { ascending: true }),
        supabase.from("withdrawals").select("id").eq("user_id", user.id).eq("status", "requested"),
        // Same expiry filter as the ticker (AnnouncementTicker.tsx), so a finished
        // announcement does not come back here after it has left the ticker.
        supabase.from("announcements").select("id, title, body, publish_at").lte("publish_at", nowIso).or(`expires_at.is.null,expires_at.gt.${nowIso}`).order("publish_at", { ascending: false }).limit(3),
        supabase.from("ledger_entries").select("id, amount_cents, entry_type, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(8),
        supabase.from("ledger_entries").select("amount_cents").eq("user_id", user.id).in("entry_type", ["machine_payout", "video_reward", "task_reward", "casino_win", "promo_bonus"]),
        // Machine returns only (see run_machine_payouts in 0002_rpc_functions.sql); capital comes back as machine_capital_return.
        supabase.from("ledger_entries").select("amount_cents").eq("user_id", user.id).eq("entry_type", "machine_payout"),
        // Count only (no rows): has the user ever bought a machine, whatever its status? Ends the "Get started" guide.
        supabase.from("user_machines").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      ]);

      const totalEarned = (earningsRes.data || []).reduce((sum, e) => sum + e.amount_cents, 0);
      const active: ActiveRow[] = (machinesRes.data as ActiveRow[] | null) || [];
      const investedActive = active.reduce((sum: number, m: ActiveRow) => sum + (m.price_paid_cents || 0), 0);
      const payoutsReceived = (payoutsRes.data || []).reduce((sum: number, e: { amount_cents: number }) => sum + e.amount_cents, 0);
      const nextPayoutAt = active
        .map((m: ActiveRow) => m.next_payout_at)
        .filter((dt: string | null): dt is string => Boolean(dt))
        .sort((a: string, b: string) => new Date(a).getTime() - new Date(b).getTime())[0] ?? null;
      const activeList: ActiveMachine[] = active.map((m: ActiveRow) => ({
        id: m.id,
        name: m.machines?.name ?? null,
        category: categoryOf(m.machines?.category),
        paid: m.cycles_paid ?? 0,
        term: m.term_cycles ?? 12,
        nextPayoutAt: m.next_payout_at,
      }));

      setData({
        balance: walletRes.data?.balance_cents || 0,
        totalEarned,
        activeMachines: active.length,
        // If the count could not be read, the active machines are the best lower bound.
        ownedMachines: Math.max(ownedRes.count ?? active.length, active.length),
        pendingWithdrawals: withdrawalsRes.data?.length || 0,
        investedActive,
        payoutsReceived,
        nextPayoutAt,
        activeList,
        announcements: announcementsRes.data || [],
        recentLedger: ledgerRes.data || [],
      });
      setLoading(false);
    }
    load();
  }, []);

  // The header and quick actions don't depend on data, so they render at once;
  // only the figures wait behind skeletons of the same shape.
  const ready = !loading && data !== null;
  // The guide stays until the first machine is bought, whatever the balance (step 1 then shows as done).
  const showGuide = ready && data !== null && data.ownedMachines === 0;

  const statCards: StatCard[] = data
    ? [
        { label: t("app.dashboard.totalEarned"), value: formatMoney(data.totalEarned), href: "/wallet", hint: t("app.dashboard.viewWallet"), icon: ICONS.trend, tone: "emerald" },
        { label: t("app.dashboard.activeMachines"), value: String(data.activeMachines), href: "/machines", hint: t("app.dashboard.manageMachines"), icon: ICONS.cpu, tone: "indigo" },
        { label: t("app.dashboard.pendingWithdrawals"), value: String(data.pendingWithdrawals), href: "/withdraw", hint: t("app.dashboard.viewWithdrawals"), icon: ICONS.clock, tone: "amber" },
      ]
    : [];

  const quickActions: { label: string; href: string; icon: string; tone: Tone }[] = [
    { label: t("app.dashboard.quickDeposit"), href: "/deposit", icon: ICONS.plus, tone: "emerald" },
    { label: t("app.dashboard.quickBuyMachine"), href: "/machines", icon: ICONS.cpu, tone: "indigo" },
    { label: t("app.dashboard.quickWatchVideos"), href: "/videos", icon: ICONS.play, tone: "rose" },
    { label: t("app.dashboard.quickWithdraw"), href: "/withdraw", icon: ICONS.down, tone: "sky" },
  ];

  return (
    <div>
      <div className="page-header mb-4 sm:mb-6">
        <h1>{t("app.dashboard.title")}</h1>
        <p>{t("app.dashboard.subtitle")}</p>
      </div>

      {/* Hero slides: a greeting and real features only (see components/home/HomeSlides.tsx). */}
      <PromoCarousel slides={slides} label={t("invest.carousel.label")} className="mb-5 sm:mb-6" />

      {/* Balance + stats; for a new user the "Get started" guide sits right under the balance */}
      {!ready || !data ? (
        <DashboardSkeleton label={t("common.status.loading")} />
      ) : (
      <div className={`${TOP_GRID} mb-6`}>
        <Reveal className="h-full">
          <Link
            href="/wallet"
            className={`nx-ink nx-lift group relative flex h-full flex-col overflow-hidden rounded-2xl p-5 sm:p-6 ${d.hero}`}
          >
            <div aria-hidden="true" className={`pointer-events-none absolute inset-0 ${d.grid}`} />
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-3 -right-4 w-36 opacity-[0.14]">
              <NexisLogo tone="silver" showInvest={false} className="w-full" />
            </div>
            <div className="relative">
              <div className={`mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wider ${d.heroLabel}`}>
                <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15">
                  <Icon d={ICONS.wallet} className="h-3.5 w-3.5" />
                </span>
                {t("app.dashboard.availableBalance")}
              </div>
              <div className="text-[1.75rem] leading-tight sm:text-3xl font-semibold tracking-tight tabular-nums break-words">
                {/* Counts up from 0 once per visit to the app (not on every return to the dashboard). */}
                <CountUp value={data.balance} format={formatMoney} onceKey="dashboard-balance" delayMs={150} durationMs={1000} />
              </div>
              <div className={`mt-4 inline-flex items-center gap-1 text-xs font-semibold transition-colors ${d.heroLink}`}>
                {t("app.dashboard.openWallet")}
                <Icon d={ICONS.chevron} className="w-3.5 h-3.5" />
              </div>
            </div>
            <span aria-hidden="true" className={`absolute inset-x-0 bottom-0 ${v.spectrum}`} />
          </Link>
        </Reveal>

        {showGuide && (
          // Phones and tablets: straight under the balance. Desktop: a full-width row under balance + stats.
          <Reveal delay={60} className="lg:order-last lg:col-span-2">
            <GetStartedCard hasBalance={data.balance > 0} hasMachine={data.ownedMachines > 0} />
          </Reveal>
        )}

        <div className={STAT_GRID}>
          {statCards.map((s: StatCard, i: number) => (
            <Reveal key={s.label} delay={(i + 1) * 60} className={`h-full ${i === 0 ? "col-span-2 sm:col-span-1" : ""}`}>
              <StatTile s={s} wide={i === 0} />
            </Reveal>
          ))}
        </div>
      </div>
      )}

      {/* Portfolio: capital at work, payouts so far, next payout. Its empty state would repeat the guide. */}
      {!ready || !data ? <PortfolioSkeleton /> : showGuide ? null : <PortfolioCard data={data} />}

      {/* Quick actions */}
      <section aria-labelledby="quick-title" className="mb-8">
        <SectionTitle id="quick-title">{t("invest.dashboard.quickTitle")}</SectionTitle>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {quickActions.map((a) => (
            <Link
              key={a.label}
              href={a.href}
              style={toneVars(a.tone)}
              className={`nx-lift group flex min-h-[4.5rem] items-center gap-3 rounded-2xl px-3.5 py-3 text-sm font-semibold text-metal-800 ${v.wash} ${v.washHover}`}
            >
              <ToneTile tone={a.tone} icon={a.icon} className="h-10 w-10 rounded-xl" />
              <span className="min-w-0 flex-1 leading-snug">{a.label}</span>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent activity */}
        <div className="lg:col-span-2">
          <div className="card">
            <SectionTitle
              action={
                data && data.recentLedger.length > 0 ? (
                  <Link href="/wallet" className="inline-flex min-h-11 items-center text-xs font-semibold text-emerald-700 hover:text-emerald-800">{t("common.action.seeAll")}</Link>
                ) : undefined
              }
            >
              {t("app.dashboard.recentActivity")}
            </SectionTitle>
            {!ready || !data ? (
              <ActivitySkeleton />
            ) : data.recentLedger.length === 0 && showGuide ? (
              // The guide above already carries the first-deposit call to action.
              <div className="flex items-center gap-3 py-2">
                <ToneTile tone="slate" icon={ICONS.clock} className="h-9 w-9 rounded-full" iconClassName="h-4 w-4" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-metal-900">{t("app.dashboard.emptyTitle")}</p>
                  <p className="text-sm text-metal-500">{t("app.wallet.emptyBody")}</p>
                </div>
              </div>
            ) : data.recentLedger.length === 0 ? (
              <div className="py-8 text-center">
                <ToneTile tone="emerald" icon={ICONS.clock} className="mx-auto mb-3 h-11 w-11 rounded-full" />
                <p className="text-sm font-medium text-metal-900">{t("app.dashboard.emptyTitle")}</p>
                <p className="text-sm text-metal-500 mt-1 mb-5">{t("app.dashboard.emptyBody")}</p>
                <Link href="/deposit" className="btn-primary inline-flex text-sm !py-2.5 !px-5">{t("app.dashboard.emptyCta")}</Link>
              </div>
            ) : (
              <div>
                {data.recentLedger.map((entry, i) => {
                  const positive = entry.amount_cents >= 0;
                  const style = entryStyle(entry.entry_type, positive);
                  return (
                    <div
                      key={entry.id}
                      className="nx-stagger flex items-center justify-between gap-4 py-3 border-b border-metal-100 last:border-0"
                      style={staggerStyle(i + 2)}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ToneTile tone={style.tone} icon={style.icon} className="h-9 w-9 rounded-full" iconClassName="h-4 w-4" />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-metal-800 truncate">{entryLabel(t, entry.entry_type)}</div>
                          <div className="text-xs text-metal-500">{formatDate(entry.created_at)}</div>
                        </div>
                      </div>
                      <span className={`text-sm font-semibold tabular-nums whitespace-nowrap ${positive ? "text-emerald-700" : "text-metal-900"}`}>
                        {positive ? "+" : ""}{formatMoney(entry.amount_cents)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Announcements */}
        <div>
          <SectionTitle>{t("app.dashboard.announcements")}</SectionTitle>
          {!ready || !data ? (
            <div className="card" aria-hidden="true">
              <div className="flex items-center gap-3">
                <Bone className="h-9 w-9 shrink-0 rounded-full" />
                <Bone className="h-3.5 w-40 rounded-full" />
              </div>
            </div>
          ) : data.announcements.length === 0 ? (
            <div className="card">
              <div className="flex items-center gap-3">
                <ToneTile tone="amber" icon={ICONS.megaphone} className="h-9 w-9 rounded-full" iconClassName="h-4 w-4" />
                <p className="text-sm text-metal-500">{t("app.dashboard.announcementsEmpty")}</p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {data.announcements.map((a, i) => (
                <Reveal key={a.id} delay={i * 60}>
                  <div className="card relative overflow-hidden !p-5">
                    <span aria-hidden="true" className="absolute left-0 top-0 bottom-0 w-[3px] bg-linear-to-b from-amber-400 to-orange-500" />
                    <div className="flex items-start gap-3">
                      <ToneTile tone="amber" icon={ICONS.megaphone} className="h-8 w-8 rounded-lg" iconClassName="h-4 w-4" />
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-metal-900 mb-1">{a.title}</h3>
                        <p className="text-sm text-metal-600 leading-relaxed">{a.body}</p>
                        <div className="text-xs text-metal-500 mt-3">{formatDate(a.publish_at)}</div>
                      </div>
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
