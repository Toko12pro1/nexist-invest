"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { EmptyState, FieldHint, rowBtn } from "../_components/ui";

export default function AdminTasksPage() {
  const [tasks, setTasks] = useState<any[]>([]);
  const [form, setForm] = useState({ title: "", description: "", reward: "", dailyCap: "5" });
  const [editing, setEditing] = useState<any>(null);

  useEffect(() => { load(); }, []);

  async function load() {
    const supabase = createClient();
    const { data } = await supabase.from("tasks").select("*").order("created_at", { ascending: false });
    setTasks(data || []);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const payload = {
      title: form.title,
      description: form.description,
      reward_cents: Math.round(parseFloat(form.reward) * 100),
      daily_cap: parseInt(form.dailyCap),
    };
    const { error } = editing
      ? await supabase.from("tasks").update(payload).eq("id", editing.id)
      : await supabase.from("tasks").insert(payload);
    if (error) { alert(`Could not save this task: ${error.message}`); return; }
    setForm({ title: "", description: "", reward: "", dailyCap: "5" });
    setEditing(null);
    load();
  }

  async function toggleActive(id: string, active: boolean) {
    const supabase = createClient();
    const { error } = await supabase.from("tasks").update({ active: !active }).eq("id", id);
    if (error) { alert(`Could not change this task: ${error.message}`); return; }
    load();
  }

  return (
    <div>
      <div className="page-header"><h1>Tasks</h1><p>Manage task-to-earn entries.</p></div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        <div className="lg:col-span-2">
          {tasks.length === 0 ? (
            <EmptyState>No tasks yet.</EmptyState>
          ) : (
            <div className="card p-0! table-container">
              <table>
                <thead>
                  <tr>
                    <th>Title</th>
                    <th className="text-right">Reward</th>
                    <th className="text-right">Cap</th>
                    <th>Status</th>
                    <th className="text-right"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {tasks.map((t) => (
                    <tr key={t.id} className={editing?.id === t.id ? "[&>td]:bg-amber-50" : undefined}>
                      <td>
                        <div className="text-metal-900 font-medium">{t.title}</div>
                        {t.description && <div className="text-xs text-metal-500 max-w-md">{t.description}</div>}
                      </td>
                      <td className="text-right whitespace-nowrap tabular-nums font-semibold text-emerald-700">{formatMoney(t.reward_cents)}</td>
                      <td className="text-right tabular-nums">{t.daily_cap}</td>
                      <td>{t.active ? <span className="badge-success">Active</span> : <span className="badge-neutral">Off</span>}</td>
                      <td className="text-right">
                        <div className="inline-flex gap-2">
                          <button onClick={() => { setEditing(t); setForm({ title: t.title, description: t.description || "", reward: String(t.reward_cents / 100), dailyCap: String(t.daily_cap ?? 5) }); }} className={rowBtn("neutral")}>Edit</button>
                          <button onClick={() => toggleActive(t.id, t.active)} className={rowBtn(t.active ? "danger" : "approve")}>{t.active ? "Disable" : "Enable"}</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="card lg:sticky lg:top-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-sm font-semibold text-metal-900">{editing ? "Edit" : "Add"} Task</h2>
            {editing && <span className="badge-warning">Editing</span>}
          </div>
          <form onSubmit={save} className="space-y-4">
            <div>
              <label htmlFor="tk-title" className="label">Title</label>
              <input id="tk-title" type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="input-field text-sm" required />
            </div>
            <div>
              <label htmlFor="tk-description" className="label">Description</label>
              <textarea id="tk-description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} className="input-field text-sm resize-y" aria-describedby="tk-description-hint" />
              <FieldHint id="tk-description-hint">What the user has to do to earn the reward.</FieldHint>
            </div>
            <div>
              <label htmlFor="tk-reward" className="label">Reward (FCFA)</label>
              <input id="tk-reward" type="number" min="1" step="1" value={form.reward} onChange={(e) => setForm({ ...form, reward: e.target.value })} className="input-field text-sm tabular-nums" required />
            </div>
            <div>
              <label htmlFor="tk-cap" className="label">Daily Cap</label>
              <input id="tk-cap" type="number" min="1" step="1" value={form.dailyCap} onChange={(e) => setForm({ ...form, dailyCap: e.target.value })} className="input-field text-sm tabular-nums" required aria-describedby="tk-cap-hint" />
              <FieldHint id="tk-cap-hint">Maximum task rewards per user in any 24 hours (all tasks count).</FieldHint>
            </div>
            <button type="submit" className="btn-primary w-full text-sm py-2.5!">{editing ? "Update" : "Add Task"}</button>
          </form>
        </div>
      </div>
    </div>
  );
}
