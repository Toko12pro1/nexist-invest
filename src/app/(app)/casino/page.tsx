"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";

const GAME_META: Record<string, { title: string; desc: string; color: string; icon: ReactNode }> = {
  dice: {
    title: "Dice",
    desc: "Roll over or under a target number. Adjust risk and reward with the slider.",
    color: "emerald",
    icon: (
      <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 7.5l-9-5.25L3 7.5m18 0l-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9" />
      </svg>
    ),
  },
  coinflip: {
    title: "Coin Flip",
    desc: "Heads or tails — classic 50/50 odds with near-2x payout.",
    color: "gold",
    icon: (
      <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  },
  mines: {
    title: "Mines",
    desc: "Reveal tiles on a 5×5 grid. Avoid hidden mines. Cash out anytime for increasing multiplier.",
    color: "red",
    icon: (
      <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z" />
      </svg>
    ),
  },
  roulette: {
    title: "Roulette",
    desc: "Bet on red, black, green, odd, even, or exact numbers. Classic wheel action.",
    color: "purple",
    icon: (
      <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z" />
      </svg>
    ),
  },
};

const COLORS: Record<string, { bg: string; border: string; text: string; badge: string }> = {
  emerald: { bg: "bg-emerald-500/10", border: "border-emerald-500/20", text: "text-emerald-400", badge: "bg-emerald-500/15 text-emerald-400" },
  gold: { bg: "bg-gold-500/10", border: "border-gold-500/20", text: "text-gold-400", badge: "bg-gold-500/15 text-gold-400" },
  red: { bg: "bg-red-500/10", border: "border-red-500/20", text: "text-red-400", badge: "bg-red-500/15 text-red-400" },
  purple: { bg: "bg-purple-500/10", border: "border-purple-500/20", text: "text-purple-400", badge: "bg-purple-500/15 text-purple-400" },
};

export default function CasinoPage() {
  const [balance, setBalance] = useState(0);
  const [stats, setStats] = useState({ totalBets: 0, totalWon: 0 });

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const [walletRes, roundsRes] = await Promise.all([
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
        supabase.from("casino_rounds").select("stake_cents, payout_cents").eq("user_id", user.id),
      ]);

      setBalance(walletRes.data?.balance_cents || 0);
      const rounds = roundsRes.data || [];
      setStats({
        totalBets: rounds.reduce((s, r) => s + r.stake_cents, 0),
        totalWon: rounds.reduce((s, r) => s + r.payout_cents, 0),
      });
    }
    load();
  }, []);

  const slugs = ["dice", "coinflip", "mines", "roulette"];

  return (
    <div>
      <div className="page-header">
        <h1>Casino</h1>
        <p>Provably fair games. All results are verifiable using server and client seeds.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        <div className="card text-center">
          <div className="text-xs text-navy-400 mb-1">Balance</div>
          <div className="stat-value text-white">{formatMoney(balance)}</div>
        </div>
        <div className="card text-center">
          <div className="text-xs text-navy-400 mb-1">Total Wagered</div>
          <div className="stat-value text-navy-200">{formatMoney(stats.totalBets)}</div>
        </div>
        <div className="card text-center">
          <div className="text-xs text-navy-400 mb-1">Total Won</div>
          <div className="stat-value text-emerald-400">{formatMoney(stats.totalWon)}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        {slugs.map((slug) => {
          const meta = GAME_META[slug];
          const c = COLORS[meta.color];
          return (
            <Link key={slug} href={`/casino/${slug}`} className="group">
              <div className={`card-hover relative overflow-hidden ${c.bg} ${c.border} border`}>
                <div className="flex items-start gap-4">
                  <div className={`shrink-0 p-3 rounded-xl ${c.bg} ${c.text}`}>
                    {meta.icon}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="font-heading font-bold text-white text-lg">{meta.title}</h3>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${c.badge}`}>Provably Fair</span>
                    </div>
                    <p className="text-sm text-navy-300 leading-relaxed">{meta.desc}</p>
                  </div>
                  <svg className={`w-5 h-5 mt-1 shrink-0 ${c.text} opacity-0 group-hover:opacity-100 transition-opacity`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                  </svg>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
