"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDateTime } from "@/lib/utils";
import { useT } from "@/i18n/LanguageProvider";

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

export default function WalletPage() {
  const t = useT();
  const [balance, setBalance] = useState(0);
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");

  useEffect(() => { load(); }, []);

  async function load() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const [walletRes, ledgerRes] = await Promise.all([
      supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
      supabase.from("ledger_entries").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
    ]);

    setBalance(walletRes.data?.balance_cents || 0);
    setEntries(ledgerRes.data || []);
    setLoading(false);
  }

  const entryTypes = ["all", ...new Set(entries.map((e) => e.entry_type))];
  const filtered = filter === "all" ? entries : entries.filter((e) => e.entry_type === filter);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <h1>{t("app.wallet.title")}</h1>
        <p>{t("app.wallet.subtitle")}</p>
      </div>

      <div className="card mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <span className="w-11 h-11 shrink-0 rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/10 flex items-center justify-center">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a2.25 2.25 0 00-2.25-2.25H15a3 3 0 110-6h5.25A2.25 2.25 0 0121 6v6zm0 0v6a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 18V6a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 6m-19.5 6h19.5m-16.5 0h.008v.008H4.5V12z" />
            </svg>
          </span>
          <div>
            <div className="text-xs font-medium text-metal-500 uppercase tracking-wider mb-1">{t("app.wallet.currentBalance")}</div>
            <div className="text-3xl font-semibold tracking-tight tabular-nums text-metal-900">{formatMoney(balance)}</div>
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
            className={`whitespace-nowrap px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors ${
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
        <div className="card text-center py-10">
          <div className="mx-auto mb-3 w-11 h-11 rounded-full bg-metal-50 text-metal-500 flex items-center justify-center">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 12h16.5m-16.5 3.75h16.5M3.75 19.5h16.5M5.625 4.5h12.75a1.875 1.875 0 010 3.75H5.625a1.875 1.875 0 010-3.75z" />
            </svg>
          </div>
          <p className="text-sm font-medium text-metal-900">{t("app.wallet.emptyTitle")}</p>
          <p className="text-sm text-metal-500 mt-1 mb-5">{t("app.wallet.emptyBody")}</p>
          <Link href="/deposit" className="btn-primary inline-block text-sm !py-2.5 !px-5">{t("app.wallet.emptyCta")}</Link>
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
              {filtered.map((entry) => (
                <tr key={entry.id}>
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
