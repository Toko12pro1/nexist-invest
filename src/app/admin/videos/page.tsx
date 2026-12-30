"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { EmptyState, FieldHint, rowBtn } from "../_components/ui";

export default function AdminVideosPage() {
  const [videos, setVideos] = useState<any[]>([]);
  const [form, setForm] = useState({ title: "", url: "", duration: "", reward: "", dailyCap: "5" });
  const [editing, setEditing] = useState<any>(null);

  useEffect(() => { load(); }, []);

  async function load() {
    const supabase = createClient();
    const { data } = await supabase.from("videos").select("*").order("created_at", { ascending: false });
    setVideos(data || []);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const payload = {
      title: form.title,
      url: form.url,
      duration_sec: parseInt(form.duration),
      reward_cents: Math.round(parseFloat(form.reward) * 100),
      daily_cap: parseInt(form.dailyCap),
    };
    const { error } = editing
      ? await supabase.from("videos").update(payload).eq("id", editing.id)
      : await supabase.from("videos").insert(payload);
    if (error) { alert(`Could not save this video: ${error.message}`); return; }
    setForm({ title: "", url: "", duration: "", reward: "", dailyCap: "5" });
    setEditing(null);
    load();
  }

  async function toggleActive(id: string, active: boolean) {
    const supabase = createClient();
    const { error } = await supabase.from("videos").update({ active: !active }).eq("id", id);
    if (error) { alert(`Could not change this video: ${error.message}`); return; }
    load();
  }

  return (
    <div>
      <div className="page-header"><h1>Videos</h1><p>Manage watch-to-earn videos.</p></div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        <div className="lg:col-span-2">
          {videos.length === 0 ? (
            <EmptyState>No videos yet.</EmptyState>
          ) : (
            <div className="card p-0! table-container">
              <table>
                <thead>
                  <tr>
                    <th>Title</th>
                    <th className="text-right">Duration</th>
                    <th className="text-right">Reward</th>
                    <th className="text-right">Cap</th>
                    <th>Status</th>
                    <th className="text-right"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {videos.map((v) => (
                    <tr key={v.id} className={editing?.id === v.id ? "[&>td]:bg-amber-50" : undefined}>
                      <td className="text-metal-900 font-medium">{v.title}</td>
                      <td className="text-right tabular-nums">{v.duration_sec}s</td>
                      <td className="text-right whitespace-nowrap tabular-nums font-semibold text-emerald-700">{formatMoney(v.reward_cents)}</td>
                      <td className="text-right tabular-nums">{v.daily_cap}</td>
                      <td>{v.active ? <span className="badge-success">Active</span> : <span className="badge-neutral">Off</span>}</td>
                      <td className="text-right">
                        <div className="inline-flex gap-2">
                          <button onClick={() => { setEditing(v); setForm({ title: v.title, url: v.url, duration: String(v.duration_sec), reward: String(v.reward_cents / 100), dailyCap: String(v.daily_cap) }); }} className={rowBtn("neutral")}>Edit</button>
                          <button onClick={() => toggleActive(v.id, v.active)} className={rowBtn(v.active ? "danger" : "approve")}>{v.active ? "Disable" : "Enable"}</button>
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
            <h2 className="text-sm font-semibold text-metal-900">{editing ? "Edit" : "Add"} Video</h2>
            {editing && <span className="badge-warning">Editing</span>}
          </div>
          <form onSubmit={save} className="space-y-4">
            <div>
              <label htmlFor="vd-title" className="label">Title</label>
              <input id="vd-title" type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="input-field text-sm" required />
            </div>
            <div>
              <label htmlFor="vd-url" className="label">URL</label>
              <input id="vd-url" type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} className="input-field text-sm" required aria-describedby="vd-url-hint" />
              <FieldHint id="vd-url-hint">Direct link to the video the user watches.</FieldHint>
            </div>
            <div>
              <label htmlFor="vd-duration" className="label">Duration (sec)</label>
              <input id="vd-duration" type="number" min="1" value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} className="input-field text-sm tabular-nums" required aria-describedby="vd-duration-hint" />
              <FieldHint id="vd-duration-hint">How long the user must watch before the reward is credited.</FieldHint>
            </div>
            <div>
              <label htmlFor="vd-reward" className="label">Reward (FCFA)</label>
              <input id="vd-reward" type="number" min="1" step="1" value={form.reward} onChange={(e) => setForm({ ...form, reward: e.target.value })} className="input-field text-sm tabular-nums" required />
            </div>
            <div>
              <label htmlFor="vd-cap" className="label">Daily Cap</label>
              <input id="vd-cap" type="number" min="1" value={form.dailyCap} onChange={(e) => setForm({ ...form, dailyCap: e.target.value })} className="input-field text-sm tabular-nums" required aria-describedby="vd-cap-hint" />
              <FieldHint id="vd-cap-hint">Maximum video rewards per user in any 24 hours (all videos count).</FieldHint>
            </div>
            <button type="submit" className="btn-primary w-full text-sm py-2.5!">{editing ? "Update" : "Add Video"}</button>
          </form>
        </div>
      </div>
    </div>
  );
}
