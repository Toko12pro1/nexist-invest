"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import Reveal from "@/components/motion/Reveal";
import { friendlyError } from "@/lib/friendly-error";
import { useT } from "@/i18n/LanguageProvider";

interface Task {
  id: string;
  title: string;
  description: string;
  reward_cents: number;
  completed: boolean;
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
        <h1>{t("app.tasks.title")}</h1>
        <p>{t("app.tasks.subtitle")}</p>
      </div>

      {error && (
        <div role="alert" className="mb-6 max-w-2xl rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">{error}</div>
      )}

      {tasks.length === 0 ? (
        <div className="card max-w-lg text-center py-10">
          <div className="mx-auto mb-3 w-11 h-11 rounded-full bg-metal-50 text-metal-500 flex items-center justify-center">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <p className="text-sm font-medium text-metal-900">{t("app.tasks.emptyTitle")}</p>
          <p className="text-sm text-metal-500 mt-1 mb-5">{t("app.tasks.emptyBody")}</p>
          <Link href="/videos" className="btn-secondary inline-block text-sm !py-2.5 !px-5">{t("app.tasks.emptyCta")}</Link>
        </div>
      ) : (
        <div className="space-y-3">
          {tasks.map((task, i) => (
            <Reveal key={task.id} delay={Math.min(i, 6) * 50}>
              <div className="card !p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-4 min-w-0">
                  <div className={`w-10 h-10 rounded-xl shrink-0 flex items-center justify-center border ${task.completed ? "bg-emerald-50 border-emerald-200" : "bg-metal-50 border-metal-200"}`}>
                    {task.completed ? (
                      <svg className="w-5 h-5 text-emerald-700" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    ) : (
                      <svg className="w-5 h-5 text-metal-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-semibold text-metal-900">{task.title}</h3>
                    {task.description && <p className="text-sm text-metal-500 mt-0.5 leading-relaxed">{task.description}</p>}
                  </div>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pl-14 sm:pl-0">
                  <span className="text-sm font-semibold text-emerald-700 tabular-nums whitespace-nowrap">+{formatMoney(task.reward_cents)}</span>
                  <button
                    onClick={() => claimTask(task.id)}
                    disabled={task.completed || claiming === task.id}
                    className={task.completed ? "badge-success cursor-default" : "btn-primary min-h-11 !py-2 !px-4 text-sm"}
                  >
                    {task.completed ? t("app.tasks.done") : claiming === task.id ? t("app.tasks.claiming") : t("app.tasks.claim")}
                  </button>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      )}
    </div>
  );
}
