"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { useT } from "@/i18n/LanguageProvider";
import CountUp from "@/components/motion/CountUp";
import Reveal from "@/components/motion/Reveal";
import { toneVars, type Tone } from "@/lib/machine-visuals";
import v from "@/components/machines/visuals.module.css";
import { blockProgress, inviteLink, useReferralData, type ReferralSummary } from "@/components/referral/data";
import ShareCard from "@/components/referral/ShareCard";
import {
  BlockProgress,
  ICONS,
  Icon,
  MemberList,
  PausedNotice,
  ReferralSkeleton,
  RewardList,
  SectionHeading,
  ToneTile,
  UnavailableState,
} from "@/components/referral/parts";
import r from "@/components/referral/referral.module.css";

/** Wallet balance for the hero (the user's own row, RLS). Null until read or if it fails. */
function useWalletBalance(): number | null {
  const [balance, setBalance] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) return;
        const { data } = await supabase.from("wallets").select("balance_cents").eq("user_id", user.id).maybeSingle();
        if (!cancelled) setBalance(data ? Number(data.balance_cents) || 0 : 0);
      } catch {
        /* the hero simply leaves the balance out */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return balance;
}

/** Earnings at a glance: total earned, wallet balance, a way to withdraw. */
function EarningsHero({ summary, balance }: { summary: ReferralSummary; balance: number | null }) {
  const t = useT();
  return (
    <section aria-labelledby="earned-title" className={`nx-ink relative flex h-full flex-col overflow-hidden rounded-2xl p-5 sm:p-6 ${r.hero}`}>
      <div aria-hidden="true" className={`pointer-events-none absolute inset-0 ${r.grid}`} />
      <div className="relative">
        <h2 id="earned-title" className={`flex items-center gap-2 text-xs font-medium uppercase tracking-wider ${r.heroMuted}`}>
          <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15">
            <Icon d={ICONS.trend} className="h-3.5 w-3.5" />
          </span>
          {t("referral.ambassador.totalEarned")}
        </h2>
        <p className="mt-3 text-[1.75rem] font-semibold leading-tight tracking-tight tabular-nums break-words sm:text-3xl">
          <CountUp value={summary.rewardsTotalCents} format={formatMoney} onceKey="ambassador-earned" delayMs={150} durationMs={1000} />
        </p>
        <p className={`mt-1 text-sm tabular-nums ${r.heroMuted}`}>{t("referral.ambassador.rewardsCount", { count: summary.rewardsCount })}</p>

        <div className="mt-5 flex flex-wrap items-end justify-between gap-3 border-t border-white/10 pt-4">
          <div className="min-w-0">
            <p className={`text-xs font-medium ${r.heroMuted}`}>{t("referral.ambassador.balance")}</p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums">
              {balance === null ? <span aria-hidden="true" className="inline-block h-4 w-24 rounded-full bg-white/15 align-middle" /> : formatMoney(balance)}
            </p>
          </div>
          <Link href="/withdraw" className={r.heroBtn}>
            <Icon d={ICONS.arrowOut} className="h-4 w-4" />
            {t("referral.ambassador.withdraw")}
          </Link>
        </div>
      </div>
      <span aria-hidden="true" className={`absolute inset-x-0 bottom-0 ${v.spectrum}`} />
    </section>
  );
}

function StatTile({ label, value, icon, tone }: { label: string; value: string; icon: string; tone: Tone }) {
  return (
    <div className={`flex h-full flex-col rounded-2xl p-3.5 sm:p-4 lg:p-5 ${v.wash}`} style={toneVars(tone)}>
      <ToneTile tone={tone} icon={icon} className="h-9 w-9 rounded-xl lg:h-10 lg:w-10" iconClassName="h-4.5 w-4.5" />
      {/* Figure at the foot of the tile, so tall desktop tiles read top-to-bottom like the hero. */}
      <div className="mt-auto pt-3">
        <div className="text-xs font-medium leading-snug text-metal-500">{label}</div>
        <div className="mt-0.5 text-xl font-semibold tracking-tight tabular-nums text-metal-900 lg:text-3xl">{value}</div>
      </div>
    </div>
  );
}

