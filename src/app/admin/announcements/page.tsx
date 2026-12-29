"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatDateTime } from "@/lib/utils";
import {
  ANNOUNCEMENT_KINDS,
  ANNOUNCEMENT_KIND_ADMIN_LABELS,
  TICKER_TITLE_MAX,
  asAnnouncementKind,
  type AnnouncementKind,
} from "@/components/announcements/kinds";
import { EmptyState, FieldHint, rowBtn } from "../_components/ui";

type Announcement = {
  id: string;
  title: string;
  body: string;
  publish_at: string;
  expires_at?: string | null;
  audience: string;
  dismissible: boolean;
  kind?: string | null;
  priority?: number | null;
  show_in_ticker?: boolean | null;
  created_at: string;
};

type FormState = {
  title: string;
  body: string;
  audience: string;
  publishAt: string;
  expiresAt: string;
  dismissible: boolean;
  kind: AnnouncementKind;
  priority: string;
  showInTicker: boolean;
};

const EMPTY_FORM: FormState = {
  title: "",
  body: "",
  audience: "all",
  publishAt: "",
  expiresAt: "",
  dismissible: true,
  kind: "info",
  priority: "0",
  showInTicker: true,
};

type Status = "scheduled" | "live" | "expired";

function statusOf(a: Announcement, now: number): Status {
  if (new Date(a.publish_at).getTime() > now) return "scheduled";
  if (a.expires_at && new Date(a.expires_at).getTime() <= now) return "expired";
  return "live";
}

const STATUS_CHIP: Record<Status, { label: string; className: string }> = {
  scheduled: { label: "Scheduled", className: "badge-warning" },
  live: { label: "Live", className: "badge-success" },
  expired: { label: "Expired", className: "badge-neutral" },
};

/** Tinted chip per kind, same hues as the user ticker. */
const KIND_CHIP: Record<AnnouncementKind, string> = {
  info: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  update: "bg-sky-50 text-sky-800 ring-sky-600/20",
  maintenance: "bg-amber-50 text-amber-800 ring-amber-600/20",
  festive: "bg-yellow-50 text-yellow-800 ring-yellow-600/25",
  promo: "bg-violet-50 text-violet-800 ring-violet-600/20",
};

/** ISO timestamp -> value for <input type="datetime-local"> in the browser's time zone. */
function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** datetime-local value (browser time zone) -> ISO timestamp, or null when blank. */
function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** PostgREST / Postgres "unknown column": the database does not have migration 0015 yet. */
function isMissingColumn(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "PGRST204" || error.code === "42703" || /could not find the .* column|column .* does not exist/i.test(error.message || "");
}

