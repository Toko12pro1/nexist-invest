"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";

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
    if (editing) {
      await supabase.from("videos").update(payload).eq("id", editing.id);
    } else {
      await supabase.from("videos").insert(payload);
    }
    setForm({ title: "", url: "", duration: "", reward: "", dailyCap: "5" });
    setEditing(null);
    load();
  }

  async function toggleActive(id: string, active: boolean) {
    const supabase = createClient();
    await supabase.from("videos").update({ active: !active }).eq("id", id);
    load();
  }

  return (
    <div>
      <div className="page-header"><h1>Videos</h1><p>Manage watch-to-earn videos.</p></div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2">
          {videos.length === 0 ? (
            <div className="card"><p className="text-sm text-navy-400">No videos yet.</p></div>
          ) : (
            <div className="card !p-0 table-container">
              <table>
                <thead><tr><th>Title</th><th>Duration</th><th>Reward</th><th>Cap</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  {videos.map((v) => (
                    <tr key={v.id}>
                      <td className="text-white font-medium">{v.title}</td>
                      <td>{v.duration_sec}s</td>
                      <td className="text-emerald-400">{formatMoney(v.reward_cents)}</td>
                      <td>{v.daily_cap}</td>
                      <td>{v.active ? <span className="badge-success">Active</span> : <span className="badge-neutral">Off</span>}</td>
                      <td>
                        <div className="flex gap-2">
                          <button onClick={() => { setEditing(v); setForm({ title: v.title, url: v.url, duration: String(v.duration_sec), reward: String(v.reward_cents / 100), dailyCap: String(v.daily_cap) }); }} className="text-xs text-gold-400">Edit</button>
                          <button onClick={() => toggleActive(v.id, v.active)} className="text-xs text-navy-400 hover:text-white">{v.active ? "Disable" : "Enable"}</button>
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
          <h2 className="text-sm font-semibold text-white mb-4">{editing ? "Edit" : "Add"} Video</h2>
          <form onSubmit={save} className="space-y-4">
            <div><label className="label">Title</label><input type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="input-field text-sm" required /></div>
            <div><label className="label">URL</label><input type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} className="input-field text-sm" required /></div>
            <div><label className="label">Duration (sec)</label><input type="number" min="1" value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} className="input-field text-sm" required /></div>
            <div><label className="label">Reward (USD)</label><input type="number" min="0.01" step="0.01" value={form.reward} onChange={(e) => setForm({ ...form, reward: e.target.value })} className="input-field text-sm" required /></div>
            <div><label className="label">Daily Cap</label><input type="number" min="1" value={form.dailyCap} onChange={(e) => setForm({ ...form, dailyCap: e.target.value })} className="input-field text-sm" required /></div>
            <button type="submit" className="btn-primary w-full text-sm !py-2">{editing ? "Update" : "Add Video"}</button>
          </form>
        </div>
      </div>
    </div>
  );
}
