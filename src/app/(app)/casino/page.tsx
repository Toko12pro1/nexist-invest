"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { useT } from "@/i18n/LanguageProvider";
import Reveal from "@/components/motion/Reveal";
import styles from "./casino.module.css";

type Accent = "emerald" | "amber" | "red" | "violet" | "sky";

/* Copy for each card lives in the casino dictionary; only the slug, accent and
   icon are fixed here. */
const GAME_META: Record<string, { accent: Accent; icon: ReactNode }> = {
  dice: {
    accent: "emerald",
    icon: (
      <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 7.5l-9-5.25L3 7.5m18 0l-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9" />
      </svg>
    ),
  },
  coinflip: {
    accent: "amber",
    icon: (
      <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  },
  mines: {
    accent: "red",
    icon: (
      <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z" />
      </svg>
    ),
  },
  roulette: {
    accent: "violet",
    icon: (
      <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z" />
      </svg>
    ),
  },
  wheel: {
    accent: "sky",
    icon: (
      <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path strokeLinecap="round" d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" />
      </svg>
    ),
  },
};

/* Full class strings so Tailwind can see every one of them. */
const ACCENTS: Record<Accent, { tile: string; chip: string; bar: string; link: string; hover: string; ring: string }> = {
  emerald: {
    tile: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
    chip: "bg-emerald-50 text-emerald-800 ring-emerald-600/15",
    bar: "bg-emerald-600",
    link: "text-emerald-700",
    hover: "hover:border-emerald-200",
    ring: "focus-visible:ring-emerald-600/25",
  },
  amber: {
    tile: "bg-amber-50 text-amber-700 ring-amber-600/20",
    chip: "bg-amber-50 text-amber-800 ring-amber-600/20",
    bar: "bg-amber-500",
    link: "text-amber-800",
    hover: "hover:border-amber-200",
    ring: "focus-visible:ring-amber-600/25",
  },
  red: {
    tile: "bg-red-50 text-red-700 ring-red-600/15",
    chip: "bg-red-50 text-red-700 ring-red-600/15",
    bar: "bg-red-600",
    link: "text-red-700",
    hover: "hover:border-red-200",
    ring: "focus-visible:ring-red-600/25",
  },
  violet: {
    tile: "bg-violet-50 text-violet-700 ring-violet-600/15",
    chip: "bg-violet-50 text-violet-700 ring-violet-600/15",
    bar: "bg-violet-600",
    link: "text-violet-700",
    hover: "hover:border-violet-200",
    ring: "focus-visible:ring-violet-600/25",
  },
  sky: {
    tile: "bg-sky-50 text-sky-700 ring-sky-600/15",
    chip: "bg-sky-50 text-sky-800 ring-sky-600/15",
    bar: "bg-sky-600",
    link: "text-sky-700",
    hover: "hover:border-sky-200",
    ring: "focus-visible:ring-sky-600/25",
  },
};

export default function CasinoPage() {
  const t = useT();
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

  const slugs = ["dice", "coinflip", "mines", "roulette", "wheel"];

  // Show the honest bottom line (payouts minus stakes), not gross winnings next to a green colour.
  const net = stats.totalWon - stats.totalBets;
  const statItems: { label: string; value: string; tone: string }[] = [
    { label: t("casino.hub.stat.balance"), value: formatMoney(balance), tone: "text-metal-900" },
    { label: t("casino.hub.stat.wagered"), value: formatMoney(stats.totalBets), tone: "text-metal-700" },
    {
      label: t("casino.hub.stat.net"),
      value: `${net > 0 ? "+" : ""}${formatMoney(net)}`,
      tone: net > 0 ? "text-emerald-700" : net < 0 ? "text-red-700" : "text-metal-700",
    },
  ];

  return (
    <div>
      <div className="page-header">
        <span className="l-eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-hidden="true" />
          {t("casino.hub.eyebrow")}
        </span>
        <h1 className="mt-2">{t("casino.hub.title")}</h1>
        <p>{t("casino.hub.subtitle")}</p>
        <Link
          href="/limits"
          className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded text-sm font-medium text-emerald-700 hover:text-emerald-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
        >
          {t("limits.nav")}
          <span aria-hidden="true">→</span>
        </Link>
      </div>

      <div className="mb-8 grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-metal-100 bg-metal-100 shadow-[0_1px_2px_rgba(27,33,40,0.04),0_8px_24px_-16px_rgba(27,33,40,0.16)] sm:grid-cols-3">
        {statItems.map((s) => (
          <div key={s.label} className="bg-white px-6 py-5">
            <div className="text-xs font-medium uppercase tracking-[0.14em] text-metal-500">{s.label}</div>
            <div className={`mt-1.5 whitespace-nowrap font-heading text-2xl font-semibold tracking-tight tabular-nums ${s.tone}`}>{s.value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        {slugs.map((slug, i) => {
          const meta = GAME_META[slug];
          const a = ACCENTS[meta.accent];
          return (
            <Reveal key={slug} delay={i * 80} className="h-full">
              <Link
                href={`/casino/${slug}`}
                className={`${styles.gameCard} group relative flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-metal-100 bg-white p-6 shadow-[0_1px_2px_rgba(27,33,40,0.04),0_8px_24px_-16px_rgba(27,33,40,0.16)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_2px_4px_rgba(27,33,40,0.05),0_20px_40px_-20px_rgba(27,33,40,0.28)] focus-visible:outline-none focus-visible:ring-4 ${a.hover} ${a.ring}`}
              >
                <span className={`absolute inset-x-0 top-0 h-0.75 ${a.bar} ${styles.accentBar}`} aria-hidden="true" />
                <div className="flex items-start gap-4">
                  <div className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ring-1 ring-inset ${a.tile}`}>
                    {meta.icon}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-heading text-lg font-semibold tracking-tight text-metal-900">{t(`casino.hub.games.${slug}.title`)}</h2>
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${a.chip}`}>
                        <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                        </svg>
                        {t("casino.common.provablyFair")}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-metal-600">{t(`casino.hub.games.${slug}.desc`)}</p>
                  </div>
                </div>
                <div className="mt-6 flex items-center justify-between border-t border-metal-100 pt-4">
                  <span className="text-xs font-medium text-metal-500">{t(`casino.hub.games.${slug}.fact`)}</span>
                  <span className={`inline-flex items-center gap-1.5 text-sm font-semibold ${a.link}`}>
                    {t("casino.hub.playNow")}
                    <svg className={`h-4 w-4 ${styles.arrow}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                    </svg>
                  </span>
                </div>
              </Link>
            </Reveal>
          );
        })}
      </div>

      <Reveal delay={320} className="mt-8">
        <div className="flex items-start gap-3 rounded-2xl border border-metal-100 bg-metal-50 px-5 py-4">
          <svg className="mt-0.5 h-5 w-5 shrink-0 text-metal-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
          </svg>
          <p className="text-sm leading-relaxed text-metal-600">
            <span className="font-semibold text-metal-800">{t("casino.hub.responsible.title")}</span>{" "}
            {t("casino.hub.responsible.body")}
          </p>
        </div>
      </Reveal>
    </div>
  );
}
