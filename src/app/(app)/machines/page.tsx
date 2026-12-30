"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, bpsToPercent, formatDate } from "@/lib/utils";
import Reveal from "@/components/motion/Reveal";
import { useT } from "@/i18n/LanguageProvider";
import { friendlyError } from "@/lib/friendly-error";
import {
  CATEGORY_VISUALS,
  MACHINE_CATEGORIES,
  categoryOf,
  categoryVars,
  toneVars,
  type MachineCategory,
} from "@/lib/machine-visuals";
import { CategoryEmblem, CategoryOrbit, MachineArt } from "@/components/machines/MachineArt";
import v from "@/components/machines/visuals.module.css";

type Category = MachineCategory;
type Translate = (key: string, values?: Record<string, string | number>) => string;

interface Machine {
  id: string;
  name: string;
  category: Category | null;
  description: string | null;
  price_cents: number;
  rate_bps: number;
  period_days: number;
  term_cycles: number | null;
  max_per_user: number;
}

interface UserMachine {
  id: string;
  machine_id: string;
  price_paid_cents: number;
  rate_bps: number;
  period_days: number;
  term_cycles: number | null;
  cycles_paid: number | null;
  status: string;
  started_at: string;
  next_payout_at: string;
  machines: { name: string; category: Category | null } | null;
}

/**
 * Translated `user_machines.status`. `cancelled` lives in `app.status`, the
 * rest in `common.status`; an unknown value falls back to its raw text.
 */
function statusLabel(t: (key: string) => string, status: string): string {
  for (const namespace of ["common.status", "app.status"]) {
    const key = `${namespace}.${status}`;
    const label = t(key);
    if (label !== key) return label;
  }
  return status.replace(/_/g, " ");
}

/** Whole-francs return paid out at the end of each cycle, floored like the server. */
function perCyclePayout(m: Pick<Machine, "price_cents" | "rate_bps">): number {
  return Math.floor((m.price_cents * m.rate_bps) / 10000);
}

function Chevron({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
    </svg>
  );
}

/** Sector label laid over the art: white glass pill with the sector emblem. */
function ArtLabel({ category }: { category: Category }) {
  const t = useT();
  return (
    <span className={v.chipGlass}>
      <CategoryEmblem category={category} className="h-6 w-6 rounded-full" iconClassName="h-3.5 w-3.5" />
      {t(CATEGORY_VISUALS[category].labelKey)}
    </span>
  );
}

function Bone({ className }: { className: string }) {
  return <span aria-hidden="true" className={`nx-skeleton block ${className}`} />;
}

