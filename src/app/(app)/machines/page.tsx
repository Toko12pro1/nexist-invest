"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, bpsToPercent, formatDate } from "@/lib/utils";
import Reveal from "@/components/motion/Reveal";
import { useT } from "@/i18n/LanguageProvider";
import { friendlyError } from "@/lib/friendly-error";

/** Must match the machines_category_check constraint (migration 0007). */
type Category = "solar" | "wind" | "hydro" | "biogas" | "mining" | "agriculture" | "real_estate";

const CATEGORY_VALUES: readonly Category[] = ["solar", "wind", "hydro", "biogas", "mining", "agriculture", "real_estate"];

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

/** noteKey: what the sector funds and its main risk, shown on the card (newer sectors only). */
const CATEGORY_META: Record<Category, { labelKey: string; badge: string; tile: string; noteKey?: string }> = {
  solar: {
    labelKey: "app.machines.category.solar",
    badge: "bg-amber-50 text-amber-800 border-amber-200",
    tile: "bg-amber-50 border-amber-200 text-amber-700",
  },
  wind: {
    labelKey: "app.machines.category.wind",
    badge: "bg-sky-50 text-sky-800 border-sky-200",
    tile: "bg-sky-50 border-sky-200 text-sky-700",
  },
  hydro: {
    labelKey: "app.machines.category.hydro",
    badge: "bg-blue-50 text-blue-800 border-blue-200",
    tile: "bg-blue-50 border-blue-200 text-blue-700",
  },
  biogas: {
    labelKey: "app.machines.category.biogas",
    badge: "bg-emerald-50 text-emerald-800 border-emerald-200",
    tile: "bg-emerald-50 border-emerald-200 text-emerald-700",
  },
  mining: {
    labelKey: "app.machines.category.mining",
    badge: "bg-orange-50 text-orange-800 border-orange-200",
    tile: "bg-orange-50 border-orange-200 text-orange-700",
    noteKey: "app.machines.categoryNote.mining",
  },
  agriculture: {
    labelKey: "app.machines.category.agriculture",
    badge: "bg-lime-50 text-lime-800 border-lime-200",
    tile: "bg-lime-50 border-lime-200 text-lime-700",
    noteKey: "app.machines.categoryNote.agriculture",
  },
  real_estate: {
    labelKey: "app.machines.category.real_estate",
    badge: "bg-metal-50 text-metal-800 border-metal-200",
    tile: "bg-metal-50 border-metal-200 text-metal-700",
    noteKey: "app.machines.categoryNote.real_estate",
  },
};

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

function categoryOf(value: string | null | undefined): Category | null {
  return CATEGORY_VALUES.find((c: Category) => c === value) ?? null;
}

/** Whole-francs return paid out at the end of each cycle, floored like the server. */
function perCyclePayout(m: Pick<Machine, "price_cents" | "rate_bps">): number {
  return Math.floor((m.price_cents * m.rate_bps) / 10000);
}

