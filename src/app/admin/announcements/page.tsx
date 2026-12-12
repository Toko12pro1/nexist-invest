"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatDateTime } from "@/lib/utils";

export default function AdminAnnouncementsPage() {
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [form, setForm] = useState({ title: "", body: "", audience: "all", publishAt: "", dismissible: true });
  const [editing, setEditing] = useState<any>(null);

  useEffect(() => { load(); }, []);

  async function load() {
    const supabase = createClient();
    const { data } = await supabase.from("announcements").select("*").order("created_at", { ascending: false });
    setAnnouncements(data || []);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const payload = {
      title: form.title,
      body: form.body,
      audience: form.audience,
      publish_at: form.publishAt || new Date().toISOString(),
      dismissible: form.dismissible,
      created_by: user?.id,
    };

    if (editing) {
      await supabase.from("announcements").update(payload).eq("id", editing.id);
    } else {
      await supabase.from("announcements").insert(payload);
    }

    setForm({ title: "", body: "", audience: "all", publishAt: "", dismissible: true });
    setEditing(null);
    load();
  }

  async function deleteAnnouncement(id: string) {
    const supabase = createClient();
    await supabase.from("announcements").delete().eq("id", id);
    load();
  }

  function edit(a: any) {
    setEditing(a);
    setForm({ title: a.title, body: a.body, audience: a.audience, publishAt: a.publish_at?.split("T")[0] || "", dismissible: a.dismissible });
  }

  return (
    <div>
      <div className="page-header">
        <h1>Announcements</h1>
        <p>Create announcements visible to users on their dashboard.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-3">
          {announcements.length === 0 ? (
            <div className="card"><p className="text-sm text-navy-400">No announcements.</p></div>
          ) : announcements.map((a) => (
            <div key={a.id} className="card flex justify-between items-start gap-4">
              <div className="min-w-0">
                <h3 className="font-semibold text-white">{a.title}</h3>
                <p className="text-sm text-navy-300 mt-1">{a.body}</p>
                <div className="flex gap-3 mt-2 text-xs text-navy-500">
                  <span>{formatDateTime(a.publish_at)}</span>
                  <span className="capitalize">{a.audience}</span>
                </div>
              </div>
              <div className="flex gap-2 shrink-0">
                <button onClick={() => edit(a)} className="text-xs text-gold-400 hover:text-gold-300">Edit</button>
                <button onClick={() => deleteAnnouncement(a.id)} className="text-xs text-red-400 hover:text-red-300">Delete</button>
              </div>
            </div>
          ))}
        </div>

        <div className="card">
          <h2 className="text-sm font-semibold text-white mb-4">{editing ? "Edit" : "New"} Announcement</h2>
          <form onSubmit={save} className="space-y-4">
            <div><label className="label">Title</label><input type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="input-field text-sm" required /></div>
            <div><label className="label">Body</label><textarea value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} rows={4} className="input-field text-sm resize-y" required /></div>
            <div>
              <label className="label">Audience</label>
              <select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })} className="input-field text-sm">
                <option value="all">All Users</option>
                <option value="machine_holders">Machine Holders Only</option>
              </select>
            </div>
            <div><label className="label">Publish Date <span className="text-navy-500">(blank = now)</span></label><input type="datetime-local" value={form.publishAt} onChange={(e) => setForm({ ...form, publishAt: e.target.value })} className="input-field text-sm" /></div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.dismissible} onChange={(e) => setForm({ ...form, dismissible: e.target.checked })} className="accent-emerald-500" />
              <span className="text-sm text-navy-300">Dismissible</span>
            </label>
            <div className="flex gap-2">
              <button type="submit" className="btn-primary flex-1 text-sm !py-2">{editing ? "Update" : "Publish"}</button>
              {editing && <button type="button" onClick={() => { setEditing(null); setForm({ title: "", body: "", audience: "all", publishAt: "", dismissible: true }); }} className="btn-secondary flex-1 text-sm !py-2">Cancel</button>}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
