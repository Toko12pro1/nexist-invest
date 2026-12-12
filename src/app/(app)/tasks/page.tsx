"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";

interface Task {
  id: string;
  title: string;
  description: string;
  reward_cents: number;
  completed: boolean;
}

export default function TasksPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [claiming, setClaiming] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { load(); }, []);

  async function load() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const [tasksRes, completionsRes] = await Promise.all([
      supabase.from("tasks").select("*").eq("active", true),
      supabase.from("task_completions").select("task_id").eq("user_id", user.id),
    ]);

    const doneIds = new Set((completionsRes.data || []).map((c) => c.task_id));
    setTasks((tasksRes.data || []).map((t) => ({ ...t, completed: doneIds.has(t.id) })));
    setLoading(false);
  }

  async function claimTask(taskId: string) {
    setClaiming(taskId);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setClaiming(null); return; }

    await supabase.rpc("complete_task", {
      p_user_id: user.id,
      p_task_id: taskId,
    });

    setClaiming(null);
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
        <h1>Tasks</h1>
        <p>Complete tasks to earn bonus rewards. Each task can be completed once.</p>
      </div>

      {tasks.length === 0 ? (
        <div className="card max-w-lg">
          <p className="text-sm text-navy-400">No tasks available at this time. Check back soon.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {tasks.map((task) => (
            <div key={task.id} className="card flex items-center justify-between gap-4">
              <div className="flex items-start gap-4 min-w-0">
                <div className={`w-10 h-10 rounded-xl shrink-0 flex items-center justify-center ${task.completed ? "bg-emerald-500/15 border border-emerald-500/20" : "bg-navy-800 border border-navy-600"}`}>
                  {task.completed ? (
                    <svg className="w-5 h-5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  ) : (
                    <svg className="w-5 h-5 text-navy-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold text-white">{task.title}</h3>
                  {task.description && <p className="text-sm text-navy-400 mt-0.5">{task.description}</p>}
                </div>
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <span className="text-sm font-semibold text-emerald-400">+{formatMoney(task.reward_cents)}</span>
                <button
                  onClick={() => claimTask(task.id)}
                  disabled={task.completed || claiming === task.id}
                  className={task.completed ? "badge-success cursor-default" : "btn-primary !py-2 !px-4 text-sm"}
                >
                  {task.completed ? "Done" : claiming === task.id ? "..." : "Claim"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
