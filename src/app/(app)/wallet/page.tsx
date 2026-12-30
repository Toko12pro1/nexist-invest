"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { readRoleHint } from "@/components/referral/roles";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDateTime } from "@/lib/utils";
import { useT } from "@/i18n/LanguageProvider";
import { friendlyError } from "@/lib/friendly-error";
import CountUp from "@/components/motion/CountUp";

interface LedgerEntry {
  id: number;
  amount_cents: number;
  balance_after_cents: number;
  entry_type: string;
  created_at: string;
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

function Icon({ d, className = "w-4 h-4" }: { d: string; className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}

const ENTRY_ICON_PATHS = {
  arrowIn: "M19.5 4.5l-15 15m0 0h11.25m-11.25 0V8.25",
  arrowOut: "M4.5 19.5l15-15m0 0H8.25m11.25 0v11.25",
  cpu: "M8.25 3v1.5M4.5 8.25H3m18 0h-1.5M4.5 12H3m18 0h-1.5m-15 3.75H3m18 0h-1.5M8.25 19.5V21M12 3v1.5m0 15V21m3.75-18v1.5m0 15V21m-9-1.5h10.5a2.25 2.25 0 002.25-2.25V6.75a2.25 2.25 0 00-2.25-2.25H6.75A2.25 2.25 0 004.5 6.75v10.5a2.25 2.25 0 002.25 2.25z",
  trend: "M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941",
  play: "M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.985V5.653z",
  check: "M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  dice: "M21 7.5l-9-5.25L3 7.5m18 0l-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9",
  gift: "M12 7.5v13.5m0-13.5h-3.75A2.25 2.25 0 016 5.25v0A2.25 2.25 0 018.25 3c1.636 0 3.088.845 3.75 2.25zm0 0h3.75A2.25 2.25 0 0018 5.25v0A2.25 2.25 0 0015.75 3c-1.636 0-3.088.845-3.75 2.25zm7.5 4.5v8.25a1.5 1.5 0 01-1.5 1.5H6a1.5 1.5 0 01-1.5-1.5V9.75m18 0v-1.5a1.5 1.5 0 00-1.5-1.5H4.5a1.5 1.5 0 00-1.5 1.5v1.5m18 0H3",
  sliders: "M10.5 6h9.75M10.5 6a1.5 1.5 0 11-3 0m3 0a1.5 1.5 0 10-3 0M3.75 6H7.5m9 6h3.75M16.5 12a1.5 1.5 0 11-3 0m3 0a1.5 1.5 0 10-3 0M3.75 12H13.5m-9.75 6H9m-5.25 0a1.5 1.5 0 103 0m-3 0a1.5 1.5 0 013 0m6.75 0H20.25",
};

/** One icon per `ledger_entries.entry_type`, so the mobile ledger reads at a glance. */
const ENTRY_ICON_BY_TYPE: Record<string, string> = {
  deposit: ENTRY_ICON_PATHS.arrowIn,
  withdrawal: ENTRY_ICON_PATHS.arrowOut,
  withdrawal_fee: ENTRY_ICON_PATHS.arrowOut,
  withdrawal_refund: ENTRY_ICON_PATHS.arrowIn,
  machine_purchase: ENTRY_ICON_PATHS.cpu,
  machine_payout: ENTRY_ICON_PATHS.trend,
  machine_capital_return: ENTRY_ICON_PATHS.cpu,
  video_reward: ENTRY_ICON_PATHS.play,
  task_reward: ENTRY_ICON_PATHS.check,
  casino_stake: ENTRY_ICON_PATHS.dice,
  casino_win: ENTRY_ICON_PATHS.dice,
  promo_bonus: ENTRY_ICON_PATHS.gift,
  referral_reward: ENTRY_ICON_PATHS.gift,
  casino_cashback: ENTRY_ICON_PATHS.gift,
  admin_adjustment: ENTRY_ICON_PATHS.sliders,
};

/** Falls back to a plain in/out arrow for a type added to the database after this list. */
function entryIconPath(type: string, positive: boolean): string {
  return ENTRY_ICON_BY_TYPE[type] || (positive ? ENTRY_ICON_PATHS.arrowIn : ENTRY_ICON_PATHS.arrowOut);
}

/** Rows fade in one after another; the stagger stops after 12 rows so long lists stay quick. */
const rowStyle = (i: number): CSSProperties => ({ "--nx-i": Math.min(i, 12) }) as CSSProperties;

function Bone({ className }: { className: string }) {
  return <span aria-hidden="true" className={`nx-skeleton block ${className}`} />;
}

/** Same shapes as the loaded wallet, so nothing jumps when the data arrives. */
function WalletSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div className="card mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <Bone className="w-11 h-11 shrink-0 rounded-xl" />
          <div>
            <Bone className="h-3 w-28 rounded-full" />
            <Bone className="mt-2.5 h-8 w-44 rounded-lg" />
          </div>
        </div>
        <div className="flex gap-3">
          <Bone className="h-10 flex-1 sm:flex-none sm:w-28 rounded-xl" />
          <Bone className="h-10 flex-1 sm:flex-none sm:w-28 rounded-xl" />
        </div>
      </div>
      <div className="flex items-center gap-2 mb-4 pb-2">
        {[0, 1, 2].map((i: number) => (
          <Bone key={i} className="h-7 w-20 rounded-full" />
        ))}
      </div>
      <div className="card !p-0">
        {[0, 1, 2, 3, 4].map((i: number) => (
          <div key={i} className="flex items-center justify-between gap-4 px-4 py-4 border-b border-metal-100 last:border-0">
            <Bone className="h-3.5 w-32 rounded-full" />
            <span aria-hidden="true" className="nx-skeleton hidden sm:block h-3.5 w-24 rounded-full" />
            <Bone className="h-3.5 w-20 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function WalletPage() {
  const t = useT();
  const [balance, setBalance] = useState(0);
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [loadError, setLoadError] = useState("");
  // Ambassadors neither deposit nor invest: hide those shortcuts for them.
  const [isAmbassador, setIsAmbassador] = useState(false);

  useEffect(() => { load(); }, []);

  async function load() {
    setLoadError("");
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) setIsAmbassador(readRoleHint(user.id) === "ambassador");
    if (!user) { setLoading(false); return; }

    const [walletRes, ledgerRes] = await Promise.all([
      supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
      supabase.from("ledger_entries").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
    ]);

    // Never show a misleading zero balance or empty ledger when the read failed.
    // PGRST116 = no wallet row yet, which simply means a zero balance.
    const failed = (walletRes.error && walletRes.error.code !== "PGRST116" ? walletRes.error : null) || ledgerRes.error;
    if (failed) setLoadError(friendlyError(t, failed));
    setBalance(walletRes.data?.balance_cents || 0);
    setEntries(ledgerRes.data || []);
    setLoading(false);
  }

  const entryTypes = ["all", ...new Set(entries.map((e) => e.entry_type))];
  const filtered = filter === "all" ? entries : entries.filter((e) => e.entry_type === filter);

  const header = (
    <div className="page-header">
      <h1>{t("app.wallet.title")}</h1>
      <p>{t("app.wallet.subtitle")}</p>
    </div>
  );

  if (loading) {
    return (
      <div>
        {header}
        <WalletSkeleton label={t("common.status.loading")} />
      </div>
    );
  }

  if (loadError) {
    return (
      <div>
        {header}
        <div role="alert" className="card max-w-lg text-center py-10 animate-nx-rise">
          <div className="mx-auto mb-3 w-11 h-11 rounded-full bg-amber-50 text-amber-700 ring-1 ring-amber-600/15 flex items-center justify-center">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
            </svg>
          </div>
          <p className="text-sm font-medium text-metal-900">{t("app.wallet.loadErrorTitle")}</p>
          <p className="text-sm text-metal-500 mt-1 mb-5">{loadError}</p>
          <button
            type="button"
            onClick={() => { setLoading(true); load(); }}
            className="btn-secondary text-sm !py-2.5 !px-5"
          >
            {t("common.action.retry")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      {header}

      <div className="card mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5 animate-nx-rise">
        <div className="flex items-center gap-4">
          <span className="w-11 h-11 shrink-0 rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/10 flex items-center justify-center">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a2.25 2.25 0 00-2.25-2.25H15a3 3 0 110-6h5.25A2.25 2.25 0 0121 6v6zm0 0v6a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 18V6a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 6m-19.5 6h19.5m-16.5 0h.008v.008H4.5V12z" />
            </svg>
          </span>
          <div>
            <div className="text-xs font-medium text-metal-500 uppercase tracking-wider mb-1">{t("app.wallet.currentBalance")}</div>
            <div className="text-3xl font-semibold tracking-tight tabular-nums text-metal-900">
              <CountUp value={balance} format={formatMoney} onceKey="wallet-balance" delayMs={120} durationMs={900} />
            </div>
          </div>
        </div>
        <div className="flex gap-3">
          {!isAmbassador && <Link href="/deposit" className="btn-primary text-sm !py-2.5 !px-5 flex-1 sm:flex-none text-center">{t("common.nav.deposit")}</Link>}
          <Link href="/withdraw" className="btn-secondary text-sm !py-2.5 !px-5 flex-1 sm:flex-none text-center">{t("common.nav.withdraw")}</Link>
        </div>
      </div>

      <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-2" role="group" aria-label={t("app.wallet.filterLabel")}>
        {entryTypes.map((type) => (
          <button
            key={type}
            onClick={() => setFilter(type)}
            aria-pressed={filter === type}
            className={`whitespace-nowrap px-3.5 py-1.5 rounded-full text-xs font-medium border transition duration-200 ease-out active:scale-[0.97] active:duration-75 ${
              filter === type
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : "bg-white text-metal-600 border-metal-200 hover:text-metal-900 hover:border-metal-300"
            }`}
          >
            {type === "all" ? t("app.wallet.filterAll") : entryLabel(t, type)}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="card text-center py-12 animate-nx-rise" style={{ animationDelay: "120ms" }}>
          <div className="relative mx-auto mb-4 w-12 h-12">
            <span aria-hidden="true" className="absolute inset-0 rounded-full bg-emerald-50 ring-1 ring-emerald-600/10" />
            <span className="relative flex w-12 h-12 items-center justify-center text-emerald-700">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 12h16.5m-16.5 3.75h16.5M3.75 19.5h16.5M5.625 4.5h12.75a1.875 1.875 0 010 3.75H5.625a1.875 1.875 0 010-3.75z" />
              </svg>
            </span>
          </div>
          <p className="text-sm font-semibold text-metal-900">{t("app.wallet.emptyTitle")}</p>
          <p className="text-sm text-metal-500 mt-1 mb-6 max-w-sm mx-auto">{t("app.wallet.emptyBody")}</p>
          {!isAmbassador && <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link href="/deposit" className="btn-primary inline-block text-sm !py-2.5 !px-5">{t("app.wallet.emptyCta")}</Link>
            <Link href="/machines" className="btn-secondary inline-block text-sm !py-2.5 !px-5">{t("app.machines.mineEmptyCta")}</Link>
          </div>}
        </div>
      ) : (
        <>
          {/* Phones: a row per entry, with a type icon and the signed amount in color —
              a wide table would either truncate or force horizontal scrolling. */}
          <div className="card !p-0 divide-y divide-metal-100 sm:hidden">
            {filtered.map((entry, i) => {
              const positive = entry.amount_cents >= 0;
              return (
                <div key={entry.id} className="nx-stagger-fade flex items-center gap-3 px-4 py-3.5" style={rowStyle(i)}>
                  <span
                    className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center ${
                      positive ? "bg-emerald-50 text-emerald-700" : "bg-metal-50 text-metal-600"
                    }`}
                  >
                    <Icon d={entryIconPath(entry.entry_type, positive)} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-metal-800 truncate">{entryLabel(t, entry.entry_type)}</div>
                    <div className="text-xs text-metal-500">{formatDateTime(entry.created_at)}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`text-sm font-semibold whitespace-nowrap tabular-nums ${positive ? "text-emerald-700" : "text-metal-900"}`}>
                      {positive ? "+" : ""}{formatMoney(entry.amount_cents)}
                    </div>
                    <div className="text-xs text-metal-500 whitespace-nowrap tabular-nums">{formatMoney(entry.balance_after_cents)}</div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tablets and up: the full table, with both the running balance and more room per row. */}
          <div className="hidden sm:block card !p-0 table-container">
            <table>
              <thead>
                <tr>
                  <th>{t("app.wallet.colDate")}</th>
                  <th>{t("app.wallet.colType")}</th>
                  <th className="!text-right">{t("app.wallet.colAmount")}</th>
                  <th className="!text-right">{t("app.wallet.colBalanceAfter")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((entry, i) => {
                  const positive = entry.amount_cents >= 0;
                  return (
                    <tr key={entry.id} className="nx-stagger-fade" style={rowStyle(i)}>
                      <td className="whitespace-nowrap">{formatDateTime(entry.created_at)}</td>
                      <td className="whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center ${
                              positive ? "bg-emerald-50 text-emerald-700" : "bg-metal-50 text-metal-600"
                            }`}
                          >
                            <Icon d={entryIconPath(entry.entry_type, positive)} className="w-3.5 h-3.5" />
                          </span>
                          {entryLabel(t, entry.entry_type)}
                        </span>
                      </td>
                      <td className={`text-right font-semibold whitespace-nowrap tabular-nums ${positive ? "text-emerald-700" : "text-metal-900"}`}>
                        {positive ? "+" : ""}{formatMoney(entry.amount_cents)}
                      </td>
                      <td className="text-right text-metal-700 whitespace-nowrap tabular-nums">{formatMoney(entry.balance_after_cents)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
