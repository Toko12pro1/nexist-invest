"use client";

import { formatMoney } from "@/lib/utils";
import { useT } from "@/i18n/LanguageProvider";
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
  staggerStyle,
} from "@/components/referral/parts";

/** The reward rule and the progress inside the current block of friends. */
function RewardCard({ summary }: { summary: ReferralSummary }) {
  const t = useT();
  const { done, total, complete } = blockProgress(summary);
  const progressText = t("referral.invite.progress", { done, total });
  return (
    <section aria-labelledby="reward-title" className="card relative overflow-hidden !p-5 sm:!p-6">
      <span aria-hidden="true" className={`absolute inset-x-0 top-0 ${v.spectrum}`} />
      <div className="flex items-start gap-3.5">
        <ToneTile tone="amber" icon={ICONS.gift} className="h-11 w-11 rounded-xl" />
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-700">{t("referral.invite.eyebrow")}</p>
          <h2 id="reward-title" className="mt-1 text-lg font-semibold leading-snug text-metal-900 sm:text-xl">
            {t("referral.invite.headline", { reward: formatMoney(summary.rewardCents), count: summary.blockSize })}
          </h2>
          <p className="mt-1 text-sm text-metal-600">
            {summary.repeat ? t("referral.invite.repeat", { count: summary.blockSize }) : t("referral.common.paidOnce")}
          </p>
        </div>
      </div>

      <div className="mt-5">
        <BlockProgress done={done} total={total} tone="emerald" label={t("referral.common.progressLabel")} />
        <p className="mt-2.5 text-sm font-medium tabular-nums text-metal-800">
          {complete ? t("referral.common.complete") : progressText}
        </p>
      </div>

      <dl className="mt-5 grid grid-cols-3 gap-2 border-t border-metal-100 pt-4">
        {[
          { label: t("referral.invite.statInvited"), value: String(summary.invitedCount) },
          { label: t("referral.invite.statQualified"), value: String(summary.qualifiedCount) },
          { label: t("referral.invite.rewardsTotal"), value: formatMoney(summary.rewardsTotalCents) },
        ].map((f: { label: string; value: string }) => (
          <div key={f.label} className="min-w-0">
            <dt className="truncate text-xs font-medium text-metal-500">{f.label}</dt>
            <dd className="mt-0.5 text-base font-semibold tabular-nums text-metal-900 break-words">{f.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The rule in plain words, in three steps. */
function HowItWorks({ summary }: { summary: ReferralSummary }) {
  const t = useT();
  const steps: { title: string; body: string; icon: string; tone: Tone }[] = [
    { title: t("referral.invite.step1Title"), body: t("referral.invite.step1Body"), icon: ICONS.share, tone: "sky" },
    {
      title: t("referral.invite.step2Title"),
      body: t("referral.invite.step2Body", { min: formatMoney(summary.minDepositCents) }),
      icon: ICONS.userPlus,
      tone: "indigo",
    },
    {
      title: t("referral.invite.step3Title", { reward: formatMoney(summary.rewardCents) }),
      body: t("referral.invite.step3Body", { count: summary.blockSize }),
      icon: ICONS.gift,
      tone: "amber",
    },
  ];
  return (
    <section aria-labelledby="how-title" className="card !p-5 sm:!p-6">
      <SectionHeading id="how-title">{t("referral.invite.howTitle")}</SectionHeading>
      <ol className="space-y-2.5">
        {steps.map((s: { title: string; body: string; icon: string; tone: Tone }, i: number) => (
          <li
            key={s.title}
            className={`nx-stagger flex items-start gap-3 rounded-xl p-3 ${v.tint}`}
            style={{ ...staggerStyle(i + 1), ...toneVars(s.tone) }}
          >
            <span className="relative shrink-0">
              <ToneTile tone={s.tone} icon={s.icon} className="h-9 w-9 rounded-lg" iconClassName="h-4.5 w-4.5" />
              <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-white text-[10px] font-bold tabular-nums text-metal-700 shadow-sm ring-1 ring-metal-200">
                {i + 1}
              </span>
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-metal-900">{s.title}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-metal-600">{s.body}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function InvitePage() {
  const t = useT();
  const data = useReferralData();

  return (
    <div>
      <div className="page-header mb-5 sm:mb-6">
        <h1>{t("referral.invite.title")}</h1>
        <p>{t("referral.invite.subtitle")}</p>
      </div>

      {data.status === "loading" && <ReferralSkeleton label={t("common.status.loading")} />}
      {data.status === "unavailable" && <UnavailableState />}

      {data.status === "ready" && (
        <div className="space-y-5 sm:space-y-6">
          {!data.summary.programEnabled && (
            <PausedNotice title={t("referral.invite.pausedTitle")} body={t("referral.invite.pausedBody")} />
          )}

          {data.summary.programEnabled && (
            <div className="grid grid-cols-1 items-start gap-5 sm:gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
              <div className="space-y-5 sm:space-y-6">
                <Reveal>
                  <RewardCard summary={data.summary} />
                </Reveal>
                {data.summary.code ? (
                  <Reveal delay={60}>
                    <ShareCard
                      title={t("referral.invite.shareTitle")}
                      hint={t("referral.invite.shareHint")}
                      link={inviteLink(data.summary.code)}
                      message={t("referral.invite.shareMessage")}
                    />
                  </Reveal>
                ) : (
                  <UnavailableState />
                )}
              </div>
              <Reveal delay={120}>
                <HowItWorks summary={data.summary} />
              </Reveal>
            </div>
          )}

          <div className="grid grid-cols-1 items-start gap-5 sm:gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            <section aria-labelledby="friends-title" className="card !p-5 sm:!p-6">
              <SectionHeading
                id="friends-title"
                aside={
                  data.members.length > 0 ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-metal-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-metal-700">
                      <Icon d={ICONS.users} className="h-3.5 w-3.5" />
                      {t("referral.invite.friendsCount", { count: data.summary.invitedCount || data.members.length })}
                    </span>
                  ) : undefined
                }
              >
                {t("referral.invite.friendsTitle")}
              </SectionHeading>
              <MemberList members={data.members} empty={t("referral.invite.friendsEmpty")} />
            </section>

            <section aria-labelledby="rewards-title" className="card !p-5 sm:!p-6">
              <SectionHeading id="rewards-title">
                {t("referral.invite.rewardsTitle")}
              </SectionHeading>
              <RewardList
                rewards={data.rewards}
                totalCents={data.summary.rewardsTotalCents}
                empty={t("referral.invite.rewardsEmpty")}
                reachedKey="referral.invite.reached"
              />
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
