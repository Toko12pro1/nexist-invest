"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";

export default function AdminTasksPage() {
  const [tasks, setTasks] = useState<any[]>([]);
  const [form, setForm] = useState({ title: "", description: "", reward: "" });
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
    const payload = { title: form.title, description: form.description, reward_cents: Math.round(parseFloat(form.reward) * 100) };
    if (editing) {
      await supabase.from("tasks").update(payload).eq("id", editing.id);
    } else {
      await supabase.from("tasks").insert(payload);
    }
    setForm({ title: "", description: "", reward: "" });
    setEditing(null);
    load();
  }

  async function toggleActive(id: string, active: boolean) {
    const supabase = createClient();
    await supabase.from("tasks").update({ active: !active }).eq("id", id);
    load();
  }

  return (
    <div>
      <div className="page-header"><h1>Tasks</h1><p>Manage task-to-earn entries.</p></div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2">
          {tasks.length === 0 ? (
            <div className="card"><p className="text-sm text-navy-400">No tasks yet.</p></div>
          ) : (
            <div className="card !p-0 table-container">
              <table>
                <thead><tr><th>Title</th><th>Reward</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  {tasks.map((t) => (
                    <tr key={t.id}>
                      <td><div className="text-white font-medium">{t.title}</div>{t.description && <div className="text-xs text-navy-400">{t.description}</div>}</td>
                      <td className="text-emerald-400">{formatMoney(t.reward_cents)}</td>
                      <td>{t.active ? <span className="badge-success">Active</span> : <span className="badge-neutral">Off</span>}</td>
                      <td>
                        <div className="flex gap-2">
                          <button onClick={() => { setEditing(t); setForm({ title: t.title, description: t.description || "", reward: String(t.reward_cents / 100) }); }} className="text-xs text-gold-400">Edit</button>
                          <button onClick={() => toggleActive(t.id, t.active)} className="text-xs text-navy-400 hover:text-white">{t.active ? "Disable" : "Enable"}</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="card">
          <h2 className="text-sm font-semibold text-white mb-4">{editing ? "Edit" : "Add"} Task</h2>
          <form onSubmit={save} className="space-y-4">
            <div><label className="label">Title</label><input type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="input-field text-sm" required /></div>
            <div><label className="label">Description</label><textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} className="input-field text-sm resize-y" /></div>
            <div><label className="label">Reward (USD)</label><input type="number" min="0.01" step="0.01" value={form.reward} onChange={(e) => setForm({ ...form, reward: e.target.value })} className="input-field text-sm" required /></div>
            <button type="submit" className="btn-primary w-full text-sm !py-2">{editing ? "Update" : "Add Task"}</button>
          </form>
        </div>
      </div>
    </div>
  );
}
