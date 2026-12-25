"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatDateTime } from "@/lib/utils";
import { EmptyState, FieldHint, rowBtn } from "../_components/ui";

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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        <div className="lg:col-span-2 space-y-3">
          {announcements.length === 0 ? (
            <EmptyState>No announcements.</EmptyState>
          ) : announcements.map((a) => (
            <div key={a.id} className={`card flex justify-between items-start gap-4 ${editing?.id === a.id ? "ring-1 ring-amber-200 border-amber-200" : ""}`}>
              <div className="min-w-0">
                <h3 className="font-semibold text-metal-900">{a.title}</h3>
                <p className="text-sm text-metal-700 mt-1">{a.body}</p>
                <div className="flex flex-wrap items-center gap-2 mt-3">
                  <span className="badge-neutral">{formatDateTime(a.publish_at)}</span>
                  <span className="badge-neutral capitalize">{String(a.audience).replace(/_/g, " ")}</span>
                  {!a.dismissible && <span className="badge-warning">Not dismissible</span>}
                </div>
              </div>
              <div className="flex gap-2 shrink-0">
                <button onClick={() => edit(a)} className={rowBtn("neutral")}>Edit</button>
                <button onClick={() => deleteAnnouncement(a.id)} className={rowBtn("danger")}>Delete</button>
              </div>
            </div>
          ))}
        </div>

        <div className="card lg:sticky lg:top-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-sm font-semibold text-metal-900">{editing ? "Edit" : "New"} Announcement</h2>
            {editing && <span className="badge-warning">Editing</span>}
          </div>
          <form onSubmit={save} className="space-y-4">
            <div>
              <label htmlFor="an-title" className="label">Title</label>
              <input id="an-title" type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="input-field text-sm" required />
            </div>
            <div>
              <label htmlFor="an-body" className="label">Body</label>
              <textarea id="an-body" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} rows={4} className="input-field text-sm resize-y" required />
            </div>
            <div>
              <label htmlFor="an-audience" className="label">Audience</label>
              <select id="an-audience" value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })} className="input-field text-sm">
                <option value="all">All Users</option>
                <option value="machine_holders">Machine Holders Only</option>
              </select>
            </div>
            <div>
              <label htmlFor="an-publish" className="label">Publish Date</label>
              <input id="an-publish" type="datetime-local" value={form.publishAt} onChange={(e) => setForm({ ...form, publishAt: e.target.value })} className="input-field text-sm" aria-describedby="an-publish-hint" />
              <FieldHint id="an-publish-hint">Blank publishes immediately.</FieldHint>
            </div>
            <label className="flex items-center gap-2.5 cursor-pointer rounded-xl border border-metal-100 bg-metal-50 px-4 py-3">
              <input type="checkbox" checked={form.dismissible} onChange={(e) => setForm({ ...form, dismissible: e.target.checked })} className="h-4 w-4 rounded accent-emerald-600" />
              <span className="text-sm font-medium text-metal-900">Dismissible</span>
              <span className="text-xs text-metal-500">Users can close it</span>
            </label>
            <div className="flex gap-2">
              <button type="submit" className="btn-primary flex-1 text-sm py-2.5!">{editing ? "Update" : "Publish"}</button>
              {editing && <button type="button" onClick={() => { setEditing(null); setForm({ title: "", body: "", audience: "all", publishAt: "", dismissible: true }); }} className="btn-secondary flex-1 text-sm py-2.5!">Cancel</button>}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
