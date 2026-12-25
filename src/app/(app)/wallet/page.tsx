"use client";

import { useEffect, useState, type CSSProperties } from "react";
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

  useEffect(() => { load(); }, []);

  async function load() {
    setLoadError("");
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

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
          <Link href="/deposit" className="btn-primary text-sm !py-2.5 !px-5 flex-1 sm:flex-none text-center">{t("common.nav.deposit")}</Link>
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
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link href="/deposit" className="btn-primary inline-block text-sm !py-2.5 !px-5">{t("app.wallet.emptyCta")}</Link>
            <Link href="/machines" className="btn-secondary inline-block text-sm !py-2.5 !px-5">{t("app.machines.mineEmptyCta")}</Link>
          </div>
        </div>
      ) : (
        <div className="card !p-0 table-container">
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
              {filtered.map((entry, i) => (
                <tr key={entry.id} className="nx-stagger-fade" style={rowStyle(i)}>
                  <td className="whitespace-nowrap">{formatDateTime(entry.created_at)}</td>
                  <td className="whitespace-nowrap">{entryLabel(t, entry.entry_type)}</td>
                  <td className={`text-right font-semibold whitespace-nowrap tabular-nums ${entry.amount_cents >= 0 ? "text-emerald-700" : "text-metal-900"}`}>
                    {entry.amount_cents >= 0 ? "+" : ""}{formatMoney(entry.amount_cents)}
                  </td>
                  <td className="text-right text-metal-700 whitespace-nowrap tabular-nums">{formatMoney(entry.balance_after_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
