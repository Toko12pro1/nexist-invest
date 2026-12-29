"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { friendlyError } from "@/lib/friendly-error";
import Reveal from "@/components/motion/Reveal";
import { useT } from "@/i18n/LanguageProvider";
import { toneVars, type Tone } from "@/lib/machine-visuals";
import v from "@/components/machines/visuals.module.css";

/** Only http(s) links are opened; anything else stays inert. */
function safeVideoUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
  } catch {
    return null;
  }
}

/** The server counts the daily cap over the rolling last 24 hours. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Each card gets its own colour, in turn, so the grid reads as a lively shelf. */
const VIDEO_TONES: Tone[] = ["rose", "violet", "sky", "teal", "amber", "indigo", "orange", "blue"];

interface Video {
  id: string;
  title: string;
  url: string;
  duration_sec: number;
  reward_cents: number;
  daily_cap: number;
  watched: boolean;
}

const PLAY = "M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.985V5.653z";

function Svg({ d, className = "h-5 w-5", strokeWidth = 1.7 }: { d: string; className?: string; strokeWidth?: number }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}

/** Gold chip with a coin: the reward a card pays. */
function RewardChip({ cents }: { cents: number }) {
  return (
    <span className={v.reward}>
      <span className={v.coin} aria-hidden="true" />+{formatMoney(cents)}
    </span>
  );
}

/** Decorative backdrop of a video card: light rings and a large faint play mark. */
function ScreenArt() {
  return (
    <svg className={v.artSvg} viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <g fill="none" stroke="#fff" strokeOpacity={0.13}>
        <circle cx="0" cy="180" r="70" />
        <circle cx="0" cy="180" r="115" />
        <circle cx="0" cy="180" r="160" />
      </g>
      <path d="M236 40 L300 90 L236 140 Z" fill="#fff" fillOpacity={0.08} />
      <g fill="#fff" fillOpacity={0.5}>
        <circle cx="58" cy="36" r="1.6" />
        <circle cx="96" cy="22" r="1.1" />
        <circle cx="270" cy="152" r="1.4" />
      </g>
    </svg>
  );
}

function VideosSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
      <span className="sr-only">{label}</span>
      {[0, 1, 2].map((i: number) => (
        <div key={i} className="card overflow-hidden !p-0" aria-hidden="true">
          <span className="nx-skeleton block aspect-video !rounded-none" />
          <div className="p-5">
            <span className="nx-skeleton block h-4 w-3/4 rounded-full" />
            <span className="nx-skeleton mt-5 block h-11 w-full rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function VideosPage() {
  const t = useT();
  const [videos, setVideos] = useState<Video[]>([]);
  const [watching, setWatching] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [starting, setStarting] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [claimsToday, setClaimsToday] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    load();
    // Stop the countdown if the user leaves the page mid-video.
    return () => stopTimer();
  }, []);

  function stopTimer() {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
  }

  async function load() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }

    const since = new Date(Date.now() - DAY_MS).toISOString();
    const [videosRes, viewsRes, rewardsRes] = await Promise.all([
      supabase.from("videos").select("*").eq("active", true),
      supabase.from("video_views").select("video_id").eq("user_id", user.id).eq("rewarded", true),
      supabase
        .from("ledger_entries")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .eq("entry_type", "video_reward")
        .gt("created_at", since),
    ]);

    // A failed query must not look like "no videos today".
    if (videosRes.error || viewsRes.error) setError(friendlyError(t, videosRes.error ?? viewsRes.error));
    const watchedIds = new Set((viewsRes.data || []).map((row) => row.video_id));
    setVideos((videosRes.data || []).map((row) => ({ ...row, watched: watchedIds.has(row.id) })));
    // Only a hint for the buttons: the server enforces the cap either way.
    setClaimsToday(rewardsRes.count ?? 0);
    setLoading(false);
  }

  /**
   * Counts down to a fixed deadline rather than ticking a counter, so a
   * background tab whose timers the browser slows down still ends on time.
   */
  function startCountdown(videoId: string, seconds: number) {
    stopTimer();
    const total = Math.max(0, Math.ceil(seconds));
    const deadline = Date.now() + total * 1000;
    setWatching(videoId);
    setCountdown(total);
    if (total === 0) return;
    timerRef.current = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setCountdown(left);
      if (left === 0) stopTimer();
    }, 500);
  }

  async function watchVideo(video: Video) {
    if (video.watched || watching || starting || claiming) return;
    setError("");
    // Open the actual video in a new tab (this runs inside the click, so it isn't blocked).
    const href = safeVideoUrl(video.url);
    if (href) window.open(href, "_blank", "noopener,noreferrer");

    setStarting(video.id);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setStarting(null); setError(t("common.serverError.notAuthorized")); return; }

    // The server records when the video started; it pays only once the full duration has passed.
    const { data, error: rpcError } = await supabase.rpc("start_video_view", {
      p_user_id: user.id,
      p_video_id: video.id,
    });
    setStarting(null);
    if (rpcError) {
      setError(friendlyError(t, rpcError));
      load();
      return;
    }

    // remaining_seconds is shorter than the duration when this video was already started (page reload).
    const remaining = Number(data?.remaining_seconds);
    startCountdown(video.id, Number.isFinite(remaining) ? remaining : Math.max(1, Number(video.duration_sec) || 1));
  }

  async function claimReward(videoId: string) {
    if (claiming) return;
    setClaiming(true);
    setError("");
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setClaiming(false); setError(t("common.serverError.notAuthorized")); return; }

    const { error: rpcError } = await supabase.rpc("claim_video_reward", {
      p_user_id: user.id,
      p_video_id: videoId,
    });
    setClaiming(false);

    if (rpcError) {
      setError(friendlyError(t, rpcError));
      // The server still counts a few seconds: run the countdown again for them.
      const left = /keep watching: (\d+)/i.exec(rpcError.message ?? "");
      if (left) {
        startCountdown(videoId, Number(left[1]));
        return;
      }
    }

    stopTimer();
    setWatching(null);
    load();
  }

  return (
    <div>
      <div className="page-header">
        <h1>{t("app.videos.title")}</h1>
        <p>{t("app.videos.subtitle")}</p>
      </div>

      {error && (
        <div role="alert" className="mb-6 max-w-2xl rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">{error}</div>
      )}

      {loading ? (
        <VideosSkeleton label={t("common.status.loading")} />
      ) : videos.length === 0 ? (
        <div className="card max-w-lg overflow-hidden !px-5 !py-10 text-center">
          <div aria-hidden="true" className="relative mx-auto mb-5 h-24 w-40">
            <span className={`${v.emblem} absolute left-0 top-6 h-14 w-14 -rotate-12 rounded-2xl`} style={toneVars("violet")}>
              <Svg d="M15.75 10.5l4.72-4.72a.75.75 0 011.28.53v11.38a.75.75 0 01-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 002.25-2.25v-9a2.25 2.25 0 00-2.25-2.25h-9A2.25 2.25 0 002.25 7.5v9a2.25 2.25 0 002.25 2.25z" className="h-6 w-6" />
            </span>
            <span className={`${v.emblem} absolute left-1/2 top-0 z-10 h-16 w-16 -translate-x-1/2 rounded-2xl`} style={toneVars("rose")}>
              <Svg d={PLAY} className="h-7 w-7 translate-x-0.5" />
            </span>
            <span className={`${v.emblem} absolute right-0 top-6 h-14 w-14 rotate-12 rounded-2xl`} style={toneVars("amber")}>
              <span className={`${v.coin} !h-7 !w-7`} />
            </span>
          </div>
          <p className="text-base font-semibold text-metal-900">{t("app.videos.emptyTitle")}</p>
          <p className="mx-auto mt-1 mb-5 max-w-sm text-sm text-metal-500">{t("app.videos.emptyBody")}</p>
          <Link href="/tasks" className="btn-secondary inline-flex text-sm !py-2.5 !px-5">{t("app.videos.emptyCta")}</Link>
        </div>
      ) : (
        <>
          <div className="mb-6 flex flex-wrap gap-2">
            <span className={`${v.chip} !py-1.5 !pr-3.5 text-sm`} style={toneVars("rose")}>
              <span className={`${v.emblem} h-6 w-6 rounded-full`} aria-hidden="true"><Svg d={PLAY} className="h-3.5 w-3.5 translate-x-px" /></span>
              {t("invest.rewards.available", { count: videos.length })}
            </span>
            <span className={`${v.chip} !py-1.5 !pr-3.5 text-sm`} style={toneVars("amber")}>
              <span className={v.coin} aria-hidden="true" />
              {t("invest.rewards.claimedToday", { count: claimsToday })}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
            {videos.map((video: Video, i: number) => {
              const isCurrent = watching === video.id;
              const canClaim = isCurrent && countdown === 0;
              const capReached = !video.watched && !isCurrent && claimsToday >= Number(video.daily_cap);
              const disabled =
                video.watched ||
                claiming ||
                starting !== null ||
                (isCurrent ? countdown > 0 : watching !== null || capReached);
              const label = isCurrent
                ? claiming
                  ? t("invest.videos.claiming")
                  : canClaim
                    ? t("invest.videos.claim")
                    : t("app.videos.watching")
                : starting === video.id
                  ? t("app.videos.watching")
                  : capReached
                    ? t("invest.videos.capReached")
                    : t("app.videos.watch");
              const tone = VIDEO_TONES[i % VIDEO_TONES.length];
              const href = safeVideoUrl(video.url);
              const progress = video.duration_sec > 0 ? Math.min(100, ((video.duration_sec - countdown) / video.duration_sec) * 100) : 100;

              return (
                <Reveal key={video.id} delay={Math.min(i, 5) * 60} className="h-full">
                  <article className="nx-lift card-hover flex h-full flex-col overflow-hidden !p-0" style={toneVars(tone)}>
                    <div className={`relative aspect-video shrink-0 ${v.art}`}>
                      <ScreenArt />

                      {isCurrent ? (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/35 px-4" aria-live="polite">
                          <div className="w-full max-w-[15rem] text-center text-white">
                            {canClaim ? (
                              <>
                                <span className={`${v.emblem} mx-auto mb-2 h-11 w-11 rounded-full`} style={toneVars("emerald")} aria-hidden="true">
                                  <Svg d="M4.5 12.75l6 6 9-13.5" className="h-5 w-5" strokeWidth={2.2} />
                                </span>
                                <p className="text-sm font-semibold">{t("invest.videos.ready")}</p>
                              </>
                            ) : (
                              <>
                                <div className="text-4xl font-semibold tabular-nums">{t("app.videos.seconds", { count: countdown })}</div>
                                <p className="mt-0.5 text-sm text-white/90">{t("app.videos.watching")}</p>
                              </>
                            )}
                            <div className="mx-auto mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/25">
                              <div className="h-full rounded-full bg-white transition-[width] duration-1000 ease-linear" style={{ width: `${progress}%` }} />
                            </div>
                            {href && (
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-white underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                              >
                                {t("common.action.openVideo")}
                                <Svg d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" className="h-4 w-4" strokeWidth={1.9} />
                              </a>
                            )}
                          </div>
                        </div>
                      ) : video.watched ? (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                          <span className={`${v.emblem} h-14 w-14 rounded-full`} style={toneVars("emerald")} aria-hidden="true">
                            <Svg d="M4.5 12.75l6 6 9-13.5" className="h-6 w-6" strokeWidth={2.2} />
                          </span>
                        </div>
                      ) : capReached ? (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/40 text-white">
                          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/30" aria-hidden="true">
                            <Svg d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" className="h-5 w-5" />
                          </span>
                          <span className="text-sm font-semibold">{t("invest.videos.capReached")}</span>
                        </div>
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
                          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/95 shadow-[0_10px_30px_-8px_rgb(0_0_0/0.45)] ring-8 ring-white/20">
                            <span style={{ color: "var(--cat-deep)" }}>
                              <Svg d={PLAY} className="h-7 w-7 translate-x-0.5" strokeWidth={1.6} />
                            </span>
                          </span>
                        </div>
                      )}

                      {/* Above the state overlays, so the reward stays crisp. */}
                      <span className="absolute right-3 top-3">
                        <RewardChip cents={video.reward_cents} />
                      </span>
                      {!isCurrent && (
                        <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 text-xs font-semibold tabular-nums text-white">
                          <Svg d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" className="h-3.5 w-3.5" strokeWidth={2} />
                          {t("app.videos.seconds", { count: video.duration_sec })}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col p-5">
                      <h3 className="line-clamp-2 font-semibold leading-snug text-metal-900">{video.title}</h3>
                      <div className="mt-auto pt-4">
                        {video.watched ? (
                          <p className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-50 px-4 text-sm font-semibold text-emerald-700 ring-1 ring-emerald-600/15">
                            <Svg d="M4.5 12.75l6 6 9-13.5" className="h-4 w-4" strokeWidth={2.2} />
                            {t("app.videos.completed")}
                          </p>
                        ) : (
                          <button
                            type="button"
                            onClick={() => (canClaim ? claimReward(video.id) : watchVideo(video))}
                            disabled={disabled}
                            className={v.buy}
                            style={canClaim ? toneVars("emerald") : undefined}
                          >
                            {!isCurrent && !capReached && starting !== video.id && <Svg d={PLAY} className="h-4 w-4" strokeWidth={2} />}
                            {label}
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                </Reveal>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
