"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import Reveal from "@/components/motion/Reveal";
import { AdminIcon, SectionTitle, Spinner, type IconName } from "./_components/ui";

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

type Tone = "metal" | "emerald" | "amber" | "red";

const TONE_CHIP: Record<Tone, string> = {
  metal: "bg-metal-100 text-metal-600 ring-metal-500/10",
  emerald: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
  amber: "bg-amber-50 text-amber-700 ring-amber-600/20",
  red: "bg-red-50 text-red-700 ring-red-600/15",
};

/** Below this reserve ratio (in %) the warning escalates from amber to red. Display only. */
const RESERVE_CRITICAL_PCT = 50;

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
    return <Spinner />;
  }

  const reserveRatio = kpis.totalDeposits > 0
    ? ((kpis.totalDeposits - kpis.totalWithdrawals) / kpis.totalLiabilities * 100) || 0
    : 0;

  const showReserveWarning = kpis.totalLiabilities > 0 && reserveRatio < 100;
  const reserveCritical = reserveRatio < RESERVE_CRITICAL_PCT;
  const reserveBar = Math.max(0, Math.min(100, reserveRatio));

  const cards: { label: string; value: string; hint: string; icon: IconName; tone: Tone; valueClass?: string }[] = [
    { label: "Total Users", value: kpis.totalUsers.toLocaleString(), hint: "Registered accounts", icon: "users", tone: "metal" },
    { label: "Total Deposits", value: formatMoney(kpis.totalDeposits), hint: "Approved, all time", icon: "deposits", tone: "emerald" },
    {
      label: "Pending Deposits",
      value: String(kpis.pendingDeposits),
      hint: kpis.pendingDeposits > 0 ? "Awaiting review" : "Queue clear",
      icon: "clock",
      tone: kpis.pendingDeposits > 0 ? "amber" : "metal",
      valueClass: kpis.pendingDeposits > 0 ? "text-amber-800" : undefined,
    },
    { label: "Total Withdrawals", value: formatMoney(kpis.totalWithdrawals), hint: "Approved and paid", icon: "withdrawals", tone: "red" },
    {
      label: "Pending Withdrawals",
      value: String(kpis.pendingWithdrawals),
      hint: kpis.pendingWithdrawals > 0 ? "Awaiting review" : "Queue clear",
      icon: "clock",
      tone: kpis.pendingWithdrawals > 0 ? "amber" : "metal",
      valueClass: kpis.pendingWithdrawals > 0 ? "text-amber-800" : undefined,
    },
    { label: "Total Liabilities", value: formatMoney(kpis.totalLiabilities), hint: "Sum of user wallet balances", icon: "scale", tone: "metal" },
    { label: "Active Machines", value: String(kpis.activeMachines), hint: "Running user machines", icon: "machines", tone: "emerald" },
    {
      label: "Casino GGR",
      value: formatMoney(kpis.casinoGGR),
      hint: "Stakes minus payouts",
      icon: "casino",
      tone: kpis.casinoGGR >= 0 ? "emerald" : "red",
      valueClass: kpis.casinoGGR >= 0 ? undefined : "text-red-700",
    },
  ];

  const quickLinks: { label: string; href: string; count: number; icon: IconName }[] = [
    { label: "Review Deposits", href: "/admin/deposits", count: kpis.pendingDeposits, icon: "deposits" },
    { label: "Review Withdrawals", href: "/admin/withdrawals", count: kpis.pendingWithdrawals, icon: "withdrawals" },
    { label: "Run Payouts", href: "/admin/payouts", count: 0, icon: "payouts" },
    { label: "View Audit Log", href: "/admin/audit-log", count: 0, icon: "log" },
  ];

  return (
    <div>
      <div className="page-header">
        <h1>Admin Overview</h1>
        <p>Platform health and key performance indicators.</p>
      </div>

      {/* Reserve ratio warning */}
      {showReserveWarning && (
        <div
          role={reserveCritical ? "alert" : "status"}
          className={`mb-6 rounded-2xl border p-4 sm:p-5 flex items-start gap-4 ${
            reserveCritical ? "bg-red-50 border-red-200" : "bg-amber-50 border-amber-200"
          }`}
        >
          <div
            className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${
              reserveCritical ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"
            }`}
          >
            <AdminIcon name="warning" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <div className={`text-sm font-semibold ${reserveCritical ? "text-red-800" : "text-amber-900"}`}>
                {reserveCritical ? "Reserve ratio critical" : "Reserve ratio low"}
              </div>
              <div className={`text-lg font-semibold tabular-nums ${reserveCritical ? "text-red-800" : "text-amber-900"}`}>
                {reserveRatio.toFixed(1)}%
              </div>
            </div>
            <p className={`text-sm mt-0.5 ${reserveCritical ? "text-red-700" : "text-amber-800"}`}>
              Platform reserves are below user liabilities. Review payout and withdrawal schedules.
            </p>
            <div className="mt-3 flex items-center gap-3">
              <div className={`h-1.5 flex-1 rounded-full overflow-hidden ${reserveCritical ? "bg-red-100" : "bg-amber-100"}`}>
                <div
                  className={`h-full rounded-full ${reserveCritical ? "bg-red-600" : "bg-amber-500"}`}
                  style={{ width: `${reserveBar}%` }}
                />
              </div>
              <span className={`text-xs font-medium whitespace-nowrap ${reserveCritical ? "text-red-700" : "text-amber-800"}`}>
                Target 100%
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-10">
        {cards.map((card, i) => (
          <Reveal key={card.label} delay={i * 50} className="h-full">
            <div className="card p-5 h-full">
              <div className="flex items-start justify-between gap-3">
                <div className="text-xs font-semibold text-metal-500 uppercase tracking-wider pt-1">{card.label}</div>
                <div className={`w-9 h-9 shrink-0 rounded-xl ring-1 flex items-center justify-center ${TONE_CHIP[card.tone]}`}>
                  <AdminIcon name={card.icon} className="w-4.5 h-4.5" />
                </div>
              </div>
              <div className={`mt-3 text-2xl font-heading font-semibold tracking-tight tabular-nums ${card.valueClass ?? "text-metal-900"}`}>
                {card.value}
              </div>
              <div className="mt-1 text-xs text-metal-500">{card.hint}</div>
            </div>
          </Reveal>
        ))}
      </div>

      {/* Quick links */}
      <SectionTitle className="mb-3">Quick actions</SectionTitle>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {quickLinks.map((link) => (
          <a key={link.label} href={link.href} className="card-hover group p-4 flex items-center gap-3">
            <div className="w-9 h-9 shrink-0 rounded-xl bg-metal-50 ring-1 ring-metal-100 text-metal-600 flex items-center justify-center group-hover:text-metal-900">
              <AdminIcon name={link.icon} className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-metal-900">{link.label}</div>
              {link.count > 0 && <span className="badge-warning mt-1">{link.count} pending</span>}
            </div>
            <AdminIcon name="arrow-right" className="w-4 h-4 shrink-0 text-metal-500 transition-transform group-hover:translate-x-0.5 group-hover:text-metal-900" />
          </a>
        ))}
      </div>
    </div>
  );
}
