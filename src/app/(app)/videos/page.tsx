"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";

interface Video {
  id: string;
  title: string;
  url: string;
  duration_sec: number;
  reward_cents: number;
  watched: boolean;
}

export default function VideosPage() {
  const [videos, setVideos] = useState<Video[]>([]);
  const [watching, setWatching] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => { load(); }, []);

  async function load() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const [videosRes, viewsRes] = await Promise.all([
      supabase.from("videos").select("*").eq("active", true),
      supabase.from("video_views").select("video_id").eq("user_id", user.id).eq("rewarded", true),
    ]);

    const watchedIds = new Set((viewsRes.data || []).map((v) => v.video_id));
    setVideos((videosRes.data || []).map((v) => ({ ...v, watched: watchedIds.has(v.id) })));
    setLoading(false);
  }

  async function watchVideo(video: Video) {
    if (video.watched || watching) return;
    setWatching(video.id);
    setCountdown(video.duration_sec);

    const interval = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          claimReward(video.id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }

  async function claimReward(videoId: string) {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    await supabase.rpc("claim_video_reward", {
      p_user_id: user.id,
      p_video_id: videoId,
    });

    setWatching(null);
    load();
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <h1>Watch & Earn</h1>
        <p>Watch short videos to earn rewards credited directly to your wallet.</p>
      </div>

      {videos.length === 0 ? (
        <div className="card max-w-lg">
          <p className="text-sm text-navy-400">No videos available at this time. Check back soon.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {videos.map((video) => (
            <div key={video.id} className="card-hover flex flex-col">
              <div className="aspect-video bg-navy-800 rounded-xl mb-4 flex items-center justify-center overflow-hidden">
                {watching === video.id ? (
                  <div className="text-center">
                    <div className="text-4xl font-heading font-extrabold text-emerald-400 mb-2">{countdown}s</div>
                    <p className="text-sm text-navy-300">Watching...</p>
                    <div className="mt-3 w-48 h-1.5 bg-navy-700 rounded-full overflow-hidden mx-auto">
                      <div
                        className="h-full bg-emerald-500 rounded-full transition-all duration-1000"
                        style={{ width: `${((video.duration_sec - countdown) / video.duration_sec) * 100}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <svg className="w-12 h-12 text-navy-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.985V5.653z" />
                  </svg>
                )}
              </div>
              <h3 className="font-semibold text-white mb-1">{video.title}</h3>
              <div className="flex items-center justify-between text-sm text-navy-400 mb-4">
                <span>{video.duration_sec}s</span>
                <span className="text-emerald-400 font-semibold">+{formatMoney(video.reward_cents)}</span>
              </div>
              <button
                onClick={() => watchVideo(video)}
                disabled={video.watched || watching !== null}
                className={video.watched ? "btn-secondary w-full !text-emerald-400 !border-emerald-500/30 cursor-default" : "btn-primary w-full"}
              >
                {video.watched ? "Completed" : watching === video.id ? "Watching..." : "Watch Now"}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
