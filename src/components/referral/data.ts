"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/*
 * Client data for the referral programme (migration 0019): the signed-in user's
 * summary, the members they brought and the rewards they received. Every figure
 * (block size, reward, qualifying deposit) comes from the database; nothing here
 * writes money. If the functions are missing or fail, the page shows a neutral
 * "not available yet" state instead of an error.
 */

export interface ReferralSummary {
  code: string | null;
  role: string;
  programEnabled: boolean;
  blockSize: number;
  rewardCents: number;
  repeat: boolean;
  invitedCount: number;
  qualifiedCount: number;
  rewardsCount: number;
  rewardsTotalCents: number;
  /** Qualified count needed for the next reward, or null when no further reward is due. */
  nextRewardAt: number | null;
  minDepositCents: number;
}

export interface ReferralMember {
  label: string;
  phoneMasked: string;
  joinedAt: string | null;
  qualifiedAt: string | null;
}

export interface ReferralReward {
  createdAt: string | null;
  kind: string;
  blockNo: number;
  qualifiedCount: number;
  amountCents: number;
}

export type ReferralData =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "ready"; summary: ReferralSummary; members: ReferralMember[]; rewards: ReferralReward[] };

type Row = Record<string, unknown>;

function num(value: unknown): number {
  const n = typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN;
  return Number.isFinite(n) ? n : 0;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function bool(value: unknown): boolean {
  return value === true || value === "true";
}

/** The summary jsonb, read defensively (numbers may arrive as strings). Null when unusable. */
export function parseSummary(raw: unknown): ReferralSummary | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Row;
  const next = r.next_reward_at;
  return {
    code: str(r.code),
    role: str(r.role) ?? "user",
    programEnabled: bool(r.program_enabled),
    blockSize: Math.max(0, Math.floor(num(r.block_size))),
    rewardCents: num(r.reward_cents),
    repeat: bool(r.repeat),
    invitedCount: num(r.invited_count),
    qualifiedCount: num(r.qualified_count),
    rewardsCount: num(r.rewards_count),
    rewardsTotalCents: num(r.rewards_total_cents),
    nextRewardAt: next === null || next === undefined ? null : num(next),
    minDepositCents: num(r.min_deposit_cents),
  };
}

function parseMembers(raw: unknown): ReferralMember[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item: unknown) => {
    const r = (item && typeof item === "object" ? item : {}) as Row;
    return {
      label: str(r.member_label) ?? "",
      phoneMasked: str(r.phone_masked) ?? "",
      joinedAt: str(r.joined_at),
      qualifiedAt: str(r.qualified_at),
    };
  });
}

function parseRewards(raw: unknown): ReferralReward[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item: unknown) => {
    const r = (item && typeof item === "object" ? item : {}) as Row;
    return {
      createdAt: str(r.created_at),
      kind: str(r.kind) ?? "customer",
      blockNo: num(r.block_no),
      qualifiedCount: num(r.qualified_count),
      amountCents: num(r.amount_cents),
    };
  });
}

/**
 * Progress inside the current reward block: how many qualified members count towards
 * the next reward, out of the block size. `complete` when no further reward is due
 * (a one-time reward already paid).
 */
export function blockProgress(s: ReferralSummary): { done: number; total: number; complete: boolean } {
  const total = Math.max(1, s.blockSize);
  if (s.nextRewardAt === null) return { done: total, total, complete: true };
  const remaining = Math.max(0, s.nextRewardAt - s.qualifiedCount);
  const done = Math.min(total, Math.max(0, total - remaining));
  return { done, total, complete: false };
}

/** The personal sign-up link for a code, on this site (or NEXT_PUBLIC_SITE_URL when set). */
export function inviteLink(code: string): string {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || (typeof window !== "undefined" ? window.location.origin : "")).replace(/\/+$/, "");
  return `${base}/register?ref=${encodeURIComponent(code)}`;
}

export function useReferralData(): ReferralData {
  const [data, setData] = useState<ReferralData>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          if (!cancelled) setData({ status: "unavailable" });
          return;
        }
        const args = { p_user_id: user.id };
        const [summaryRes, membersRes, rewardsRes] = await Promise.all([
          supabase.rpc("get_my_referral_summary", args),
          supabase.rpc("get_my_referrals", args),
          supabase.rpc("get_my_referral_rewards", args),
        ]);
        const summary = summaryRes.error ? null : parseSummary(summaryRes.data);
        if (cancelled) return;
        if (!summary) {
          setData({ status: "unavailable" });
          return;
        }
        setData({
          status: "ready",
          summary,
          // A failed list read shows as an empty list; the summary figures still stand.
          members: membersRes.error ? [] : parseMembers(membersRes.data),
          rewards: rewardsRes.error ? [] : parseRewards(rewardsRes.data),
        });
      } catch {
        if (!cancelled) setData({ status: "unavailable" });
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return data;
}
