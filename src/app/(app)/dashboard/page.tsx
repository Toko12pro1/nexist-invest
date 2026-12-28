"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatDate, formatMoney } from "@/lib/utils";
import NexisLogo from "@/components/brand/NexisLogo";
import CountUp from "@/components/motion/CountUp";
import Reveal from "@/components/motion/Reveal";
import { useT } from "@/i18n/LanguageProvider";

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
  announcements: { id: string; title: string; body: string; publish_at: string }[];
  recentLedger: { id: number; amount_cents: number; entry_type: string; created_at: string }[];
}

function Icon({ d, className = "w-5 h-5" }: { d: string; className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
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
  megaphone: "M10.34 15.84c-.688-.06-1.386-.09-2.09-.09H7.5a4.5 4.5 0 110-9h.75c.704 0 1.402-.03 2.09-.09m0 9.18c.253.962.584 1.892.985 2.783.247.55.06 1.21-.463 1.511l-.657.38c-.551.318-1.26.117-1.527-.461a20.845 20.845 0 01-1.44-4.282m3.102.069a18.03 18.03 0 01-.59-4.59c0-1.586.205-3.124.59-4.59m0 9.18a23.848 23.848 0 018.835 2.535M10.34 6.66a23.847 23.847 0 008.835-2.535m0 0A23.74 23.74 0 0018.795 3m.38 1.125a23.91 23.91 0 011.014 5.395m-1.014 8.855c-.118.38-.245.754-.38 1.125m.38-1.125a23.91 23.91 0 001.014-5.395m0-3.46c.495.413.811 1.035.811 1.73 0 .695-.316 1.317-.811 1.73m0-3.46a24.347 24.347 0 010 3.46",
};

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

function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between mb-4">
      <h2 className="text-sm font-semibold text-metal-900">{children}</h2>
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
const STAT_TILE_PAD = "!p-3.5 sm:!p-4 lg:!p-5";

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
            className={`card flex ${STAT_TILE_PAD} ${
              i === 0 ? "col-span-2 flex-row items-center gap-3 sm:col-span-1 sm:flex-col sm:items-stretch sm:gap-0" : "flex-col"
            }`}
          >
            <div
              className={`flex ${
                i === 0
                  ? "flex-1 flex-row-reverse items-center justify-end gap-3 sm:flex-none sm:flex-row sm:items-start sm:justify-between sm:gap-2"
                  : "items-start justify-between gap-2"
              }`}
            >
              <Bone className="mt-1 h-3 w-20 rounded-full" />
              <Bone className="h-8 w-8 rounded-lg lg:h-9 lg:w-9 lg:rounded-xl" />
            </div>
            <Bone className={`h-6 w-20 rounded-lg sm:mt-auto lg:h-7 ${i === 0 ? "" : "mt-auto"}`} />
            <div className="hidden lg:block">
              <Bone className="mt-3 h-3 w-16 rounded-full" />
            </div>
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

/**
 * Capital in active machines, machine payouts received so far and the next payout
 * date. Figures come from the user's own rows (RLS); nothing here writes money.
 */
function PortfolioCard({ data }: { data: DashboardData }) {
  const t = useT();
  const empty = data.activeMachines === 0 && data.payoutsReceived === 0;

  if (empty) {
    return (
      <Reveal className="mb-6">
        <div className="card flex flex-col sm:flex-row sm:items-center gap-4">
          <span className="w-11 h-11 shrink-0 rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/10 flex items-center justify-center">
            <Icon d={ICONS.cpu} />
          </span>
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

  const figures: { label: string; icon: string; chip: string; value: ReactNode }[] = [
    {
      label: t("app.dashboard.portfolioInvested"),
      icon: ICONS.cpu,
      chip: "bg-metal-100 text-metal-700 ring-metal-500/10",
      value: <CountUp value={data.investedActive} format={formatMoney} onceKey="dashboard-invested" delayMs={250} durationMs={1000} />,
    },
    {
      label: t("app.dashboard.portfolioPayouts"),
      icon: ICONS.trend,
      chip: "bg-emerald-50 text-emerald-700 ring-emerald-600/10",
      value: <CountUp value={data.payoutsReceived} format={formatMoney} onceKey="dashboard-payouts" delayMs={350} durationMs={1000} />,
    },
    {
      label: t("app.dashboard.portfolioNextPayout"),
      icon: ICONS.calendar,
      chip: "bg-amber-50 text-amber-700 ring-amber-600/15",
      value: data.nextPayoutAt ? (
        formatDate(data.nextPayoutAt)
      ) : (
        <span className="text-base font-medium text-metal-500">{t("app.dashboard.portfolioNoPayout")}</span>
      ),
    },
  ];

  return (
    <Reveal className="mb-6">
      <section className="card" aria-labelledby="portfolio-title">
        <SectionTitle
          action={
            <Link href="/machines" className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800">
              {t("app.dashboard.portfolioSeeMachines")}
              <Icon d={ICONS.chevron} className="w-3.5 h-3.5" />
            </Link>
          }
        >
          <span id="portfolio-title">{t("app.dashboard.portfolioTitle")}</span>
        </SectionTitle>
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {figures.map((f, i) => (
            <div key={f.label} className="nx-stagger rounded-xl bg-metal-50 ring-1 ring-metal-100 p-4" style={staggerStyle(i + 1)}>
              <dt className="flex items-center gap-2 text-xs font-medium text-metal-500">
                <span className={`w-7 h-7 shrink-0 rounded-lg ring-1 flex items-center justify-center ${f.chip}`}>
                  <Icon d={f.icon} className="w-4 h-4" />
                </span>
                {f.label}
              </dt>
              <dd className="mt-3 text-xl font-semibold tracking-tight tabular-nums text-metal-900 break-words">{f.value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs leading-relaxed text-metal-500">{t("app.dashboard.portfolioRisk")}</p>
      </section>
    </Reveal>
  );
}

type GuideStep = { title: string; body: string; href?: string; done: boolean };

/**
 * First-run guide, shown until the user owns a machine. Steps tick off as they are
 * reached (a balance means the deposit is done), so it doubles as progress.
 */
function GetStartedCard({ hasBalance, hasMachine }: { hasBalance: boolean; hasMachine: boolean }) {
  const t = useT();
  const steps: GuideStep[] = [
    { title: t("app.dashboard.guideStep1Title"), body: t("app.dashboard.guideStep1Body"), href: "/deposit", done: hasBalance || hasMachine },
    { title: t("app.dashboard.guideStep2Title"), body: t("app.dashboard.guideStep2Body"), href: "/machines", done: hasMachine },
    { title: t("app.dashboard.guideStep3Title"), body: t("app.dashboard.guideStep3Body"), done: false },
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
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-700 via-emerald-500 to-emerald-300" />
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-700">{t("app.dashboard.guideEyebrow")}</p>
        <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold tabular-nums text-emerald-800 ring-1 ring-emerald-600/15">
          {t("app.dashboard.guideProgress", { done: doneCount, total: steps.length })}
        </span>
      </div>
      <h2 id="guide-title" className="mt-1.5 text-base font-semibold leading-snug text-metal-900 sm:mt-1 sm:text-lg">
        {t("app.dashboard.guideTitle")}
      </h2>

      <ol className="mt-4 grid gap-2 sm:mt-5 sm:grid-cols-3 sm:gap-3">
        {steps.map((s: GuideStep, i: number) => {
          const current = i === currentIndex;
          const tone = s.done
            ? "bg-white ring-metal-100"
            : current
              ? "bg-emerald-50/70 ring-emerald-600/20"
              : "bg-metal-50 ring-metal-100";
          const badge = s.done
            ? "bg-emerald-100 text-emerald-700"
            : current
              ? "bg-emerald-700 text-white shadow-sm shadow-emerald-900/20"
              : "bg-white text-metal-600 ring-1 ring-metal-200";
          const inner = (
            <>
              <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums sm:mt-0 ${badge}`}>
                {s.done ? <Icon d={ICONS.check} className="h-4 w-4" /> : i + 1}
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
                  className="mt-1.5 h-4 w-4 shrink-0 text-metal-400 transition-colors group-hover:text-emerald-700 sm:absolute sm:right-3 sm:top-3.5 sm:mt-0"
                />
              )}
            </>
          );
          const box = `relative flex h-full items-start gap-3 rounded-xl px-3 py-2.5 ring-1 sm:flex-col sm:gap-2.5 sm:p-4 ${tone}`;
          return (
            <li key={s.title} aria-current={current ? "step" : undefined} className="nx-stagger" style={staggerStyle(i + 1)}>
              {s.href ? (
                <Link
                  href={s.href}
                  className={`group ${box} transition duration-200 ease-out hover:ring-emerald-600/30 active:scale-[0.99] active:duration-75 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/20`}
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

type StatCard = { label: string; value: string; href: string; hint: string; icon: string; chip: string };

/**
 * Compact secondary figure: label and icon on one line, the value under them. The
 * `wide` tile spans both phone columns, so there it lays out as one row instead.
 */
function StatTile({ s, wide = false }: { s: StatCard; wide?: boolean }) {
  const layout = wide ? "flex-row items-center gap-3 sm:flex-col sm:items-stretch sm:gap-0" : "flex-col";
  const head = wide
    ? "min-w-0 flex-1 flex-row-reverse items-center justify-end gap-3 sm:flex-none sm:flex-row sm:items-start sm:justify-between sm:gap-2"
    : "items-start justify-between gap-2";
  return (
    <Link href={s.href} className={`nx-lift card-hover group flex h-full ${layout} ${STAT_TILE_PAD}`}>
      <div className={`flex ${head}`}>
        <div className="pt-0.5 text-xs font-medium leading-snug text-metal-500 lg:uppercase lg:tracking-wider">{s.label}</div>
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 lg:h-9 lg:w-9 lg:rounded-xl ${s.chip}`}>
          <Icon d={s.icon} className="h-4 w-4 lg:h-[18px] lg:w-[18px]" />
        </span>
      </div>
      <div
        // Pinned to the bottom so values line up across a row even when a label wraps.
        className={`text-lg font-semibold tracking-tight tabular-nums text-metal-900 break-words sm:mt-auto sm:pt-1.5 sm:text-xl lg:pt-2 lg:text-2xl ${
          wide ? "shrink-0 text-right sm:text-left" : "mt-auto pt-1.5"
        }`}
      >
        {s.value}
      </div>
      <div className="mt-2 hidden items-center gap-1 text-xs font-medium text-metal-500 transition-colors group-hover:text-emerald-700 lg:inline-flex">
        {s.hint}
        <Icon d={ICONS.chevron} className="h-3.5 w-3.5" />
      </div>
    </Link>
  );
}

export default function DashboardPage() {
  const t = useT();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const [walletRes, machinesRes, withdrawalsRes, announcementsRes, ledgerRes, earningsRes, payoutsRes, ownedRes] = await Promise.all([
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
        supabase.from("user_machines").select("id, price_paid_cents, next_payout_at").eq("user_id", user.id).eq("status", "active"),
        supabase.from("withdrawals").select("id").eq("user_id", user.id).eq("status", "requested"),
        supabase.from("announcements").select("id, title, body, publish_at").lte("publish_at", new Date().toISOString()).order("publish_at", { ascending: false }).limit(3),
        supabase.from("ledger_entries").select("id, amount_cents, entry_type, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(8),
        supabase.from("ledger_entries").select("amount_cents").eq("user_id", user.id).in("entry_type", ["machine_payout", "video_reward", "task_reward", "casino_win", "promo_bonus"]),
        // Machine returns only (see run_machine_payouts in 0002_rpc_functions.sql); capital comes back as machine_capital_return.
        supabase.from("ledger_entries").select("amount_cents").eq("user_id", user.id).eq("entry_type", "machine_payout"),
        // Count only (no rows): has the user ever bought a machine, whatever its status? Ends the "Get started" guide.
        supabase.from("user_machines").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      ]);

      const totalEarned = (earningsRes.data || []).reduce((sum, e) => sum + e.amount_cents, 0);
      const active: { price_paid_cents: number; next_payout_at: string | null }[] = machinesRes.data || [];
      const investedActive = active.reduce((sum: number, m: { price_paid_cents: number }) => sum + (m.price_paid_cents || 0), 0);
      const payoutsReceived = (payoutsRes.data || []).reduce((sum: number, e: { amount_cents: number }) => sum + e.amount_cents, 0);
      const nextPayoutAt = active
        .map((m: { next_payout_at: string | null }) => m.next_payout_at)
        .filter((d: string | null): d is string => Boolean(d))
        .sort((a: string, b: string) => new Date(a).getTime() - new Date(b).getTime())[0] ?? null;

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
        { label: t("app.dashboard.totalEarned"), value: formatMoney(data.totalEarned), href: "/wallet", hint: t("app.dashboard.viewWallet"), icon: ICONS.trend, chip: "bg-emerald-50 text-emerald-700 ring-emerald-600/10" },
        { label: t("app.dashboard.activeMachines"), value: String(data.activeMachines), href: "/machines", hint: t("app.dashboard.manageMachines"), icon: ICONS.cpu, chip: "bg-amber-50 text-amber-700 ring-amber-600/15" },
        { label: t("app.dashboard.pendingWithdrawals"), value: String(data.pendingWithdrawals), href: "/withdraw", hint: t("app.dashboard.viewWithdrawals"), icon: ICONS.clock, chip: "bg-metal-100 text-metal-600 ring-metal-500/10" },
      ]
    : [];

  const quickActions: { label: string; href: string; icon: string }[] = [
    { label: t("app.dashboard.quickDeposit"), href: "/deposit", icon: ICONS.plus },
    { label: t("app.dashboard.quickBuyMachine"), href: "/machines", icon: ICONS.cpu },
    { label: t("app.dashboard.quickWatchVideos"), href: "/videos", icon: ICONS.play },
    { label: t("app.dashboard.quickWithdraw"), href: "/withdraw", icon: ICONS.down },
  ];

  return (
    <div>
      <div className="page-header mb-5 sm:mb-8">
        <h1>{t("app.dashboard.title")}</h1>
        <p>{t("app.dashboard.subtitle")}</p>
      </div>

      {/* Balance + stats; for a new user the "Get started" guide sits right under the balance */}
      {!ready || !data ? (
        <DashboardSkeleton label={t("common.status.loading")} />
      ) : (
      <div className={`${TOP_GRID} mb-6`}>
        <Reveal className="h-full">
          <Link
            href="/wallet"
            className="nx-lift group relative block h-full overflow-hidden rounded-2xl bg-gradient-to-br from-metal-900 to-metal-700 p-5 sm:p-6 text-white shadow-[0_12px_32px_-16px_rgba(27,33,40,0.55)] ring-1 ring-metal-900/10 transition-shadow hover:shadow-[0_18px_40px_-16px_rgba(27,33,40,0.65)]"
          >
            <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-16 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-3 -right-4 w-36 opacity-[0.12]">
              <NexisLogo tone="silver" showInvest={false} className="w-full" />
            </div>
            <div className="relative">
              <div className="text-xs font-medium uppercase tracking-wider text-metal-200 mb-3">{t("app.dashboard.availableBalance")}</div>
              <div className="text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums break-words">
                {/* Counts up from 0 once per visit to the app (not on every return to the dashboard). */}
                <CountUp value={data.balance} format={formatMoney} onceKey="dashboard-balance" delayMs={150} durationMs={1000} />
              </div>
              <div className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-metal-200 group-hover:text-white transition-colors">
                {t("app.dashboard.openWallet")}
                <Icon d={ICONS.chevron} className="w-3.5 h-3.5" />
              </div>
            </div>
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
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
        {quickActions.map((a) => (
          <Link
            key={a.label}
            href={a.href}
            className="nx-lift group flex items-center gap-3 rounded-xl border border-metal-200 bg-white px-4 py-3 text-sm font-medium text-metal-800 transition duration-200 ease-out hover:border-emerald-200 hover:bg-emerald-50/50 hover:text-emerald-800 active:scale-[0.98] active:duration-75 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/15"
          >
            <span className="w-8 h-8 shrink-0 rounded-lg bg-metal-50 text-metal-600 flex items-center justify-center transition-colors group-hover:bg-white group-hover:text-emerald-700">
              <Icon d={a.icon} className="w-4 h-4" />
            </span>
            {a.label}
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent activity */}
        <div className="lg:col-span-2">
          <div className="card">
            <SectionTitle
              action={
                data && data.recentLedger.length > 0 ? (
                  <Link href="/wallet" className="text-xs font-medium text-emerald-700 hover:text-emerald-800">{t("common.action.seeAll")}</Link>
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
                <span className="w-9 h-9 shrink-0 rounded-full bg-metal-50 text-metal-500 flex items-center justify-center">
                  <Icon d={ICONS.clock} className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-metal-900">{t("app.dashboard.emptyTitle")}</p>
                  <p className="text-sm text-metal-500">{t("app.wallet.emptyBody")}</p>
                </div>
              </div>
            ) : data.recentLedger.length === 0 ? (
              <div className="py-8 text-center">
                <div className="mx-auto mb-3 w-11 h-11 rounded-full bg-metal-50 text-metal-500 flex items-center justify-center">
                  <Icon d={ICONS.clock} />
                </div>
                <p className="text-sm font-medium text-metal-900">{t("app.dashboard.emptyTitle")}</p>
                <p className="text-sm text-metal-500 mt-1 mb-5">{t("app.dashboard.emptyBody")}</p>
                <Link href="/deposit" className="btn-primary inline-block text-sm !py-2.5 !px-5">{t("app.dashboard.emptyCta")}</Link>
              </div>
            ) : (
              <div>
                {data.recentLedger.map((entry, i) => {
                  const positive = entry.amount_cents >= 0;
                  return (
                    <div
                      key={entry.id}
                      className="nx-stagger flex items-center justify-between gap-4 py-3 border-b border-metal-100 last:border-0"
                      style={staggerStyle(i + 2)}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center ${positive ? "bg-emerald-50 text-emerald-700" : "bg-metal-50 text-metal-600"}`}>
                          <Icon d={positive ? ICONS.arrowIn : ICONS.arrowOut} className="w-4 h-4" />
                        </span>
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
                <span className="w-9 h-9 shrink-0 rounded-full bg-metal-50 text-metal-500 flex items-center justify-center">
                  <Icon d={ICONS.megaphone} className="w-4 h-4" />
                </span>
                <p className="text-sm text-metal-500">{t("app.dashboard.announcementsEmpty")}</p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {data.announcements.map((a, i) => (
                <Reveal key={a.id} delay={i * 60}>
                  <div className="card relative overflow-hidden !p-5">
                    <span aria-hidden="true" className="absolute left-0 top-0 bottom-0 w-[3px] bg-amber-500" />
                    <h3 className="text-sm font-semibold text-metal-900 mb-1">{a.title}</h3>
                    <p className="text-sm text-metal-600 leading-relaxed">{a.body}</p>
                    <div className="text-xs text-metal-500 mt-3">{formatDate(a.publish_at)}</div>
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
