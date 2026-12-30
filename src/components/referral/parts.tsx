"use client";

import type { CSSProperties, ReactNode } from "react";
import { formatDate, formatMoney } from "@/lib/utils";
import { useT } from "@/i18n/LanguageProvider";
import { toneVars, type Tone } from "@/lib/machine-visuals";
import v from "@/components/machines/visuals.module.css";
import type { ReferralMember, ReferralReward } from "./data";
import r from "./referral.module.css";

/* Presentational pieces shared by /invite and /ambassador. */

export const ICONS = {
  gift: "M21 11.25v8.25a1.5 1.5 0 01-1.5 1.5H5.25a1.5 1.5 0 01-1.5-1.5v-8.25M12 4.875A2.625 2.625 0 109.375 7.5H12m0-2.625V7.5m0-2.625A2.625 2.625 0 1114.625 7.5H12m0 0V21m-8.625-9.75h18c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125h-18c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z",
  users: "M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z",
  userPlus: "M19 7.5v3m0 0v3m0-3h3m-3 0h-3m-2.25-4.125a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zM4 19.235v-.11a6.375 6.375 0 0112.75 0v.109A12.318 12.318 0 0110.374 21c-2.331 0-4.512-.645-6.374-1.766z",
  check: "M4.5 12.75l6 6 9-13.5",
  checkCircle: "M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  link: "M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m13.35-.622l1.757-1.757a4.5 4.5 0 00-6.364-6.364l-4.5 4.5a4.5 4.5 0 001.242 7.244",
  copy: "M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 01-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 011.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 00-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 01-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 00-3.375-3.375h-1.5a1.125 1.125 0 01-1.125-1.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25",
  share: "M7.217 10.907a2.25 2.25 0 100 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186l9.566-5.314m-9.566 7.5l9.566 5.314m0 0a2.25 2.25 0 103.935 2.186 2.25 2.25 0 00-3.935-2.186zm0-12.814a2.25 2.25 0 103.933-2.185 2.25 2.25 0 00-3.933 2.185z",
  chat: "M2.25 12.76c0 1.6 1.123 2.994 2.707 3.227 1.087.16 2.185.283 3.293.369V21l4.076-4.076a1.526 1.526 0 011.037-.443 48.282 48.282 0 005.68-.494c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0012 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z",
  clock: "M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z",
  pause: "M14.25 9v6m-4.5 0V9M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  trend: "M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941",
  wallet: "M21 12a2.25 2.25 0 00-2.25-2.25H15a3 3 0 110-6h5.25A2.25 2.25 0 0121 6v6zm0 0v6a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 18V6a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 6m-19.5 6h19.5",
  arrowOut: "M4.5 19.5l15-15m0 0H8.25m11.25 0v11.25",
  chevron: "M8.25 4.5l7.5 7.5-7.5 7.5",
};

export function Icon({ d, className = "h-5 w-5", strokeWidth = 1.7 }: { d: string; className?: string; strokeWidth?: number }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}

/** Gradient tile with a white icon, in one of the shared tones. */
export function ToneTile({
  tone,
  icon,
  className = "h-10 w-10 rounded-xl",
  iconClassName = "h-5 w-5",
}: {
  tone: Tone;
  icon: string;
  className?: string;
  iconClassName?: string;
}) {
  return (
    <span aria-hidden="true" className={`${v.emblem} ${className}`} style={toneVars(tone)}>
      <Icon d={icon} className={iconClassName} />
    </span>
  );
}

/** Stagger index for a list item that arrives with data (see .nx-stagger in globals.css). */
export const staggerStyle = (i: number): CSSProperties => ({ "--nx-i": Math.min(i, 8) }) as CSSProperties;

export function SectionHeading({ id, children, aside }: { id?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 id={id} className="text-sm font-semibold text-metal-900">
        {children}
      </h2>
      {aside}
    </div>
  );
}

function Bone({ className }: { className: string }) {
  return <span aria-hidden="true" className={`nx-skeleton block ${className}`} />;
}

/** Placeholder of the page's main shapes while the summary loads. */
export function ReferralSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <span className="sr-only">{label}</span>
      {[0, 1].map((i: number) => (
        <div key={i} className="card !p-5">
          <Bone className="h-3 w-24 rounded-full" />
          <Bone className="mt-3 h-6 w-3/4 rounded-lg" />
          <Bone className="mt-5 h-2 w-full rounded-full" />
          <Bone className="mt-3 h-3 w-1/2 rounded-full" />
        </div>
      ))}
    </div>
  );
}

/** Neutral state while the programme isn't on the server yet (or can't be read). */
export function UnavailableState() {
  const t = useT();
  return (
    <div className="card flex items-start gap-4 !p-5 sm:!p-6">
      <ToneTile tone="slate" icon={ICONS.clock} className="h-11 w-11 rounded-xl" />
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-metal-900">{t("referral.common.unavailableTitle")}</h2>
        <p className="mt-1 text-sm leading-relaxed text-metal-600">{t("referral.common.unavailableBody")}</p>
      </div>
    </div>
  );
}

/** Calm notice when the admin has paused new rewards. */
export function PausedNotice({ title, body }: { title: string; body: string }) {
  return (
    <div role="status" className="flex items-start gap-3 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-600/20">
      <span className="mt-0.5 text-amber-700">
        <Icon d={ICONS.pause} className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-amber-900">{title}</p>
        <p className="mt-0.5 text-sm leading-relaxed text-amber-900/80">{body}</p>
      </div>
    </div>
  );
}

/** Gold reward amount chip (same look as video and task rewards). */
export function RewardChip({ cents }: { cents: number }) {
  return (
    <span className={v.reward}>
      <span aria-hidden="true" className={v.coin} />
      {formatMoney(cents)}
    </span>
  );
}

