"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";

interface DashboardData {
  balance: number;
  totalEarned: number;
  activeMachines: number;
  pendingWithdrawals: number;
  announcements: { id: string; title: string; body: string; publish_at: string }[];
  recentLedger: { id: number; amount_cents: number; entry_type: string; created_at: string }[];
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const [walletRes, machinesRes, withdrawalsRes, announcementsRes, ledgerRes, earningsRes] = await Promise.all([
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
        supabase.from("user_machines").select("id").eq("user_id", user.id).eq("status", "active"),
        supabase.from("withdrawals").select("id").eq("user_id", user.id).eq("status", "requested"),
        supabase.from("announcements").select("id, title, body, publish_at").lte("publish_at", new Date().toISOString()).order("publish_at", { ascending: false }).limit(3),
        supabase.from("ledger_entries").select("id, amount_cents, entry_type, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(8),
        supabase.from("ledger_entries").select("amount_cents").eq("user_id", user.id).in("entry_type", ["machine_payout", "video_reward", "task_reward", "casino_win", "promo_bonus"]),
      ]);

      const totalEarned = (earningsRes.data || []).reduce((sum, e) => sum + e.amount_cents, 0);

      setData({
        balance: walletRes.data?.balance_cents || 0,
        totalEarned,
        activeMachines: machinesRes.data?.length || 0,
        pendingWithdrawals: withdrawalsRes.data?.length || 0,
        announcements: announcementsRes.data || [],
        recentLedger: ledgerRes.data || [],
      });
      setLoading(false);
    }
    load();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!data) return null;

  const statCards = [
    { label: "Balance", value: formatMoney(data.balance), color: "text-white", href: "/wallet" },
    { label: "Total Earned", value: formatMoney(data.totalEarned), color: "text-emerald-400", href: "/wallet" },
    { label: "Active Machines", value: String(data.activeMachines), color: "text-gold-400", href: "/machines" },
    { label: "Pending Withdrawals", value: String(data.pendingWithdrawals), color: "text-navy-200", href: "/withdraw" },
  ];

  function entryLabel(type: string) {
    return type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }

  return (
    <div>
      <div className="page-header">
        <h1>Dashboard</h1>
        <p>Your portfolio at a glance</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {statCards.map((s) => (
          <Link key={s.label} href={s.href} className="card-hover">
            <div className="text-xs font-medium text-navy-400 uppercase tracking-wider mb-2">{s.label}</div>
            <div className={`stat-value ${s.color}`}>{s.value}</div>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Quick actions */}
        <div className="lg:col-span-2 space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: "Deposit", href: "/deposit", cls: "btn-primary" },
              { label: "Buy Machine", href: "/machines", cls: "btn-gold" },
              { label: "Watch Videos", href: "/videos", cls: "btn-secondary" },
              { label: "Withdraw", href: "/withdraw", cls: "btn-secondary" },
            ].map((a) => (
              <Link key={a.label} href={a.href} className={`${a.cls} text-center text-sm !py-2.5`}>
                {a.label}
              </Link>
            ))}
          </div>

          {/* Recent activity */}
          <div className="card">
            <h2 className="text-sm font-semibold text-white mb-4">Recent Activity</h2>
            {data.recentLedger.length === 0 ? (
              <p className="text-sm text-navy-400">No activity yet. Make a deposit to get started.</p>
            ) : (
              <div className="space-y-3">
                {data.recentLedger.map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between py-2 border-b border-navy-800 last:border-0">
                    <div>
                      <div className="text-sm text-navy-200">{entryLabel(entry.entry_type)}</div>
                      <div className="text-xs text-navy-500">{new Date(entry.created_at).toLocaleDateString()}</div>
                    </div>
                    <span className={`text-sm font-semibold ${entry.amount_cents >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {entry.amount_cents >= 0 ? "+" : ""}{formatMoney(entry.amount_cents)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Announcements */}
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-white">Announcements</h2>
          {data.announcements.length === 0 ? (
            <div className="card">
              <p className="text-sm text-navy-400">No announcements at this time.</p>
            </div>
          ) : (
            data.announcements.map((a) => (
              <div key={a.id} className="card border-l-2 border-l-gold-500">
                <h3 className="text-sm font-semibold text-white mb-1">{a.title}</h3>
                <p className="text-xs text-navy-300 leading-relaxed">{a.body}</p>
                <div className="text-xs text-navy-500 mt-2">{new Date(a.publish_at).toLocaleDateString()}</div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
