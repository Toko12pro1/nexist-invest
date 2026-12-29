"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import Reveal from "@/components/motion/Reveal";
import { friendlyError } from "@/lib/friendly-error";
import { useT } from "@/i18n/LanguageProvider";
import { toneVars, type Tone } from "@/lib/machine-visuals";
import v from "@/components/machines/visuals.module.css";

interface Task {
  id: string;
  title: string;
  description: string;
  reward_cents: number;
  completed: boolean;
}

/** Decorative colour and icon per task, in turn (tasks are free text set by the admin). */
const TASK_STYLES: { tone: Tone; icon: string }[] = [
  { tone: "violet", icon: "M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" },
  { tone: "sky", icon: "M3 3v1.5M3 21v-6m0 0l2.77-.693a9 9 0 016.208.682l.108.054a9 9 0 006.086.71l3.114-.732a48.524 48.524 0 01-.005-10.499l-3.11.732a9 9 0 01-6.085-.711l-.108-.054a9 9 0 00-6.208-.682L3 4.5M3 15V4.5" },
  { tone: "rose", icon: "M21 11.25v8.25a1.5 1.5 0 01-1.5 1.5H5.25a1.5 1.5 0 01-1.5-1.5v-8.25M12 4.875A2.625 2.625 0 109.375 7.5H12m0-2.625V7.5m0-2.625A2.625 2.625 0 1114.625 7.5H12m0 0V21m-8.625-9.75h18c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125h-18c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" },
  { tone: "teal", icon: "M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" },
  { tone: "indigo", icon: "M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" },
  { tone: "orange", icon: "M15.362 5.214A8.252 8.252 0 0112 21 8.25 8.25 0 016.038 7.048 8.287 8.287 0 009 9.6a8.983 8.983 0 013.361-6.867 8.21 8.21 0 003 2.48z" },
];

const CHECK = "M4.5 12.75l6 6 9-13.5";

function Svg({ d, className = "h-5 w-5", strokeWidth = 1.7 }: { d: string; className?: string; strokeWidth?: number }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}

function RewardChip({ cents, muted = false }: { cents: number; muted?: boolean }) {
  return (
    <span className={`${v.reward} ${muted ? "opacity-60" : ""}`}>
      <span className={v.coin} aria-hidden="true" />+{formatMoney(cents)}
    </span>
  );
}

function TasksSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" className="space-y-3">
      <span className="sr-only">{label}</span>
      {[0, 1, 2].map((i: number) => (
        <div key={i} className="card flex items-center gap-4 !p-5" aria-hidden="true">
          <span className="nx-skeleton block h-11 w-11 shrink-0 rounded-xl" />
          <div className="flex-1">
            <span className="nx-skeleton block h-4 w-1/2 rounded-full" />
            <span className="nx-skeleton mt-2 block h-3 w-3/4 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function TasksPage() {
  const t = useT();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [claiming, setClaiming] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => { load(); }, []);

  async function load() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }

    const [tasksRes, completionsRes] = await Promise.all([
      supabase.from("tasks").select("*").eq("active", true),
      supabase.from("task_completions").select("task_id").eq("user_id", user.id),
    ]);

    // A failed query must not look like "no tasks today".
    if (tasksRes.error || completionsRes.error) setError(friendlyError(t, tasksRes.error ?? completionsRes.error));
    const doneIds = new Set((completionsRes.data || []).map((c) => c.task_id));
    setTasks((tasksRes.data || []).map((task) => ({ ...task, completed: doneIds.has(task.id) })));
    setLoading(false);
  }

  async function claimTask(taskId: string) {
    setClaiming(taskId);
    setError("");
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setClaiming(null); setError(t("common.serverError.notAuthorized")); return; }

    const { error: rpcError } = await supabase.rpc("complete_task", {
      p_user_id: user.id,
      p_task_id: taskId,
    });
    if (rpcError) setError(friendlyError(t, rpcError));

    setClaiming(null);
    load();
  }

  const doneCount = tasks.filter((task: Task) => task.completed).length;
  const toEarn = tasks.filter((task: Task) => !task.completed).reduce((sum: number, task: Task) => sum + task.reward_cents, 0);
  const progress = tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;

  return (
    <div>
      <div className="page-header">
        <h1>{t("app.tasks.title")}</h1>
        <p>{t("app.tasks.subtitle")}</p>
      </div>

      {error && (
        <div role="alert" className="mb-6 max-w-2xl rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">{error}</div>
      )}

      {loading ? (
        <TasksSkeleton label={t("common.status.loading")} />
      ) : tasks.length === 0 ? (
        <div className="card max-w-lg overflow-hidden !px-5 !py-10 text-center">
          <div aria-hidden="true" className="relative mx-auto mb-5 h-24 w-40">
            <span className={`${v.emblem} absolute left-0 top-6 h-14 w-14 -rotate-12 rounded-2xl`} style={toneVars("sky")}>
              <Svg d={TASK_STYLES[1].icon} className="h-6 w-6" />
            </span>
            <span className={`${v.emblem} absolute left-1/2 top-0 z-10 h-16 w-16 -translate-x-1/2 rounded-2xl`} style={toneVars("violet")}>
              <Svg d={TASK_STYLES[0].icon} className="h-7 w-7" />
            </span>
            <span className={`${v.emblem} absolute right-0 top-6 h-14 w-14 rotate-12 rounded-2xl`} style={toneVars("amber")}>
              <span className={`${v.coin} !h-7 !w-7`} />
            </span>
          </div>
          <p className="text-base font-semibold text-metal-900">{t("app.tasks.emptyTitle")}</p>
          <p className="mx-auto mt-1 mb-5 max-w-sm text-sm text-metal-500">{t("app.tasks.emptyBody")}</p>
          <Link href="/videos" className="btn-secondary inline-flex text-sm !py-2.5 !px-5">{t("app.tasks.emptyCta")}</Link>
        </div>
      ) : (
        <div className="max-w-3xl">
          {/* Progress and what is left to earn, from the rows above (nothing invented). */}
          <Reveal>
            <section className={`mb-5 rounded-2xl p-4 sm:p-5 ${v.wash}`} style={toneVars("emerald")}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className={`${v.emblem} h-11 w-11 rounded-xl`} aria-hidden="true">
                    <Svg d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" className="h-5 w-5" />
                  </span>
                  <p className="text-sm font-semibold text-metal-900">{t("invest.tasks.progress", { done: doneCount, total: tasks.length })}</p>
                </div>
                {toEarn > 0 && (
                  <div className="flex items-center gap-2 text-xs font-medium text-metal-600">
                    {t("invest.tasks.toEarn")}
                    <RewardChip cents={toEarn} />
                  </div>
                )}
              </div>
              <div
                className={`mt-3.5 ${v.track}`}
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={tasks.length}
                aria-valuenow={doneCount}
                aria-label={t("invest.tasks.progress", { done: doneCount, total: tasks.length })}
              >
                {progress > 0 && <div className={`${v.fill} animate-nx-grow-x`} style={{ width: `${progress}%`, animationDelay: "200ms" }} />}
              </div>
              {doneCount === tasks.length && (
                <p className="mt-3 text-sm text-metal-600">{t("invest.tasks.allDone")}</p>
              )}
            </section>
          </Reveal>

          <ul className="space-y-3">
            {tasks.map((task: Task, i: number) => {
              const style = TASK_STYLES[i % TASK_STYLES.length];
              const tone: Tone = task.completed ? "emerald" : style.tone;
              return (
                <Reveal as="li" key={task.id} delay={Math.min(i, 6) * 50}>
                  <div
                    className={`flex flex-col gap-4 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 ${v.wash}`}
                    style={toneVars(tone)}
                  >
                    <div className="flex min-w-0 items-start gap-3.5">
                      <span className={`${v.emblem} h-11 w-11 rounded-xl`} aria-hidden="true">
                        <Svg d={task.completed ? CHECK : style.icon} className="h-5 w-5" strokeWidth={task.completed ? 2.2 : 1.7} />
                      </span>
                      <div className="min-w-0 pt-0.5">
                        <h3 className={`font-semibold leading-snug ${task.completed ? "text-metal-600" : "text-metal-900"}`}>{task.title}</h3>
                        {task.description && <p className="mt-0.5 text-sm leading-relaxed text-metal-500">{task.description}</p>}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center justify-between gap-3 pl-[3.625rem] sm:justify-end sm:pl-0">
                      <RewardChip cents={task.reward_cents} muted={task.completed} />
                      {task.completed ? (
                        <span className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-50 px-4 text-sm font-semibold text-emerald-700 ring-1 ring-emerald-600/15">
                          <Svg d={CHECK} className="h-4 w-4" strokeWidth={2.2} />
                          {t("app.tasks.done")}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => claimTask(task.id)}
                          disabled={claiming === task.id}
                          className={`${v.buy} !w-auto !px-5 !text-sm`}
                          style={toneVars("emerald")}
                        >
                          {claiming === task.id ? t("app.tasks.claiming") : t("app.tasks.claim")}
                        </button>
                      )}
                    </div>
                  </div>
                </Reveal>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