/** Card-shaped placeholders while the catalogue loads, so the empty state never flashes. */
function MachinesSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
      <span className="sr-only">{label}</span>
      {[0, 1, 2].map((i: number) => (
        <div key={i} className="card overflow-hidden !p-0" aria-hidden="true">
          <Bone className="aspect-[2/1] !rounded-none" />
          <div className="p-5 sm:p-6">
            <Bone className="h-4 w-40 rounded-full" />
            <Bone className="mt-3 h-3 w-full rounded-full" />
            <Bone className="mt-2 h-3 w-4/5 rounded-full" />
            <Bone className="mt-5 h-20 w-full rounded-xl" />
            <div className="mt-5 space-y-3">
              <Bone className="h-3.5 w-full rounded-full" />
              <Bone className="h-3.5 w-2/3 rounded-full" />
            </div>
            <Bone className="mt-6 h-11 w-full rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}

type Filter = Category | "all";

/** Colour-coded sector chips; only sectors present in the catalogue are offered. */
function CategoryFilter({
  categories,
  counts,
  total,
  value,
  onChange,
}: {
  categories: Category[];
  counts: Record<string, number>;
  total: number;
  value: Filter;
  onChange: (next: Filter) => void;
}) {
  const t = useT();
  return (
    <div
      role="group"
      aria-label={t("invest.machines.filterLabel")}
      className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden"
    >
      <button
        type="button"
        aria-pressed={value === "all"}
        onClick={() => onChange("all")}
        className={v.filter}
        style={toneVars("emerald")}
      >
        <span className={`${v.emblem} h-8 w-8 rounded-full`} aria-hidden="true">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25a2.25 2.25 0 01-2.25-2.25v-2.25z" />
          </svg>
        </span>
        {t("invest.machines.filterAll")}
        <span className={v.filterCount}>{total}</span>
      </button>
      {categories.map((category: Category) => (
        <button
          key={category}
          type="button"
          aria-pressed={value === category}
          onClick={() => onChange(category)}
          className={v.filter}
          style={categoryVars(category)}
        >
          <CategoryEmblem category={category} className="h-8 w-8 rounded-full" iconClassName="h-4 w-4" />
          {t(CATEGORY_VISUALS[category].labelKey)}
          <span className={v.filterCount}>{counts[category] ?? 0}</span>
        </button>
      ))}
    </div>
  );
}

function MachineCard({
  machine: m,
  ownedCount,
  balance,
  busy,
  onBuy,
}: {
  machine: Machine;
  ownedCount: number;
  balance: number;
  busy: boolean;
  onBuy: () => void;
}) {
  const t = useT();
  const category = categoryOf(m.category);
  const term = m.term_cycles ?? 12;
  const insufficient = balance < m.price_cents;
  const canBuy = ownedCount < m.max_per_user && !insufficient;
  const noteKey = category ? CATEGORY_VISUALS[category].noteKey : undefined;

  return (
    <article className="nx-lift card-hover group flex h-full flex-col overflow-hidden !p-0" style={categoryVars(category)}>
      <MachineArt category={category} photo className="aspect-[2/1] shrink-0">
        {category && (
          <span className="absolute left-3 top-3">
            <ArtLabel category={category} />
          </span>
        )}
      </MachineArt>

      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <h3 className="text-lg font-semibold leading-snug tracking-tight text-metal-900">{m.name}</h3>
        {m.description && <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-metal-600">{m.description}</p>}

        {noteKey && (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
            {t(noteKey)}
          </p>
        )}

        {/* The return, in the sector's colour: the figure people compare first. */}
        <div className={`mt-4 rounded-xl px-4 py-3.5 ${v.tint}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-metal-600">{t("app.machines.returnPerCycle")}</p>
              <p className={`mt-0.5 break-words text-2xl font-semibold tabular-nums tracking-tight ${v.ink}`}>
                +{formatMoney(perCyclePayout(m))}
              </p>
            </div>
            <span className={`${v.chip} shrink-0 !px-2.5 tabular-nums`}>{bpsToPercent(m.rate_bps)}</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-metal-600">
            {t("app.machines.rateEvery", { rate: bpsToPercent(m.rate_bps), days: m.period_days })} ·{" "}
            {term === 1 ? t("app.machines.cyclesCapitalOne", { count: term }) : t("app.machines.cyclesCapital", { count: term })}
          </p>
        </div>

        <dl className="mt-3 flex-1 divide-y divide-metal-100 text-sm">
          <div className="flex items-baseline justify-between gap-4 py-2.5">
            <dt className="text-metal-500">{t("app.machines.price")}</dt>
            <dd className="text-base font-semibold tabular-nums text-metal-900">{formatMoney(m.price_cents)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-2.5">
            <dt className="text-metal-500">{t("app.machines.term")}</dt>
            <dd className="text-right font-semibold text-metal-900">{t("app.machines.termValue", { cycles: term, days: m.period_days })}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5 last:pb-0">
            <dt className="text-metal-500">{t("app.machines.youOwn")}</dt>
            <dd className="flex items-center gap-1.5 tabular-nums text-metal-700">
              <span aria-hidden="true" className="flex gap-0.5">
                {Array.from({ length: Math.min(m.max_per_user, 6) }, (_: unknown, i: number) => (
                  <span
                    key={i}
                    className={`h-1.5 w-3 rounded-full ${i < ownedCount ? v.dot : "bg-metal-200"}`}
                  />
                ))}
              </span>
              {ownedCount} / {m.max_per_user}
            </dd>
          </div>
        </dl>

        <button type="button" onClick={onBuy} disabled={!canBuy || busy} className={`${v.buy} mt-5`}>
          {busy ? t("app.machines.buying") : !canBuy ? (insufficient ? t("app.machines.insufficient") : t("app.machines.maxOwned")) : t("app.machines.buy")}
          {canBuy && !busy && <Chevron />}
        </button>
        {insufficient && ownedCount < m.max_per_user && (
          <Link
            href="/deposit"
            className="mt-1 inline-flex min-h-11 items-center justify-center gap-1 self-center rounded-lg px-2 text-sm font-semibold text-emerald-700 transition-colors hover:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40"
          >
            {t("invest.machines.addFunds")}
            <Chevron className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
    </article>
  );
}

function OwnedMachineCard({ um, index }: { um: UserMachine; index: number }) {
  const t = useT();
  const category = categoryOf(um.machines?.category);
  const term = Math.max(1, um.term_cycles ?? 12);
  const completed = um.status === "completed";
  const paid = completed ? term : Math.min(um.cycles_paid ?? 0, term);
  const progress = Math.round((paid / term) * 100);
  const active = um.status === "active" && !completed;

  return (
    <article className="nx-lift card-hover flex h-full flex-col overflow-hidden !p-0" style={categoryVars(category)}>
      <MachineArt category={category} photo className="h-24 shrink-0">
        <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
          {category ? <ArtLabel category={category} /> : <span />}
          <span className={`${v.chipGlass} !pl-2.5`}>
            {completed ? (
              <svg className="h-3.5 w-3.5 text-metal-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
              </svg>
            ) : (
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${um.status === "active" ? "bg-[#10B981]" : "bg-[#84909C]"}`} />
            )}
            {completed ? t("common.status.completed") : statusLabel(t, um.status)}
          </span>
        </div>
      </MachineArt>

      <div className="flex flex-1 flex-col p-5">
        <h3 className="font-semibold leading-snug text-metal-900">{um.machines?.name || t("app.machines.unnamed")}</h3>

        <div className="mt-3">
          <div className="mb-1.5 flex justify-between text-xs">
            <span className="font-medium text-metal-700">{t("app.machines.cycleOf", { current: paid, total: term })}</span>
            <span className={`font-semibold tabular-nums ${v.ink}`}>{progress}%</span>
          </div>
          <div
            className={v.track}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={term}
            aria-valuenow={paid}
            aria-label={t("app.machines.cycleOf", { current: paid, total: term })}
          >
            {/* Real width, then scaleX 0 → 1 from the left (transform only). */}
            <div
              className={`${v.fill} animate-nx-grow-x`}
              style={{ width: `${progress}%`, animationDelay: `${200 + Math.min(index, 5) * 80}ms` }}
            />
          </div>
          {active && (
            <p className={`mt-3 flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-xs ${v.tint}`}>
              <span className="text-metal-600">{t("app.machines.nextPayout")}</span>
              <span className={`inline-flex items-center gap-1.5 font-semibold ${v.ink}`}>
                <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${v.dot}`} />
                {formatDate(um.next_payout_at)}
              </span>
            </p>
          )}
        </div>

        <dl className="mt-4 space-y-2.5 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-metal-500">{t("app.machines.invested")}</dt>
            <dd className="font-semibold tabular-nums text-metal-900">{formatMoney(um.price_paid_cents)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-metal-500">{t("app.machines.rate")}</dt>
            <dd className={`text-right font-semibold ${v.ink}`}>{t("app.machines.rateEvery", { rate: bpsToPercent(um.rate_bps), days: um.period_days })}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-metal-500">{t("app.machines.started")}</dt>
            <dd className="text-metal-700">{formatDate(um.started_at)}</dd>
          </div>
          {completed && (
            <div className="flex justify-between gap-4">
              <dt className="text-metal-500">{t("app.machines.capital")}</dt>
              <dd className="text-right text-metal-700">{t("app.machines.capitalReturned")}</dd>
            </div>
          )}
        </dl>
      </div>
    </article>
  );
}

/** Core tile of the empty-state orbit. */
function OrbitCore() {
  return (
    <span className={`${v.emblem} h-14 w-14 rounded-2xl`} style={toneVars("emerald")}>
      <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 3v1.5M4.5 8.25H3m18 0h-1.5M4.5 12H3m18 0h-1.5m-15 3.75H3m18 0h-1.5M8.25 19.5V21M12 3v1.5m0 15V21m3.75-18v1.5m0 15V21m-9-1.5h10.5a2.25 2.25 0 002.25-2.25V6.75a2.25 2.25 0 00-2.25-2.25H6.75A2.25 2.25 0 004.5 6.75v10.5a2.25 2.25 0 002.25 2.25zm.75-12h9v9h-9v-9z" />
      </svg>
    </span>
  );
}

function SectorChips({ t }: { t: Translate }) {
  return (
    <ul className="mt-5 flex flex-wrap justify-center gap-1.5">
      {MACHINE_CATEGORIES.map((category: Category) => (
        <li key={category} className={v.chip} style={categoryVars(category)}>
          <CategoryEmblem category={category} className="h-5 w-5 rounded-full" iconClassName="h-3 w-3" />
          {t(CATEGORY_VISUALS[category].labelKey)}
        </li>
      ))}
    </ul>
  );
}

export default function MachinesPage() {
  const t = useT();
  const [machines, setMachines] = useState<Machine[]>([]);
  const [userMachines, setUserMachines] = useState<UserMachine[]>([]);
  const [balance, setBalance] = useState(0);
  const [buying, setBuying] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"browse" | "mine">("browse");
  const [filter, setFilter] = useState<Filter>("all");
  const [loaded, setLoaded] = useState(false);
  /** Machine awaiting confirmation in the buy dialog, before the RPC is sent. */
  const [confirmMachine, setConfirmMachine] = useState<Machine | null>(null);

  useEffect(() => { load(); }, []);

  // Escape closes the confirmation dialog, same as the backdrop click.
  useEffect(() => {
    if (!confirmMachine) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setConfirmMachine(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmMachine]);

  async function load() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoaded(true); return; }

    const [machinesRes, userMachinesRes, walletRes] = await Promise.all([
      supabase.from("machines").select("*").eq("active", true).order("price_cents"),
      supabase.from("user_machines").select("*, machines(name, category)").eq("user_id", user.id).order("started_at", { ascending: false }),
      supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
    ]);

    const loadError = machinesRes.error || userMachinesRes.error;
    if (loadError) setError(friendlyError(t, loadError));
    setMachines((machinesRes.data as Machine[] | null) || []);
    setUserMachines((userMachinesRes.data as any) || []);
    setBalance(walletRes.data?.balance_cents || 0);
    setLoaded(true);
  }

  async function buyMachine(machine: Machine) {
    setError("");
    if (balance < machine.price_cents) {
      setError(t("app.machines.errorBalance"));
      return;
    }
    setBuying(machine.id);

    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setBuying(null); return; }

    const ownedCount = userMachines.filter((um) => um.machine_id === machine.id && um.status === "active").length;
    if (ownedCount >= machine.max_per_user) {
      setError(t("app.machines.errorMax", { count: machine.max_per_user }));
      setBuying(null);
      return;
    }

    const nextPayout = new Date();
    nextPayout.setDate(nextPayout.getDate() + machine.period_days);

    const { error: rpcError } = await supabase.rpc("buy_machine", {
      p_user_id: user.id,
      p_machine_id: machine.id,
      p_price: machine.price_cents,
      p_rate_bps: machine.rate_bps,
      p_period_days: machine.period_days,
      p_next_payout_at: nextPayout.toISOString(),
    });

    if (rpcError) {
      setError(friendlyError(t, rpcError));
    }

    setBuying(null);
    load();
  }

  // Sector filter: only the sectors that have machines, in the usual order.
  const counts: Record<string, number> = {};
  for (const m of machines) {
    const c = categoryOf(m.category);
    if (c) counts[c] = (counts[c] ?? 0) + 1;
  }
  const presentCategories = MACHINE_CATEGORIES.filter((c: Category) => (counts[c] ?? 0) > 0);
  const activeFilter: Filter = filter !== "all" && presentCategories.includes(filter) ? filter : "all";
  const visibleMachines =
    activeFilter === "all" ? machines : machines.filter((m: Machine) => categoryOf(m.category) === activeFilter);

  return (
    <div>
      <div className="page-header">
        <h1>{t("app.machines.title")}</h1>
        <p>{t("app.machines.subtitle")}</p>
      </div>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label={t("app.machines.tabsLabel")} className="flex w-fit max-w-full items-center gap-1 rounded-xl border border-metal-100 bg-metal-100/70 p-1">
          {(["browse", "mine"] as const).map((tabKey) => (
            <button
              key={tabKey}
              role="tab"
              aria-selected={tab === tabKey}
              onClick={() => setTab(tabKey)}
              className={`min-h-10 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40 ${
                tab === tabKey ? "bg-white text-metal-900 shadow-sm ring-1 ring-metal-900/5" : "text-metal-600 hover:text-metal-900"
              }`}
            >
              {tabKey === "browse" ? t("app.machines.tabBrowse") : t("app.machines.tabMine", { count: userMachines.length })}
            </button>
          ))}
        </div>
        {loaded && tab === "browse" && (
          <Link
            href="/wallet"
            className="inline-flex min-h-11 items-center gap-2.5 rounded-full border border-metal-200 bg-white py-1 pl-1 pr-4 text-sm text-metal-500 transition-colors hover:border-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40"
          >
            <span className={`${v.emblem} h-8 w-8 rounded-full`} style={toneVars("emerald")} aria-hidden="true">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a2.25 2.25 0 00-2.25-2.25H15a3 3 0 110-6h5.25A2.25 2.25 0 0121 6v6zm0 0v6a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 18V6a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 6m-19.5 6h19.5" />
              </svg>
            </span>
            {t("app.machines.yourBalance")} <span className="font-semibold tabular-nums text-metal-900">{formatMoney(balance)}</span>
          </Link>
        )}
      </div>

      {error && (
        <div role="alert" className="mb-6 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {!loaded ? (
        <MachinesSkeleton label={t("common.status.loading")} />
      ) : tab === "browse" ? (
        <div>
          {presentCategories.length > 1 && (
            <CategoryFilter
              categories={presentCategories}
              counts={counts}
              total={machines.length}
              value={activeFilter}
              onChange={setFilter}
            />
          )}
          {machines.length === 0 ? (
            <div className="card overflow-hidden !px-5 !py-10 text-center">
              <CategoryOrbit core={<OrbitCore />} />
              <p className="mt-6 text-base font-semibold text-metal-900">{t("app.machines.catalogEmptyTitle")}</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-metal-500">{t("app.machines.catalogEmptyBody")}</p>
              <SectorChips t={t} />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
              {visibleMachines.map((m: Machine, i: number) => (
                <Reveal key={m.id} delay={Math.min(i, 5) * 80} className="h-full">
                  <MachineCard
                    machine={m}
                    ownedCount={userMachines.filter((um) => um.machine_id === m.id && um.status === "active").length}
                    balance={balance}
                    busy={buying === m.id}
                    onBuy={() => setConfirmMachine(m)}
                  />
                </Reveal>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div>
          {userMachines.length === 0 ? (
            <div className="card max-w-lg overflow-hidden !px-5 !py-10 text-center">
              <CategoryOrbit core={<OrbitCore />} />
              <p className="mt-6 text-base font-semibold text-metal-900">{t("app.machines.mineEmptyTitle")}</p>
              <p className="mx-auto mt-1 mb-5 max-w-sm text-sm text-metal-500">{t("app.machines.mineEmptyBody")}</p>
              <button type="button" onClick={() => setTab("browse")} className="btn-primary text-sm !py-2.5 !px-5">
                {t("app.machines.mineEmptyCta")}
                <Chevron />
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
              {userMachines.map((um: UserMachine, i: number) => (
                <Reveal key={um.id} delay={Math.min(i, 5) * 80} className="h-full">
                  <OwnedMachineCard um={um} index={i} />
                </Reveal>
              ))}
            </div>
          )}
        </div>
      )}

      {confirmMachine && (
        <BuyConfirmDialog
          machine={confirmMachine}
          busy={buying === confirmMachine.id}
          onCancel={() => setConfirmMachine(null)}
          onConfirm={async () => {
            await buyMachine(confirmMachine);
            setConfirmMachine(null);
          }}
        />
      )}
    </div>
  );
}

/**
 * Last stop before the RPC runs: the full cost breakdown and the capital-at-risk
 * line, so nobody buys a machine without seeing what it pays and what it risks.
 */
function BuyConfirmDialog({
  machine,
  busy,
  onCancel,
  onConfirm,
}: {
  machine: Machine;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useT();
  const term = machine.term_cycles ?? 12;
  const perCycle = perCyclePayout(machine);
  const totalOverTerm = perCycle * term;
  const category = categoryOf(machine.category);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="buy-confirm-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-metal-900/55 p-0 backdrop-blur-sm animate-nx-fade sm:items-center sm:p-4"
      onClick={(e) => { if (e.target === e.currentTarget && !busy) onCancel(); }}
    >
      <div
        className="card w-full max-h-[92vh] overflow-y-auto !p-0 rounded-b-none! rounded-t-2xl! animate-nx-rise sm:max-w-md sm:rounded-2xl!"
        style={categoryVars(category)}
      >
        {/* Header in the sector's colours; a dark scrim keeps the white title readable on every palette. */}
        <MachineArt category={category} className="h-36 sm:h-40">
          <div aria-hidden="true" className="absolute inset-0 bg-linear-to-t from-black/60 via-black/20 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-5">
            {category && <ArtLabel category={category} />}
            <h2 id="buy-confirm-title" className="mt-2 text-lg font-semibold text-white">{t("invest.machineConfirm.title")}</h2>
            <p className="mt-0.5 truncate text-sm text-white/90">{machine.name}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label={t("common.action.close")}
            className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full text-white transition-colors hover:bg-black/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/25">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </span>
          </button>
        </MachineArt>

        <div className="p-5 sm:p-6">
          <div className={`divide-y divide-metal-100 rounded-xl px-4 ${v.tint}`}>
            <div className="flex justify-between gap-4 py-3 text-sm">
              <span className="text-metal-600">{t("app.machines.price")}</span>
              <span className="font-semibold tabular-nums text-metal-900">{formatMoney(machine.price_cents)}</span>
            </div>
            <div className="flex justify-between gap-4 py-3 text-sm">
              <span className="text-metal-600">{t("app.machines.returnPerCycle")}</span>
              <span className={`font-semibold tabular-nums ${v.ink}`}>{formatMoney(perCycle)}</span>
            </div>
            <div className="flex justify-between gap-4 py-3 text-sm">
              <span className="text-metal-600">{t("invest.machineConfirm.totalOverTerm", { cycles: term })}</span>
              <span className={`font-semibold tabular-nums ${v.ink}`}>{formatMoney(totalOverTerm)}</span>
            </div>
            <div className="flex justify-between gap-4 py-3 text-sm">
              <span className="text-metal-600">{t("app.machines.capital")}</span>
              <span className="text-right text-metal-700">{t("app.machines.capitalReturned")}</span>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-900">
            <p>{t("app.dashboard.portfolioRisk")}</p>
            <Link href="/legal/risks" className="mt-1.5 inline-flex min-h-8 items-center font-semibold underline underline-offset-2 hover:text-amber-950">
              {t("invest.machineConfirm.riskLink")}
            </Link>
          </div>

          <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row">
            <button type="button" onClick={onCancel} disabled={busy} className="btn-secondary w-full sm:flex-1">
              {t("common.action.cancel")}
            </button>
            <button type="button" onClick={onConfirm} disabled={busy} className={`${v.buy} sm:flex-1`}>
              {busy ? t("app.machines.buying") : t("invest.machineConfirm.confirm")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