function CategoryIcon({ category, className = "w-5 h-5" }: { category: Category; className?: string }) {
  const common = {
    className,
    fill: "none",
    viewBox: "0 0 24 24",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (category) {
    case "solar":
      return (
        <svg {...common}>
          <path d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z" />
        </svg>
      );
    case "wind":
      return (
        <svg {...common}>
          <path d="M3 8.5h10.5a2.5 2.5 0 10-2.5-2.5" />
          <path d="M3 12.5h15a2.5 2.5 0 11-2.5 2.5" />
          <path d="M3 16.5h7" />
        </svg>
      );
    case "hydro":
      return (
        <svg {...common}>
          <path d="M12 3.5c-2.9 3.7-6 7.1-6 10.5a6 6 0 0012 0c0-3.4-3.1-6.8-6-10.5z" />
          <path d="M9 14.5a3 3 0 003 3" />
        </svg>
      );
    case "biogas":
      return (
        <svg {...common}>
          <path d="M4.5 19.5C4.5 11.2 9.6 5.2 19.5 4.5c-.6 9.9-6.6 15-15 15z" />
          <path d="M4.5 19.5L13 11" />
        </svg>
      );
    case "mining":
      return (
        <svg {...common}>
          <path d="M8.25 3v1.5M4.5 8.25H3m18 0h-1.5M4.5 12H3m18 0h-1.5m-15 3.75H3m18 0h-1.5M8.25 19.5V21M12 3v1.5m0 15V21m3.75-18v1.5m0 15V21m-9-1.5h10.5a2.25 2.25 0 002.25-2.25V6.75a2.25 2.25 0 00-2.25-2.25H6.75A2.25 2.25 0 004.5 6.75v10.5a2.25 2.25 0 002.25 2.25zm.75-12h9v9h-9v-9z" />
        </svg>
      );
    case "agriculture":
      return (
        <svg {...common}>
          <path d="M12 21V10" />
          <path d="M12 13C12 9 9 6.5 5 6.5c0 4 3 6.5 7 6.5z" />
          <path d="M12 10c0-3.5 2.5-6 6.5-6 0 3.5-2.5 6-6.5 6z" />
          <path d="M7.5 21h9" />
        </svg>
      );
    case "real_estate":
      return (
        <svg {...common}>
          <path d="M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" />
        </svg>
      );
  }
}

/** Same pill as the landing page's machine cards: white, emerald icon, ink label. */
function CategoryBadge({ category, overlay = false }: { category: Category; overlay?: boolean }) {
  const t = useT();
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-metal-800 ${
        overlay ? "bg-white/95 shadow-sm backdrop-blur" : "bg-white ring-1 ring-metal-200 shadow-sm shadow-metal-900/5"
      }`}
    >
      <CategoryIcon category={category} className="w-4 h-4 text-emerald-700" />
      {t(CATEGORY_META[category].labelKey)}
    </span>
  );
}

/**
 * Category photo with its badge, as on the landing page. A category this build does
 * not know yet gets a neutral panel instead of another sector's photo.
 */
function CategoryPhoto({ category }: { category: Category | null }) {
  return (
    <div className="relative -mx-6 -mt-6 mb-5 aspect-video overflow-hidden bg-linear-to-br from-metal-200 to-metal-100">
      {category ? (
        <>
          <Image
            src={`/images/machine-${category}.jpg`}
            alt=""
            fill
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover transition-transform duration-700 ease-out-expo group-hover:scale-[1.04]"
          />
          <span className="absolute left-3 top-3">
            <CategoryBadge category={category} overlay />
          </span>
        </>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-metal-400" aria-hidden="true">
          <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
          </svg>
        </div>
      )}
    </div>
  );
}

function Bone({ className }: { className: string }) {
  return <span aria-hidden="true" className={`nx-skeleton block ${className}`} />;
}

/** Card-shaped placeholders while the catalogue loads, so the empty state never flashes. */
function MachinesSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
      <span className="sr-only">{label}</span>
      {[0, 1, 2].map((i: number) => (
        <div key={i} className="card overflow-hidden" aria-hidden="true">
          <Bone className="-mx-6 -mt-6 mb-5 aspect-video !rounded-none" />
          <Bone className="h-4 w-40 rounded-full" />
          <Bone className="mt-4 h-3 w-full rounded-full" />
          <Bone className="mt-2 h-3 w-4/5 rounded-full" />
          <div className="mt-6 space-y-3">
            <Bone className="h-3.5 w-full rounded-full" />
            <Bone className="h-3.5 w-full rounded-full" />
            <Bone className="h-3.5 w-2/3 rounded-full" />
          </div>
          <Bone className="mt-6 h-11 w-full rounded-xl" />
        </div>
      ))}
    </div>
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
    if (!user) return;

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

  return (
    <div>
      <div className="page-header">
        <h1>{t("app.machines.title")}</h1>
        <p>{t("app.machines.subtitle")}</p>
      </div>

      <div role="tablist" aria-label={t("app.machines.tabsLabel")} className="flex items-center gap-1 bg-metal-100/70 border border-metal-100 rounded-xl p-1 w-fit max-w-full mb-8">
        {(["browse", "mine"] as const).map((tabKey) => (
          <button
            key={tabKey}
            role="tab"
            aria-selected={tab === tabKey}
            onClick={() => setTab(tabKey)}
            className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
              tab === tabKey ? "bg-white text-metal-900 shadow-sm ring-1 ring-metal-900/5" : "text-metal-600 hover:text-metal-900"
            }`}
          >
            {tabKey === "browse" ? t("app.machines.tabBrowse") : t("app.machines.tabMine", { count: userMachines.length })}
          </button>
        ))}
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
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-metal-200 bg-white px-4 py-1.5 text-sm text-metal-500">
            {t("app.machines.yourBalance")} <span className="text-metal-900 font-semibold tabular-nums">{formatMoney(balance)}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {machines.map((m, i) => {
              const ownedCount = userMachines.filter((um) => um.machine_id === m.id && um.status === "active").length;
              const canBuy = ownedCount < m.max_per_user && balance >= m.price_cents;
              const category = categoryOf(m.category);
              const term = m.term_cycles ?? 12;
              return (
                <Reveal key={m.id} delay={Math.min(i, 5) * 80} className="h-full">
                <article className="nx-lift card-hover group flex flex-col h-full overflow-hidden">
                  <CategoryPhoto category={category} />
                  <h3 className="text-lg font-semibold tracking-tight text-metal-900 leading-snug mb-3">{m.name}</h3>

                  {m.description && (
                    <p className="text-sm text-metal-600 leading-relaxed mb-4 line-clamp-4">{m.description}</p>
                  )}

                  {category && CATEGORY_META[category].noteKey && (
                    <p className="text-xs text-amber-900 leading-relaxed mb-4 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2">
                      {t(CATEGORY_META[category].noteKey as string)}
                    </p>
                  )}

                  <p className="text-xs text-metal-600 leading-relaxed mb-4 rounded-lg bg-metal-50 border border-metal-100 px-3 py-2">
                    {t("app.machines.rateEvery", { rate: bpsToPercent(m.rate_bps), days: m.period_days })} · {term === 1 ? t("app.machines.cyclesCapitalOne", { count: term }) : t("app.machines.cyclesCapital", { count: term })}
                  </p>

                  <div className="flex-1 divide-y divide-metal-100">
                    <div className="flex justify-between gap-4 text-sm py-2.5 first:pt-0">
                      <span className="text-metal-500">{t("app.machines.price")}</span>
                      <span className="text-metal-900 font-semibold tabular-nums">{formatMoney(m.price_cents)}</span>
                    </div>
                    <div className="flex justify-between gap-4 text-sm py-2.5">
                      <span className="text-metal-500">{t("app.machines.returnPerCycle")}</span>
                      <span className="text-emerald-700 font-semibold tabular-nums">
                        {formatMoney(perCyclePayout(m))}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4 text-sm py-2.5">
                      <span className="text-metal-500">{t("app.machines.term")}</span>
                      <span className="text-metal-900 font-semibold">{t("app.machines.termValue", { cycles: term, days: m.period_days })}</span>
                    </div>
                    <div className="flex justify-between gap-4 text-sm py-2.5 last:pb-0">
                      <span className="text-metal-500">{t("app.machines.youOwn")}</span>
                      <span className="text-metal-700 tabular-nums">{ownedCount} / {m.max_per_user}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => setConfirmMachine(m)}
                    disabled={!canBuy || buying === m.id}
                    className="btn-primary w-full mt-5 text-sm"
                  >
                    {buying === m.id ? t("app.machines.buying") : !canBuy ? (balance < m.price_cents ? t("app.machines.insufficient") : t("app.machines.maxOwned")) : t("app.machines.buy")}
                  </button>
                </article>
                </Reveal>
              );
            })}
            {machines.length === 0 && (
              <div className="card col-span-full text-center py-10">
                <p className="text-sm font-medium text-metal-900">{t("app.machines.catalogEmptyTitle")}</p>
                <p className="text-sm text-metal-500 mt-1">{t("app.machines.catalogEmptyBody")}</p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div>
          {userMachines.length === 0 ? (
            <div className="card text-center py-10 max-w-lg">
              <div className="mx-auto mb-3 w-11 h-11 rounded-full bg-metal-50 text-metal-500 flex items-center justify-center">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
                </svg>
              </div>
              <p className="text-sm font-medium text-metal-900">{t("app.machines.mineEmptyTitle")}</p>
              <p className="text-sm text-metal-500 mt-1 mb-5">{t("app.machines.mineEmptyBody")}</p>
              <button type="button" onClick={() => setTab("browse")} className="btn-primary text-sm !py-2.5 !px-5">
                {t("app.machines.mineEmptyCta")}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {userMachines.map((um, i) => {
                const category = categoryOf(um.machines?.category);
                const term = Math.max(1, um.term_cycles ?? 12);
                const completed = um.status === "completed";
                const paid = completed ? term : Math.min(um.cycles_paid ?? 0, term);
                const progress = Math.round((paid / term) * 100);
                return (
                  <Reveal key={um.id} delay={Math.min(i, 5) * 80} className="h-full">
                  <article className="nx-lift card-hover h-full">
                    <div className="flex items-start justify-between gap-3 mb-4">
                      <div className="min-w-0">
                        <h3 className="font-semibold text-metal-900 leading-snug">{um.machines?.name || t("app.machines.unnamed")}</h3>
                        {category && <div className="mt-2"><CategoryBadge category={category} /></div>}
                      </div>
                      {completed ? (
                        <span className="badge-neutral shrink-0">{t("common.status.completed")}</span>
                      ) : (
                        <span className={`shrink-0 ${um.status === "active" ? "badge-success" : "badge-neutral"}`}>{statusLabel(t, um.status)}</span>
                      )}
                    </div>

                    <div className="mb-4">
                      <div className="flex justify-between text-xs mb-1.5">
                        <span className="text-metal-700 font-medium">{t("app.machines.cycleOf", { current: paid, total: term })}</span>
                        <span className="text-metal-500 tabular-nums">{progress}%</span>
                      </div>
                      <div
                        className="h-2 rounded-full bg-metal-100 overflow-hidden"
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={term}
                        aria-valuenow={paid}
                        aria-label={t("app.machines.cycleOf", { current: paid, total: term })}
                      >
                        {/* Real width, then scaleX 0 → 1 from the left (transform only). */}
                        <div
                          className={`h-full rounded-full origin-left animate-nx-grow-x ${completed ? "bg-metal-400" : "bg-emerald-600"}`}
                          style={{ width: `${progress}%`, animationDelay: `${200 + Math.min(i, 5) * 80}ms` }}
                        />
                      </div>
                      {um.status === "active" && !completed && (
                        <p className="mt-2 flex items-center justify-between gap-3 text-xs">
                          <span className="text-metal-500">{t("app.machines.nextPayout")}</span>
                          <span className="inline-flex items-center gap-1.5 font-semibold text-metal-800">
                            <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            {formatDate(um.next_payout_at)}
                          </span>
                        </p>
                      )}
                    </div>

                    <div className="space-y-2.5 text-sm">
                      <div className="flex justify-between gap-4">
                        <span className="text-metal-500">{t("app.machines.invested")}</span>
                        <span className="text-metal-900 font-semibold tabular-nums">{formatMoney(um.price_paid_cents)}</span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-metal-500">{t("app.machines.rate")}</span>
                        <span className="text-emerald-700 font-semibold text-right">{t("app.machines.rateEvery", { rate: bpsToPercent(um.rate_bps), days: um.period_days })}</span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-metal-500">{t("app.machines.started")}</span>
                        <span className="text-metal-700">{formatDate(um.started_at)}</span>
                      </div>
                      {completed && (
                        <div className="flex justify-between gap-4">
                          <span className="text-metal-500">{t("app.machines.capital")}</span>
                          <span className="text-metal-700 text-right">{t("app.machines.capitalReturned")}</span>
                        </div>
                      )}
                    </div>
                  </article>
                  </Reveal>
                );
              })}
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
      <div className="card w-full max-h-[92vh] overflow-y-auto rounded-b-none! rounded-t-2xl! animate-nx-rise sm:max-w-md sm:rounded-2xl!">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {category && <div className="mb-2"><CategoryBadge category={category} /></div>}
            <h2 id="buy-confirm-title" className="text-lg font-semibold text-metal-900">{t("invest.machineConfirm.title")}</h2>
            <p className="mt-0.5 truncate text-sm text-metal-500">{machine.name}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label={t("common.action.close")}
            className="-m-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-metal-500 transition-colors hover:bg-metal-100 hover:text-metal-900"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="mt-5 divide-y divide-metal-100 rounded-xl border border-metal-100 bg-metal-50/60 px-4">
          <div className="flex justify-between gap-4 py-3 text-sm">
            <span className="text-metal-500">{t("app.machines.price")}</span>
            <span className="font-semibold tabular-nums text-metal-900">{formatMoney(machine.price_cents)}</span>
          </div>
          <div className="flex justify-between gap-4 py-3 text-sm">
            <span className="text-metal-500">{t("app.machines.returnPerCycle")}</span>
            <span className="font-semibold tabular-nums text-emerald-700">{formatMoney(perCycle)}</span>
          </div>
          <div className="flex justify-between gap-4 py-3 text-sm">
            <span className="text-metal-500">{t("invest.machineConfirm.totalOverTerm", { cycles: term })}</span>
            <span className="font-semibold tabular-nums text-emerald-700">{formatMoney(totalOverTerm)}</span>
          </div>
          <div className="flex justify-between gap-4 py-3 text-sm">
            <span className="text-metal-500">{t("app.machines.capital")}</span>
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
          <button type="button" onClick={onConfirm} disabled={busy} className="btn-primary w-full sm:flex-1">
            {busy ? t("app.machines.buying") : t("invest.machineConfirm.confirm")}
          </button>
        </div>
      </div>
    </div>
  );
}
