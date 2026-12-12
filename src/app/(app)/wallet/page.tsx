"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDateTime } from "@/lib/utils";

interface LedgerEntry {
  id: number;
  amount_cents: number;
  balance_after_cents: number;
  entry_type: string;
  created_at: string;
}

export default function WalletPage() {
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

  function entryLabel(type: string) {
    return type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }

  const entryTypes = ["all", ...new Set(entries.map((e) => e.entry_type))];
  const filtered = filter === "all" ? entries : entries.filter((e) => e.entry_type === filter);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <h1>Wallet</h1>
        <p>Complete ledger of every transaction on your account.</p>
      </div>

      <div className="card mb-6 flex items-center justify-between">
        <div>
          <div className="text-xs text-navy-400 uppercase tracking-wider mb-1">Current Balance</div>
          <div className="stat-value text-white">{formatMoney(balance)}</div>
        </div>
      </div>

      <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-2">
        {entryTypes.map((type) => (
          <button
            key={type}
            onClick={() => setFilter(type)}
            className={`whitespace-nowrap px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              filter === type
                ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/20"
                : "bg-navy-800 text-navy-300 border border-navy-700 hover:text-white"
            }`}
          >
            {type === "all" ? "All" : entryLabel(type)}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="card"><p className="text-sm text-navy-400">No transactions found.</p></div>
      ) : (
        <div className="card !p-0 table-container">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Amount</th>
                <th>Balance After</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((entry) => (
                <tr key={entry.id}>
                  <td className="whitespace-nowrap">{formatDateTime(entry.created_at)}</td>
                  <td>{entryLabel(entry.entry_type)}</td>
                  <td className={`font-semibold ${entry.amount_cents >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                    {entry.amount_cents >= 0 ? "+" : ""}{formatMoney(entry.amount_cents)}
                  </td>
                  <td className="text-navy-200">{formatMoney(entry.balance_after_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
