"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { friendlyError } from "@/lib/friendly-error";
import Reveal from "@/components/motion/Reveal";
import { useT } from "@/i18n/LanguageProvider";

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

interface Video {
  id: string;
  title: string;
  url: string;
  duration_sec: number;
  reward_cents: number;
  daily_cap: number;
  watched: boolean;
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
    const watchedIds = new Set((viewsRes.data || []).map((v) => v.video_id));
    setVideos((videosRes.data || []).map((v) => ({ ...v, watched: watchedIds.has(v.id) })));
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

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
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

      {videos.length === 0 ? (
        <div className="card max-w-lg text-center py-10">
          <div className="mx-auto mb-3 w-11 h-11 rounded-full bg-metal-50 text-metal-500 flex items-center justify-center">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.985V5.653z" />
            </svg>
          </div>
          <p className="text-sm font-medium text-metal-900">{t("app.videos.emptyTitle")}</p>
          <p className="text-sm text-metal-500 mt-1 mb-5">{t("app.videos.emptyBody")}</p>
          <Link href="/tasks" className="btn-secondary inline-block text-sm !py-2.5 !px-5">{t("app.videos.emptyCta")}</Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {videos.map((video, i) => {
            const isCurrent = watching === video.id;
            const canClaim = isCurrent && countdown === 0;
            const capReached = !video.watched && !isCurrent && claimsToday >= Number(video.daily_cap);
            const disabled =
              video.watched ||
              claiming ||
              starting !== null ||
              (isCurrent ? countdown > 0 : watching !== null || capReached);
            const label = video.watched
              ? t("app.videos.completed")
              : isCurrent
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

            return (
              <Reveal key={video.id} delay={Math.min(i, 5) * 60} className="h-full">
                <div className="card-hover flex flex-col h-full !p-5">
                  <div className={`aspect-video rounded-xl mb-4 flex items-center justify-center overflow-hidden border ${
                    isCurrent ? "bg-emerald-50/60 border-emerald-200" : "bg-metal-50 border-metal-100"
                  }`}>
                    {isCurrent ? (
                      <div className="text-center px-4" aria-live="polite">
                        {canClaim ? (
                          <p className="text-sm font-medium text-emerald-800">{t("invest.videos.ready")}</p>
                        ) : (
                          <>
                            <div className="text-4xl font-semibold tabular-nums text-emerald-700 mb-1">{t("app.videos.seconds", { count: countdown })}</div>
                            <p className="text-sm text-metal-600">{t("app.videos.watching")}</p>
                          </>
                        )}
                        <div className="mt-3 w-48 h-1.5 bg-metal-100 rounded-full overflow-hidden mx-auto">
                          <div
                            className="h-full bg-emerald-600 rounded-full transition-all duration-1000"
                            style={{ width: `${video.duration_sec > 0 ? Math.min(100, ((video.duration_sec - countdown) / video.duration_sec) * 100) : 100}%` }}
                          />
                        </div>
                        {safeVideoUrl(video.url) && (
                          <a
                            href={safeVideoUrl(video.url) ?? undefined}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded text-sm font-medium text-emerald-700 hover:text-emerald-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                          >
                            {t("common.action.openVideo")}
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                            </svg>
                          </a>
                        )}
                      </div>
                    ) : (
                      <span className={`w-14 h-14 rounded-full flex items-center justify-center shadow-sm ring-1 ${
                        video.watched ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-white text-metal-600 ring-metal-200"
                      }`}>
                        {video.watched ? (
                          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                          </svg>
                        ) : (
                          <svg className="w-6 h-6 translate-x-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.985V5.653z" />
                          </svg>
                        )}
                      </span>
                    )}
                  </div>
                  <h3 className="font-semibold text-metal-900 mb-1">{video.title}</h3>
                  <div className="flex items-center justify-between text-sm text-metal-500 mb-4">
                    <span className="inline-flex items-center gap-1.5">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      {t("app.videos.seconds", { count: video.duration_sec })}
                    </span>
                    <span className="text-emerald-700 font-semibold tabular-nums">+{formatMoney(video.reward_cents)}</span>
                  </div>
                  <div className="mt-auto">
                    <button
                      onClick={() => (canClaim ? claimReward(video.id) : watchVideo(video))}
                      disabled={disabled}
                      className={video.watched ? "btn-secondary w-full !text-emerald-700 !border-emerald-200 !bg-emerald-50 cursor-default" : "btn-primary w-full"}
                    >
                      {label}
                    </button>
                  </div>
                </div>
              </Reveal>
            );
          })}
        </div>
      )}
    </div>
  );
}