/** The reward rule and the progress towards the next one. */
function NextRewardCard({ summary }: { summary: ReferralSummary }) {
  const t = useT();
  const { done, total, complete } = blockProgress(summary);
  const reward = formatMoney(summary.rewardCents);
  return (
    <section aria-labelledby="next-title" className="card relative overflow-hidden !p-5 sm:!p-6">
      <div className="flex items-start gap-3.5">
        <ToneTile tone="amber" icon={ICONS.gift} className="h-11 w-11 rounded-xl" />
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-700">{t("referral.ambassador.nextTitle")}</p>
          <h2 id="next-title" className="mt-1 text-lg font-semibold leading-snug text-metal-900">
            {summary.repeat
              ? t("referral.ambassador.headlineRepeat", { reward, count: summary.blockSize })
              : t("referral.ambassador.headlineOnce", { reward, count: summary.blockSize })}
          </h2>
        </div>
      </div>

      {!summary.programEnabled ? (
        <div className="mt-5">
          <PausedNotice title={t("referral.ambassador.pausedTitle")} body={t("referral.ambassador.pausedBody")} />
        </div>
      ) : (
        <div className="mt-5">
          <BlockProgress done={done} total={total} tone="amber" label={t("referral.common.progressLabel")} />
          <p className="mt-2.5 text-sm font-medium tabular-nums text-metal-800">
            {complete ? t("referral.common.complete") : t("referral.ambassador.progress", { done, total })}
          </p>
        </div>
      )}

      <p className="mt-4 border-t border-metal-100 pt-3.5 text-xs leading-relaxed text-metal-600">
        {t("referral.ambassador.rule", { min: formatMoney(summary.minDepositCents) })}
      </p>
    </section>
  );
}

export default function AmbassadorPage() {
  const t = useT();
  const data = useReferralData();
  const balance = useWalletBalance();

  return (
    <div>
      <div className="page-header mb-5 sm:mb-6">
        <h1>{t("referral.ambassador.title")}</h1>
        <p>{t("referral.ambassador.subtitle")}</p>
      </div>

      {data.status === "loading" && <ReferralSkeleton label={t("common.status.loading")} />}
      {data.status === "unavailable" && <UnavailableState />}

      {data.status === "ready" && (
        <div className="space-y-5 sm:space-y-6">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,3fr)]">
            <Reveal className="h-full">
              <EarningsHero summary={data.summary} balance={balance} />
            </Reveal>
            <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
              {[
                { label: t("referral.ambassador.statJoined"), value: String(data.summary.invitedCount), icon: ICONS.users, tone: "sky" as Tone },
                { label: t("referral.ambassador.statQualified"), value: String(data.summary.qualifiedCount), icon: ICONS.checkCircle, tone: "emerald" as Tone },
                { label: t("referral.ambassador.statRewards"), value: String(data.summary.rewardsCount), icon: ICONS.gift, tone: "amber" as Tone },
              ].map((s: { label: string; value: string; icon: string; tone: Tone }, i: number) => (
                <Reveal key={s.label} delay={(i + 1) * 60} className="h-full">
                  <StatTile label={s.label} value={s.value} icon={s.icon} tone={s.tone} />
                </Reveal>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 items-start gap-5 sm:gap-6 lg:grid-cols-2">
            <Reveal>
              <NextRewardCard summary={data.summary} />
            </Reveal>
            <Reveal delay={60}>
              {data.summary.code ? (
                <ShareCard
                  title={t("referral.ambassador.shareTitle")}
                  hint={t("referral.ambassador.shareHint")}
                  link={inviteLink(data.summary.code)}
                  code={data.summary.code}
                  message={t("referral.ambassador.shareMessage", { code: data.summary.code })}
                />
              ) : (
                <UnavailableState />
              )}
            </Reveal>
          </div>

          <div className="grid grid-cols-1 items-start gap-5 sm:gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            <section aria-labelledby="members-title" className="card !p-5 sm:!p-6">
              <SectionHeading id="members-title">{t("referral.ambassador.membersTitle")}</SectionHeading>
              <MemberList members={data.members} empty={t("referral.ambassador.membersEmpty")} />
            </section>
            <section aria-labelledby="rewards-title" className="card !p-5 sm:!p-6">
              <SectionHeading id="rewards-title">{t("referral.ambassador.rewardsTitle")}</SectionHeading>
              <RewardList
                rewards={data.rewards}
                totalCents={data.summary.rewardsTotalCents}
                empty={t("referral.ambassador.rewardsEmpty")}
                reachedKey="referral.ambassador.reached"
              />
            </section>
          </div>

          <p className="text-xs leading-relaxed text-metal-500">{t("referral.ambassador.note")}</p>
        </div>
      )}
    </div>
  );
}