export default function AdminAnnouncementsPage() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => { load(); }, []);

  // Status chips (scheduled / live / expired) follow the clock while the page is open.
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  async function load() {
    const supabase = createClient();
    const { data } = await supabase.from("announcements").select("*").order("created_at", { ascending: false });
    setAnnouncements((data as Announcement[] | null) || []);
    setNow(Date.now());
  }

  function resetForm() {
    setForm(EMPTY_FORM);
    setEditing(null);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const publishAt = fromLocalInput(form.publishAt) || (editing ? editing.publish_at : new Date().toISOString());
    const expiresAt = fromLocalInput(form.expiresAt);
    if (expiresAt && new Date(expiresAt).getTime() <= new Date(publishAt).getTime()) {
      setError("The expiry must be after the publish date.");
      return;
    }
    const priority = Math.max(0, Math.min(100, Math.round(Number(form.priority) || 0)));

    setSaving(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const legacy = {
      title: form.title.trim(),
      body: form.body.trim(),
      audience: form.audience,
      publish_at: publishAt,
      dismissible: form.dismissible,
      ...(editing ? {} : { created_by: user?.id }),
    };
    const payload = {
      ...legacy,
      expires_at: expiresAt,
      kind: form.kind,
      priority,
      show_in_ticker: form.showInTicker,
    };

    const write = (row: typeof legacy | typeof payload) =>
      editing
        ? supabase.from("announcements").update(row).eq("id", editing.id)
        : supabase.from("announcements").insert(row);

    let { error: saveError } = await write(payload);
    if (saveError && isMissingColumn(saveError)) {
      // Before migration 0015 is applied the ticker columns do not exist: save the rest.
      ({ error: saveError } = await write(legacy));
      if (!saveError) {
        setNotice("Saved without kind, priority, expiry and ticker settings: apply database migration 0015 to enable them.");
      }
    }
    setSaving(false);

    if (saveError) {
      setError(saveError.message || "Could not save the announcement.");
      return;
    }
    resetForm();
    load();
  }

  async function deleteAnnouncement(id: string) {
    if (!window.confirm("Delete this announcement?")) return;
    const supabase = createClient();
    const { error: deleteError } = await supabase.from("announcements").delete().eq("id", id);
    if (deleteError) setError(deleteError.message);
    if (editing?.id === id) resetForm();
    load();
  }

  function edit(a: Announcement) {
    setError(null);
    setNotice(null);
    setEditing(a);
    setForm({
      title: a.title,
      body: a.body,
      audience: a.audience,
      publishAt: toLocalInput(a.publish_at),
      expiresAt: toLocalInput(a.expires_at),
      dismissible: a.dismissible,
      kind: asAnnouncementKind(a.kind),
      priority: String(a.priority ?? 0),
      showInTicker: a.show_in_ticker ?? true,
    });
  }

  const titleLength = form.title.length;
  const titleTooLong = form.showInTicker && titleLength > TICKER_TITLE_MAX;

  return (
    <div>
      <div className="page-header">
        <h1>Announcements</h1>
        <p>Announcements show on the user dashboard and scroll in the ticker at the top of the app.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        <div className="lg:col-span-2 space-y-3">
          {announcements.length === 0 ? (
            <EmptyState>No announcements.</EmptyState>
          ) : announcements.map((a) => {
            const status = statusOf(a, now);
            const kind = asAnnouncementKind(a.kind);
            return (
              <div key={a.id} className={`card flex justify-between items-start gap-4 ${editing?.id === a.id ? "ring-1 ring-amber-200 border-amber-200" : ""} ${status === "expired" ? "opacity-75" : ""}`}>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={STATUS_CHIP[status].className}>{STATUS_CHIP[status].label}</span>
                    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${KIND_CHIP[kind]}`}>
                      {ANNOUNCEMENT_KIND_ADMIN_LABELS[kind]}
                    </span>
                    {(a.priority ?? 0) > 0 && <span className="badge-neutral tabular-nums">Priority {a.priority}</span>}
                  </div>
                  <h3 className="mt-2 font-semibold text-metal-900 wrap-break-word">{a.title}</h3>
                  <p className="text-sm text-metal-700 mt-1 whitespace-pre-line wrap-break-word">{a.body}</p>
                  <div className="flex flex-wrap items-center gap-2 mt-3">
                    <span className="badge-neutral">
                      {status === "scheduled" ? "Publishes" : "Published"} {formatDateTime(a.publish_at)}
                    </span>
                    {a.expires_at && (
                      <span className="badge-neutral">
                        {status === "expired" ? "Expired" : "Expires"} {formatDateTime(a.expires_at)}
                      </span>
                    )}
                    <span className="badge-neutral capitalize">{String(a.audience).replace(/_/g, " ")}</span>
                    {a.show_in_ticker === false && <span className="badge-neutral">Not in ticker</span>}
                    {!a.dismissible && <span className="badge-warning">Not dismissible</span>}
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button onClick={() => edit(a)} className={rowBtn("neutral")}>Edit</button>
                  <button onClick={() => deleteAnnouncement(a.id)} className={rowBtn("danger")}>Delete</button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="card lg:sticky lg:top-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-sm font-semibold text-metal-900">{editing ? "Edit" : "New"} Announcement</h2>
            {editing && <span className="badge-warning">Editing</span>}
          </div>
          <form onSubmit={save} className="space-y-4">
            <div>
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor="an-title" className="label">Title</label>
                {form.showInTicker && (
                  <span className={`text-xs tabular-nums ${titleTooLong ? "font-semibold text-red-700" : "text-metal-500"}`} aria-live="polite">
                    {titleLength}/{TICKER_TITLE_MAX}
                  </span>
                )}
              </div>
              <input
                id="an-title"
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                maxLength={form.showInTicker ? TICKER_TITLE_MAX : undefined}
                className="input-field text-sm"
                aria-describedby="an-title-hint"
                required
              />
              <FieldHint id="an-title-hint">
                {form.showInTicker
                  ? `The ticker scrolls the title: keep it short (${TICKER_TITLE_MAX} characters max). Users tap it to read the body.`
                  : "Shown on the dashboard only."}
              </FieldHint>
            </div>
            <div>
              <label htmlFor="an-body" className="label">Body</label>
              <textarea id="an-body" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} rows={4} className="input-field text-sm resize-y" required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="an-kind" className="label">Kind</label>
                <select id="an-kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: asAnnouncementKind(e.target.value) })} className="input-field text-sm">
                  {ANNOUNCEMENT_KINDS.map((k) => (
                    <option key={k} value={k}>{ANNOUNCEMENT_KIND_ADMIN_LABELS[k]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="an-priority" className="label">Priority</label>
                <input
                  id="an-priority"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  step={1}
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value })}
                  className="input-field text-sm tabular-nums"
                  aria-describedby="an-priority-hint"
                />
              </div>
            </div>
            <FieldHint id="an-priority-hint">Kind sets the ticker colour. Higher priority scrolls first (0–100).</FieldHint>
            <div>
              <label htmlFor="an-audience" className="label">Audience</label>
              <select id="an-audience" value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })} className="input-field text-sm" aria-describedby="an-audience-hint">
                <option value="all">All Users</option>
                <option value="machine_holders">Machine Holders Only</option>
              </select>
              <FieldHint id="an-audience-hint">Machine holders = users with at least one active machine.</FieldHint>
            </div>
            <div>
              <label htmlFor="an-publish" className="label">Publish Date</label>
              <input id="an-publish" type="datetime-local" value={form.publishAt} onChange={(e) => setForm({ ...form, publishAt: e.target.value })} className="input-field text-sm" aria-describedby="an-publish-hint" />
              <FieldHint id="an-publish-hint">{editing ? "Blank keeps the current publish date." : "Blank publishes immediately."}</FieldHint>
            </div>
            <div>
              <label htmlFor="an-expires" className="label">Expiry</label>
              <input id="an-expires" type="datetime-local" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} className="input-field text-sm" aria-describedby="an-expires-hint" />
              <FieldHint id="an-expires-hint">Optional. After this moment users no longer see it. Blank never expires.</FieldHint>
            </div>
            <label className="flex items-center gap-2.5 cursor-pointer rounded-xl border border-metal-100 bg-metal-50 px-4 py-3">
              <input type="checkbox" checked={form.showInTicker} onChange={(e) => setForm({ ...form, showInTicker: e.target.checked })} className="h-4 w-4 rounded accent-emerald-600" />
              <span className="text-sm font-medium text-metal-900">Show in ticker</span>
              <span className="text-xs text-metal-500">Scrolling bar at the top</span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer rounded-xl border border-metal-100 bg-metal-50 px-4 py-3">
              <input type="checkbox" checked={form.dismissible} onChange={(e) => setForm({ ...form, dismissible: e.target.checked })} className="h-4 w-4 rounded accent-emerald-600" />
              <span className="text-sm font-medium text-metal-900">Dismissible</span>
              <span className="text-xs text-metal-500">Users can close it</span>
            </label>
            {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            {notice && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{notice}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={saving || titleTooLong} className="btn-primary flex-1 text-sm py-2.5!">{saving ? "Saving…" : editing ? "Update" : "Publish"}</button>
              {editing && <button type="button" onClick={resetForm} className="btn-secondary flex-1 text-sm py-2.5!">Cancel</button>}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