/**
 * Progress inside the current reward block. Small blocks (up to 12) show one pip per
 * member, larger ones a continuous bar. Colours follow `tone`.
 */
export function BlockProgress({ done, total, tone = "emerald", label }: { done: number; total: number; tone?: Tone; label: string }) {
  const safeTotal = Math.max(1, total);
  const safeDone = Math.min(safeTotal, Math.max(0, done));
  const common = {
    role: "progressbar" as const,
    "aria-valuemin": 0,
    "aria-valuemax": safeTotal,
    "aria-valuenow": safeDone,
    "aria-label": label,
  };
  if (safeTotal <= 12) {
    return (
      <div {...common} className={r.pips} style={{ ...toneVars(tone), "--pips": safeTotal } as CSSProperties}>
        {Array.from({ length: safeTotal }, (_: unknown, i: number) => (
          <span key={i} className={r.pip}>
            {i < safeDone && <span className={r.pipFill} style={{ "--nx-i": i } as CSSProperties} />}
          </span>
        ))}
      </div>
    );
  }
  return (
    <div {...common} className={`${v.track} !h-2`} style={toneVars(tone)}>
      <div className={`${v.fill} animate-nx-grow-x`} style={{ width: `${Math.round((safeDone / safeTotal) * 100)}%` }} />
    </div>
  );
}

function initialOf(text: string): string {
  const ch = text.trim().charAt(0);
  return ch ? ch.toUpperCase() : "?";
}

/** People brought in: first name, masked number, joined or first-deposit status. */
export function MemberList({ members, empty }: { members: ReferralMember[]; empty: string }) {
  const t = useT();
  if (members.length === 0) {
    return (
      <div className="flex items-center gap-3 py-2">
        <ToneTile tone="slate" icon={ICONS.userPlus} className="h-10 w-10 rounded-full" iconClassName="h-4.5 w-4.5" />
        <p className="text-sm leading-relaxed text-metal-600">{empty}</p>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-metal-100">
      {members.map((m: ReferralMember, i: number) => {
        const qualified = Boolean(m.qualifiedAt);
        const name = m.label || m.phoneMasked || "—";
        const when = qualified && m.qualifiedAt
          ? t("referral.common.qualifiedOn", { date: formatDate(m.qualifiedAt) })
          : m.joinedAt
            ? t("referral.common.joinedOn", { date: formatDate(m.joinedAt) })
            : "";
        return (
          <li key={`${name}-${m.joinedAt ?? i}-${i}`} className="nx-stagger flex items-center gap-3 py-3" style={staggerStyle(i + 1)}>
            <span
              aria-hidden="true"
              className={
                qualified
                  ? `${v.emblem} h-10 w-10 rounded-full text-sm font-semibold`
                  : "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-metal-100 text-sm font-semibold text-metal-700 ring-1 ring-metal-200"
              }
              style={qualified ? toneVars("emerald") : undefined}
            >
              {initialOf(name)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-metal-900">{name}</p>
              {/* Number and date wrap onto two lines on narrow phones instead of being cut. */}
              <p className="flex flex-wrap gap-x-2 text-xs leading-snug text-metal-500 tabular-nums">
                {m.label && m.phoneMasked && <span className="whitespace-nowrap">{m.phoneMasked}</span>}
                {when && <span>{when}</span>}
              </p>
            </div>
            {qualified ? (
              <span className="badge-success shrink-0 whitespace-nowrap">
                <Icon d={ICONS.check} className="h-3.5 w-3.5" strokeWidth={2.2} />
                {t("referral.common.statusQualified")}
              </span>
            ) : (
              <span className="badge-neutral shrink-0 whitespace-nowrap">{t("referral.common.statusJoined")}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Rewards received, newest first, with the total underneath. */
export function RewardList({
  rewards,
  totalCents,
  empty,
  reachedKey,
}: {
  rewards: ReferralReward[];
  totalCents: number;
  empty: string;
  /** Translation key for the detail line, given {count}. */
  reachedKey: string;
}) {
  const t = useT();
  if (rewards.length === 0) {
    return (
      <div className="flex items-center gap-3 py-2">
        <ToneTile tone="slate" icon={ICONS.gift} className="h-10 w-10 rounded-full" iconClassName="h-4.5 w-4.5" />
        <p className="text-sm leading-relaxed text-metal-600">{empty}</p>
      </div>
    );
  }
  return (
    <div>
      <ul className="divide-y divide-metal-100">
        {rewards.map((rw: ReferralReward, i: number) => (
          <li key={`${rw.blockNo}-${rw.createdAt ?? i}-${i}`} className="nx-stagger flex items-center gap-3 py-3" style={staggerStyle(i + 1)}>
            <ToneTile tone="amber" icon={ICONS.gift} className="h-10 w-10 rounded-full" iconClassName="h-4.5 w-4.5" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-metal-900">
                {rw.blockNo > 0 ? t("referral.common.rewardNo", { n: rw.blockNo }) : t("app.ledger.referral_reward")}
              </p>
              <p className="text-xs leading-snug text-metal-500">
                {rw.qualifiedCount > 0 ? t(reachedKey, { count: rw.qualifiedCount }) : ""}
                {rw.qualifiedCount > 0 && rw.createdAt ? " · " : ""}
                {rw.createdAt ? formatDate(rw.createdAt) : ""}
              </p>
            </div>
            <span className="shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums text-emerald-700">+{formatMoney(rw.amountCents)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-1 flex items-center justify-between gap-3 border-t border-metal-100 pt-3 text-sm">
        <span className="font-medium text-metal-600">{t("referral.invite.rewardsTotal")}</span>
        <span className="font-semibold tabular-nums text-metal-900">{formatMoney(totalCents)}</span>
      </div>
    </div>
  );
}
