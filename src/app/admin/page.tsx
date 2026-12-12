"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";

interface KPIs {
  totalUsers: number;
  totalDeposits: number;
  pendingDeposits: number;
  totalWithdrawals: number;
  pendingWithdrawals: number;
  totalLiabilities: number;
  activeMachines: number;
  casinoGGR: number;
}

export default function AdminOverviewPage() {
  const [kpis, setKpis] = useState<KPIs | null>(null);

  useEffect(() => {
    async function load() {
      const supabase = createClient();

      const [usersRes, depositsRes, pendingDepsRes, withdrawalsRes, pendingWdRes, walletsRes, machinesRes, casinoRoundsRes] = await Promise.all([
        supabase.from("profiles").select("id", { count: "exact", head: true }),
        supabase.from("deposits").select("amount_cents").eq("status", "approved"),
        supabase.from("deposits").select("id", { count: "exact", head: true }).eq("status", "pending"),
        supabase.from("withdrawals").select("amount_cents").in("status", ["approved", "paid"]),
        supabase.from("withdrawals").select("id", { count: "exact", head: true }).eq("status", "requested"),
        supabase.from("wallets").select("balance_cents"),
        supabase.from("user_machines").select("id", { count: "exact", head: true }).eq("status", "active"),
        supabase.from("casino_rounds").select("stake_cents, payout_cents"),
      ]);

      const totalDeposits = (depositsRes.data || []).reduce((s, d) => s + d.amount_cents, 0);
      const totalWithdrawals = (withdrawalsRes.data || []).reduce((s, w) => s + w.amount_cents, 0);
      const totalLiabilities = (walletsRes.data || []).reduce((s, w) => s + w.balance_cents, 0);
      const casinoStakes = (casinoRoundsRes.data || []).reduce((s, r) => s + r.stake_cents, 0);
      const casinoPayouts = (casinoRoundsRes.data || []).reduce((s, r) => s + r.payout_cents, 0);

      setKpis({
        totalUsers: usersRes.count || 0,
        totalDeposits,
        pendingDeposits: pendingDepsRes.count || 0,
        totalWithdrawals,
        pendingWithdrawals: pendingWdRes.count || 0,
        totalLiabilities,
        activeMachines: machinesRes.count || 0,
        casinoGGR: casinoStakes - casinoPayouts,
      });
    }
    load();
  }, []);

  if (!kpis) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-gold-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const reserveRatio = kpis.totalDeposits > 0
    ? ((kpis.totalDeposits - kpis.totalWithdrawals) / kpis.totalLiabilities * 100) || 0
    : 0;

  const cards = [
    { label: "Total Users", value: kpis.totalUsers.toLocaleString(), color: "text-white" },
    { label: "Total Deposits", value: formatMoney(kpis.totalDeposits), color: "text-emerald-400" },
    { label: "Pending Deposits", value: String(kpis.pendingDeposits), color: kpis.pendingDeposits > 0 ? "text-gold-400" : "text-navy-300" },
    { label: "Total Withdrawals", value: formatMoney(kpis.totalWithdrawals), color: "text-red-400" },
    { label: "Pending Withdrawals", value: String(kpis.pendingWithdrawals), color: kpis.pendingWithdrawals > 0 ? "text-gold-400" : "text-navy-300" },
    { label: "Total Liabilities", value: formatMoney(kpis.totalLiabilities), color: "text-white" },
    { label: "Active Machines", value: String(kpis.activeMachines), color: "text-emerald-400" },
    { label: "Casino GGR", value: formatMoney(kpis.casinoGGR), color: kpis.casinoGGR >= 0 ? "text-emerald-400" : "text-red-400" },
  ];

  return (
    <div>
      <div className="page-header">
        <h1>Admin Overview</h1>
        <p>Platform health and key performance indicators.</p>
      </div>

      {/* Reserve ratio warning */}
      {kpis.totalLiabilities > 0 && reserveRatio < 100 && (
        <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 flex items-start gap-3">
          <svg className="w-5 h-5 text-red-400 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
          </svg>
          <div>
            <div className="text-sm font-semibold text-red-400">Reserve Ratio: {reserveRatio.toFixed(1)}%</div>
            <p className="text-xs text-red-400/80 mt-0.5">Platform reserves are below user liabilities. Review payout and withdrawal schedules.</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {cards.map((card) => (
          <div key={card.label} className="card">
            <div className="text-xs font-medium text-navy-400 uppercase tracking-wider mb-2">{card.label}</div>
            <div className={`text-2xl font-heading font-bold ${card.color}`}>{card.value}</div>
          </div>
        ))}
      </div>

      {/* Quick links */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Review Deposits", href: "/admin/deposits", count: kpis.pendingDeposits },
          { label: "Review Withdrawals", href: "/admin/withdrawals", count: kpis.pendingWithdrawals },
          { label: "Run Payouts", href: "/admin/payouts", count: 0 },
          { label: "View Audit Log", href: "/admin/audit-log", count: 0 },
        ].map((link) => (
          <a key={link.label} href={link.href} className="card-hover text-center">
            <div className="text-sm font-medium text-white mb-1">{link.label}</div>
            {link.count > 0 && (
              <span className="badge-warning">{link.count} pending</span>
            )}
          </a>
        ))}
      </div>
    </div>
  );
}
