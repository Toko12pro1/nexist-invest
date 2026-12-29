"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";
import { formatDateTime } from "@/lib/utils";
import { LOCALES, LOCALE_NAMES, type Locale } from "@/i18n/config";
import FlyerSlide from "@/components/flyers/FlyerSlide";
import {
  FLYER_BUCKET,
  FLYER_COLUMNS,
  FLYER_CTA_MAX,
  FLYER_IMAGE_MAX_BYTES,
  FLYER_IMAGE_TYPES,
  FLYER_LINK_SUGGESTIONS,
  FLYER_PRESETS,
  FLYER_SUBTITLE_MAX,
  FLYER_TITLE_MAX,
  SITE_PHOTOS,
  flyerStatus,
  isHexColor,
  isSafeInternalHref,
  presetOf,
  resolveFlyerImage,
  sitePhotoPath,
  type Flyer,
  type FlyerContent,
  type FlyerDesign,
  type FlyerPreset,
  type FlyerStatus,
  type SitePhoto,
} from "@/components/flyers/flyer-model";
import { EmptyState, FieldHint, SectionTitle, Spinner, Switch, rowBtn } from "../_components/ui";

/* ---------- Form model ---------- */

type ImageMode = "none" | "site" | "upload";

type FormState = {
  title: string;
  subtitle: string;
  showCta: boolean;
  ctaLabel: string;
  ctaHref: string;
  ctaCustom: boolean;
  design: FlyerDesign;
  /** "" = the preset's own accent. */
  accent: string;
  imageMode: ImageMode;
  sitePhoto: string;
  /** Bucket path of the image already saved on this flyer. */
  uploadPath: string;
  locale: "" | Locale;
  startsAt: string;
  endsAt: string;
  active: boolean;
};

const EMPTY_FORM: FormState = {
  title: "",
  subtitle: "",
  showCta: true,
  ctaLabel: "",
  ctaHref: "/machines",
  ctaCustom: false,
  design: "emerald",
  accent: "",
  imageMode: "none",
  sitePhoto: SITE_PHOTOS[0]?.src ?? "",
  uploadPath: "",
  locale: "",
  startsAt: "",
  endsAt: "",
  active: true,
};

type PendingUpload = { blob: Blob; url: string; type: string; ext: string; name: string };

/** Phone preview: a 390 px screen shows the carousel 343 px wide; its standard banner is 343 x 172. */
const PHONE_FRAME_WIDTH = 343;
const PHONE_BANNER_HEIGHT = 172;
/** Beyond this the flyer stretches every slide of the carousel noticeably. */
const PHONE_COMFORT_HEIGHT = 200;

const STATUS_LABEL: Record<FlyerStatus, string> = {
  live: "Live",
  scheduled: "Scheduled",
  ended: "Ended",
  inactive: "Inactive",
};
const STATUS_CLASS: Record<FlyerStatus, string> = {
  live: "badge-success",
  scheduled: "badge-warning",
  ended: "badge-neutral",
  inactive: "badge-neutral",
};

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** ISO timestamp -> value for <input type="datetime-local"> (local time). */
function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** datetime-local value (local time) -> ISO, or null when blank/invalid. */
function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function formatBytes(n: number): string {
  return n >= 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

function formFromFlyer(f: Flyer): FormState {
  const image = resolveFlyerImage(f.image_path);
  const suggested = FLYER_LINK_SUGGESTIONS.some((l: { href: string }) => l.href === f.cta_href);
  return {
    title: f.title,
    subtitle: f.subtitle ?? "",
    showCta: !!f.cta_label && !!f.cta_href,
    ctaLabel: f.cta_label ?? "",
    ctaHref: f.cta_href ?? "/machines",
    ctaCustom: !!f.cta_href && !suggested,
    design: f.design,
    accent: isHexColor(f.accent) ? f.accent : "",
    imageMode: image ? (image.kind === "site" ? "site" : "upload") : "none",
    sitePhoto: image?.kind === "site" ? image.src : SITE_PHOTOS[0]?.src ?? "",
    uploadPath: image?.kind === "upload" ? image.path : "",
    locale: f.locale ?? "",
    startsAt: toLocalInput(f.starts_at),
    endsAt: toLocalInput(f.ends_at),
    active: f.active,
  };
}

/** What the preview renders for the current form. */
function contentFromForm(form: FormState): FlyerContent {
  return {
    title: form.title.trim() || "Your title here",
    subtitle: form.subtitle.trim() || null,
    cta_label: form.showCta ? form.ctaLabel.trim() || "Button" : null,
    cta_href: form.showCta ? (isSafeInternalHref(form.ctaHref) ? form.ctaHref : "/") : null,
    design: form.design,
    accent: form.accent || null,
    image_path:
      form.imageMode === "site" && form.sitePhoto
        ? sitePhotoPath(form.sitePhoto)
        : form.imageMode === "upload" && form.uploadPath
          ? form.uploadPath
          : null,
  };
}

/**
 * Check the type, then shrink big photos in the browser (max 1600 px wide, WebP or
 * JPEG) so the dashboard stays light on low-end phones. Throws a readable message.
 */
async function prepareImage(file: File): Promise<{ blob: Blob; type: string; ext: string }> {
  if (!FLYER_IMAGE_TYPES.includes(file.type)) throw new Error("Use a JPEG, PNG or WebP image.");
  const extOf = (type: string) => (type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg");
  const MAX_WIDTH = 1600;
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    bitmap = null;
  }
  try {
    if (bitmap && (bitmap.width > MAX_WIDTH || file.size > 600 * 1024)) {
      const scale = Math.min(1, MAX_WIDTH / bitmap.width);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const encode = (type: string) =>
          new Promise<Blob | null>((resolve: (b: Blob | null) => void) => canvas.toBlob(resolve, type, 0.85));
        let out = await encode("image/webp");
        if (!out || out.type !== "image/webp") out = await encode("image/jpeg");
        if (out && FLYER_IMAGE_TYPES.includes(out.type) && out.size < file.size) {
          return { blob: out, type: out.type, ext: extOf(out.type) };
        }
      }
    }
  } finally {
    bitmap?.close();
  }
  if (file.size > FLYER_IMAGE_MAX_BYTES) {
    throw new Error(`This image is ${formatBytes(file.size)}; the limit is ${formatBytes(FLYER_IMAGE_MAX_BYTES)}.`);
  }
  return { blob: file, type: file.type, ext: extOf(file.type) };
}

function newObjectPath(ext: string): string {
  return `${new Date().getFullYear()}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
}

/* ---------- Small pieces ---------- */

/**
 * Lays its child out at `baseWidth` (the phone size) and scales it down to fit the
 * available width. Layout inside stays at the true size, so measurements are real.
 */
function ScaledFrame({ baseWidth, height, className = "", children }: { baseWidth: number; height?: number; className?: string; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [innerHeight, setInnerHeight] = useState(height ?? PHONE_BANNER_HEIGHT);

  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const update = () => {
      setScale(Math.min(1, o.clientWidth / baseWidth || 1));
      setInnerHeight(height ?? i.offsetHeight);
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(update);
    ro.observe(o);
    ro.observe(i);
    return () => ro.disconnect();
  }, [baseWidth, height]);

  return (
    <div ref={outer} className={className} style={{ height: innerHeight * scale }}>
      <div
        ref={inner}
        className="overflow-hidden rounded-2xl"
        style={{ width: baseWidth, height, transform: `scale(${scale})`, transformOrigin: "top left" }}
      >
        {children}
      </div>
    </div>
  );
}

function Counter({ value, max, id }: { value: string; max: number; id: string }) {
  const n = value.length;
  return (
    <span id={id} className={`text-xs tabular-nums ${n > max ? "font-semibold text-red-700" : n > max * 0.85 ? "text-amber-800" : "text-metal-500"}`}>
      {n}/{max}
    </span>
  );
}

function ArrowIcon({ up }: { up: boolean }) {
  return (
    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={up ? "M4.5 15.75l7.5-7.5 7.5 7.5" : "M19.5 8.25l-7.5 7.5-7.5-7.5"} />
    </svg>
  );
}

function windowText(f: Flyer): string {
  const from = formatDateTime(f.starts_at);
  return f.ends_at ? `${from} → ${formatDateTime(f.ends_at)}` : `From ${from}, no end date`;
}

/* ---------- Page ---------- */

export default function AdminFlyersPage() {
  const [flyers, setFlyers] = useState<Flyer[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editing, setEditing] = useState<Flyer | null>(null);
  const [pending, setPending] = useState<PendingUpload | null>(null);
  const [imageError, setImageError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [listError, setListError] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Flyer | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [metrics, setMetrics] = useState<{ titleLines: number; subtitleLines: number; height: number } | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    load();
  }, []);

  // Free the local preview URL when it is replaced or the page closes.
  useEffect(() => {
    return () => {
      if (pending) URL.revokeObjectURL(pending.url);
    };
  }, [pending]);

  async function load() {
    const supabase = createClient();
    const { data, error: dbError } = await supabase
      .from("flyers")
      .select(FLYER_COLUMNS)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (dbError) {
      setLoadError(
        /flyers/i.test(dbError.message) && /(exist|find|schema cache)/i.test(dbError.message)
          ? "The flyers table does not exist yet. Apply migration 0016_flyers.sql in the Supabase SQL Editor."
          : dbError.message
      );
      setFlyers([]);
    } else {
      setLoadError("");
      setFlyers((data as unknown as Flyer[]) ?? []);
    }
    setLoading(false);
  }

  const preview = useMemo(() => contentFromForm(form), [form]);
  const previewImageUrl = form.imageMode === "upload" && pending ? pending.url : null;

  // Measure the phone preview (true 343 px layout) after every change, and once the fonts load.
  useLayoutEffect(() => {
    const root = previewRef.current;
    if (!root) return;
    const measure = () => {
      const lines = (el: HTMLElement | null) => {
        if (!el) return 0;
        const lh = parseFloat(getComputedStyle(el).lineHeight);
        return lh > 0 ? Math.round(el.scrollHeight / lh) : 0;
      };
      const panel = root.querySelector<HTMLElement>("[data-design]");
      setMetrics({
        titleLines: lines(root.querySelector<HTMLElement>('[data-flyer-part="title"]')),
        subtitleLines: lines(root.querySelector<HTMLElement>('[data-flyer-part="subtitle"]')),
        height: panel ? Math.round(panel.offsetHeight) : 0,
      });
    };
    measure();
    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled) measure();
    });
    return () => {
      cancelled = true;
    };
  }, [preview, previewImageUrl]);

  const warnings: string[] = [];
  if (metrics) {
    if (metrics.titleLines > 3) warnings.push(`The title needs ${metrics.titleLines} lines on a 390 px phone and is cut off after 3. Shorten it.`);
    else if (metrics.titleLines === 3) warnings.push("The title wraps to 3 lines on a 390 px phone. Two lines read best.");
    if (metrics.subtitleLines > 2) warnings.push("The subtitle is cut off on phones (more than 2 lines). Shorten it.");
    if (metrics.height > PHONE_COMFORT_HEIGHT && metrics.titleLines <= 3)
      warnings.push(`On phones this flyer is ${metrics.height} px tall (standard banner ${PHONE_BANNER_HEIGHT} px): every slide grows to match. Shorter text keeps the carousel tidy.`);
  }

  function update(patch: Partial<FormState>) {
    setForm((f: FormState) => ({ ...f, ...patch }));
  }

  function clearPending() {
    setPending(null);
    setImageError("");
    if (fileRef.current) fileRef.current.value = "";
  }

  function resetForm() {
    setEditing(null);
    setForm(EMPTY_FORM);
    clearPending();
    setError("");
  }

  function startEdit(f: Flyer) {
    setEditing(f);
    setForm(formFromFlyer(f));
    clearPending();
    setError("");
    setNotice("");
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches) {
      editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  async function onPickFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setImageError("");
    if (!file) return;
    try {
      const prepared = await prepareImage(file);
      setPending({ ...prepared, url: URL.createObjectURL(prepared.blob), name: file.name });
      update({ imageMode: "upload" });
    } catch (err) {
      setPending(null);
      setImageError(err instanceof Error ? err.message : "This image cannot be used.");
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function validate(): string {
    const title = form.title.trim();
    if (!title) return "Add a title.";
    if (title.length > FLYER_TITLE_MAX) return `The title is at most ${FLYER_TITLE_MAX} characters.`;
    if (form.subtitle.trim().length > FLYER_SUBTITLE_MAX) return `The subtitle is at most ${FLYER_SUBTITLE_MAX} characters.`;
    if (form.showCta) {
      const label = form.ctaLabel.trim();
      if (!label) return "Add the button text, or switch the button off.";
      if (label.length > FLYER_CTA_MAX) return `The button text is at most ${FLYER_CTA_MAX} characters.`;
      if (!isSafeInternalHref(form.ctaHref)) return "The button link must be a page of the app, starting with / (for example /machines).";
    }
    const starts = fromLocalInput(form.startsAt);
    const ends = fromLocalInput(form.endsAt);
    if (form.startsAt && !starts) return "The start date is not valid.";
    if (form.endsAt && !ends) return "The end date is not valid.";
    const startMs = starts ? new Date(starts).getTime() : editing ? new Date(editing.starts_at).getTime() : Date.now();
    if (ends && new Date(ends).getTime() <= startMs) return "The end must be after the start.";
    if (form.imageMode === "site" && !SITE_PHOTOS.some((p: SitePhoto) => p.src === form.sitePhoto)) return "Pick a site photo.";
    if (form.imageMode === "upload" && !pending && !form.uploadPath) return "Choose an image to upload, or pick another image option.";
    return "";
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    const supabase = createClient();
    let uploadedPath: string | null = null;

    try {
      let imagePath: string | null = null;
      if (form.imageMode === "site") imagePath = sitePhotoPath(form.sitePhoto);
      if (form.imageMode === "upload") {
        if (pending) {
          uploadedPath = newObjectPath(pending.ext);
          const { error: upError } = await supabase.storage
            .from(FLYER_BUCKET)
            .upload(uploadedPath, pending.blob, { contentType: pending.type, cacheControl: "31536000", upsert: false });
          if (upError) {
            uploadedPath = null;
            setError(
              /bucket not found/i.test(upError.message)
                ? 'Upload failed: the "flyers" storage bucket does not exist yet (migration 0016).'
                : `Upload failed: ${upError.message}`
            );
            return;
          }
          imagePath = uploadedPath;
        } else {
          imagePath = form.uploadPath;
        }
      }

      const payload = {
        title: form.title.trim(),
        subtitle: form.subtitle.trim() || null,
        cta_label: form.showCta ? form.ctaLabel.trim() : null,
        cta_href: form.showCta ? form.ctaHref : null,
        design: form.design,
        accent: form.accent || null,
        image_path: imagePath,
        locale: form.locale || null,
        starts_at: fromLocalInput(form.startsAt) ?? (editing ? editing.starts_at : new Date().toISOString()),
        ends_at: fromLocalInput(form.endsAt),
        active: form.active,
      };

      const { error: saveError } = editing
        ? await supabase.from("flyers").update(payload).eq("id", editing.id)
        : await supabase
            .from("flyers")
            .insert({ ...payload, sort_order: flyers.reduce((m: number, f: Flyer) => Math.max(m, f.sort_order), -1) + 1 });

      if (saveError) {
        if (uploadedPath) await supabase.storage.from(FLYER_BUCKET).remove([uploadedPath]);
        setError(saveError.message);
        return;
      }

      // The old upload is no longer used by this flyer: remove it (best effort).
      const previous = editing ? resolveFlyerImage(editing.image_path) : null;
      if (previous?.kind === "upload" && previous.path !== imagePath) {
        await supabase.storage.from(FLYER_BUCKET).remove([previous.path]);
      }

      setNotice(editing ? "Flyer updated." : "Flyer created.");
      resetForm();
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(f: Flyer) {
    setBusyId(f.id);
    const supabase = createClient();
    const { error: dbError } = await supabase.from("flyers").update({ active: !f.active }).eq("id", f.id);
    setListError(dbError ? `Could not change “${f.title}”: ${dbError.message}` : "");
    await load();
    setBusyId(null);
  }

  /** Swap a flyer with its neighbour. Renumbers the whole list so equal sort_orders cannot stall. */
  async function move(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= flyers.length) return;
    const order = [...flyers];
    [order[index], order[target]] = [order[target], order[index]];
    setFlyers(order.map((f: Flyer, i: number) => ({ ...f, sort_order: i })));
    setBusyId(flyers[index].id);
    const supabase = createClient();
    const changes = order
      .map((f: Flyer, i: number) => ({ id: f.id, from: f.sort_order, to: i }))
      .filter((c: { from: number; to: number }) => c.from !== c.to);
    const results = await Promise.all(
      changes.map((c: { id: string; to: number }) => supabase.from("flyers").update({ sort_order: c.to }).eq("id", c.id))
    );
    const failed = results.find((r: { error: { message: string } | null }) => r.error);
    setListError(failed?.error ? `Could not reorder: ${failed.error.message}` : "");
    await load();
    setBusyId(null);
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    setDeleteError("");
    const supabase = createClient();
    const { error: dbError } = await supabase.from("flyers").delete().eq("id", pendingDelete.id);
    if (dbError) {
      setDeleteError(dbError.message);
      setDeleting(false);
      return;
    }
    const image = resolveFlyerImage(pendingDelete.image_path);
    if (image?.kind === "upload") await supabase.storage.from(FLYER_BUCKET).remove([image.path]);
    if (editing?.id === pendingDelete.id) resetForm();
    setNotice(`Deleted “${pendingDelete.title}”.`);
    setPendingDelete(null);
    setDeleting(false);
    await load();
  }

  const liveCount = flyers.filter((f: Flyer) => flyerStatus(f) === "live").length;
  const selectedPreset: FlyerPreset = presetOf(form.design);
  const linkSelectValue = form.ctaCustom ? "__custom" : form.ctaHref;

  return (
    <div>
      <div className="page-header">
        <h1>Flyers</h1>
        <p>
          Promotional banners at the top of every user&apos;s dashboard, in the sliding carousel. One message per flyer: a short title, an
          optional one-line subtitle and one button. Never promise or guarantee a return.
        </p>
      </div>

      {notice && (
        <div role="status" className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_25rem]">
        {/* ---------- Left: wide preview + list ---------- */}
        <div className="min-w-0 space-y-6">
          <section aria-labelledby="wide-preview-title" className="hidden lg:block">
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <SectionTitle className="mb-0">
                <span id="wide-preview-title">Wide screen preview</span>
              </SectionTitle>
              <span className="text-xs text-metal-500">{editing ? `Editing “${editing.title}”` : "New flyer"}</span>
            </div>
            <div className="overflow-hidden rounded-2xl shadow-[0_18px_40px_-22px_rgb(27_33_40/0.6)]">
              <FlyerSlide flyer={preview} imageUrl={previewImageUrl} interactive={false} eager />
            </div>
          </section>

          <section aria-labelledby="flyers-list-title">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <SectionTitle>
                <span id="flyers-list-title">All flyers</span>
              </SectionTitle>
              <span className="text-xs text-metal-500">
                {liveCount} live · carousel order, top first. New flyers go to the end.
              </span>
            </div>

            {listError && (
              <div role="alert" className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {listError}
              </div>
            )}
            {loading ? (
              <Spinner />
            ) : loadError ? (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {loadError}
              </div>
            ) : flyers.length === 0 ? (
              <EmptyState>No flyers yet. Create the first one with the form.</EmptyState>
            ) : (
              <ol className="space-y-3">
                {flyers.map((f: Flyer, i: number) => {
                  const status = flyerStatus(f);
                  const isEditing = editing?.id === f.id;
                  return (
                    <li
                      key={f.id}
                      className={`card flex flex-col gap-4 p-4! sm:flex-row sm:items-center ${isEditing ? "border-amber-200 ring-1 ring-amber-200" : ""}`}
                    >
                      <div aria-hidden="true" className="w-full shrink-0 sm:w-48">
                        <ScaledFrame baseWidth={PHONE_FRAME_WIDTH} height={PHONE_BANNER_HEIGHT} className="w-full">
                          <FlyerSlide flyer={f} active={false} interactive={false} size="phone" />
                        </ScaledFrame>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={STATUS_CLASS[status]}>{STATUS_LABEL[status]}</span>
                          <span className="badge-neutral">{f.locale ? LOCALE_NAMES[f.locale] : "All languages"}</span>
                        </div>
                        <h3 className="mt-2 truncate font-semibold text-metal-900">{f.title}</h3>
                        {f.subtitle && <p className="truncate text-sm text-metal-600">{f.subtitle}</p>}
                        <p className="mt-1 text-xs text-metal-500">
                          {windowText(f)} · {presetOf(f.design).name}
                          {f.cta_href ? ` · button → ${f.cta_href}` : ""}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
                        <div className="flex items-center gap-2">
                          <Switch checked={f.active} onToggle={() => toggleActive(f)} label={`${f.active ? "Switch off" : "Switch on"} “${f.title}”`} disabled={busyId === f.id} />
                          <button
                            type="button"
                            onClick={() => move(i, -1)}
                            disabled={i === 0 || busyId !== null}
                            className={`${rowBtn("neutral")} h-8 w-8 px-0!`}
                            aria-label={`Move “${f.title}” up`}
                          >
                            <ArrowIcon up />
                          </button>
                          <button
                            type="button"
                            onClick={() => move(i, 1)}
                            disabled={i === flyers.length - 1 || busyId !== null}
                            className={`${rowBtn("neutral")} h-8 w-8 px-0!`}
                            aria-label={`Move “${f.title}” down`}
                          >
                            <ArrowIcon up={false} />
                          </button>
                        </div>
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => startEdit(f)} className={rowBtn("neutral")}>
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError("");
                              setPendingDelete(f);
                            }}
                            className={rowBtn("danger")}
                            aria-label={`Delete “${f.title}”`}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>

        {/* ---------- Right: editor ---------- */}
        <div ref={editorRef} className="card scroll-mt-20 lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-metal-900">{editing ? "Edit Flyer" : "New Flyer"}</h2>
            {editing && <span className="badge-warning">Editing</span>}
          </div>

          <div className="mb-5">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-metal-500">Phone preview (390 px)</span>
              {metrics && <span className="text-xs tabular-nums text-metal-500">{PHONE_FRAME_WIDTH} × {metrics.height} px</span>}
            </div>
            <div ref={previewRef}>
              <ScaledFrame baseWidth={PHONE_FRAME_WIDTH} className="w-full">
                <FlyerSlide flyer={preview} imageUrl={previewImageUrl} interactive={false} size="phone" eager />
              </ScaledFrame>
            </div>
            {warnings.length > 0 && (
              <ul role="status" className="mt-3 space-y-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {warnings.map((w: string) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
          </div>

          {error && (
            <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={save} className="space-y-5" noValidate>
            {/* Text */}
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor="fl-title" className="label">Title</label>
                <Counter value={form.title} max={FLYER_TITLE_MAX} id="fl-title-count" />
              </div>
              <input
                id="fl-title"
                type="text"
                value={form.title}
                maxLength={FLYER_TITLE_MAX}
                onChange={(e) => update({ title: e.target.value })}
                className="input-field text-sm"
                placeholder="e.g. Happy New Year 2027"
                aria-describedby="fl-title-count fl-title-hint"
                required
              />
              <FieldHint id="fl-title-hint">One short message. Write it in the flyer&apos;s language.</FieldHint>
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor="fl-subtitle" className="label">Subtitle <span className="font-normal text-metal-500">(optional)</span></label>
                <Counter value={form.subtitle} max={FLYER_SUBTITLE_MAX} id="fl-subtitle-count" />
              </div>
              <input
                id="fl-subtitle"
                type="text"
                value={form.subtitle}
                maxLength={FLYER_SUBTITLE_MAX}
                onChange={(e) => update({ subtitle: e.target.value })}
                className="input-field text-sm"
                placeholder="One line of detail"
                aria-describedby="fl-subtitle-count"
              />
            </div>

            {/* Button */}
            <fieldset className="space-y-3 rounded-xl border border-metal-100 bg-metal-50 p-4">
              <div className="flex items-center justify-between gap-3">
                <legend className="text-sm font-medium text-metal-900">Button</legend>
                <Switch checked={form.showCta} onToggle={() => update({ showCta: !form.showCta })} label="Show a button" />
              </div>
              {form.showCta && (
                <>
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <label htmlFor="fl-cta-label" className="label">Button text</label>
                      <Counter value={form.ctaLabel} max={FLYER_CTA_MAX} id="fl-cta-count" />
                    </div>
                    <input
                      id="fl-cta-label"
                      type="text"
                      value={form.ctaLabel}
                      maxLength={FLYER_CTA_MAX}
                      onChange={(e) => update({ ctaLabel: e.target.value })}
                      className="input-field text-sm"
                      placeholder="e.g. See the machines"
                      aria-describedby="fl-cta-count"
                    />
                  </div>
                  <div>
                    <label htmlFor="fl-cta-link" className="label">Opens</label>
                    <select
                      id="fl-cta-link"
                      value={linkSelectValue}
                      onChange={(e) =>
                        e.target.value === "__custom"
                          ? update({ ctaCustom: true, ctaHref: form.ctaCustom ? form.ctaHref : "/" })
                          : update({ ctaCustom: false, ctaHref: e.target.value })
                      }
                      className="input-field text-sm"
                    >
                      {FLYER_LINK_SUGGESTIONS.map((l: { href: string; label: string }) => (
                        <option key={l.href} value={l.href}>
                          {l.label} ({l.href})
                        </option>
                      ))}
                      <option value="__custom">Other page of the app…</option>
                    </select>
                    {form.ctaCustom && (
                      <>
                        <input
                          id="fl-cta-href"
                          type="text"
                          inputMode="url"
                          autoCapitalize="none"
                          spellCheck={false}
                          value={form.ctaHref}
                          onChange={(e) => update({ ctaHref: e.target.value.trim() })}
                          className="input-field mt-2 font-mono text-sm"
                          placeholder="/machines?category=solar"
                          aria-label="Page path"
                          aria-invalid={!isSafeInternalHref(form.ctaHref)}
                          aria-describedby="fl-cta-href-hint"
                        />
                        <FieldHint id="fl-cta-href-hint">
                          {isSafeInternalHref(form.ctaHref) ? (
                            "A page inside the app, starting with /."
                          ) : (
                            <span className="font-medium text-red-700">Must start with a single / (no other websites).</span>
                          )}
                        </FieldHint>
                      </>
                    )}
                  </div>
                </>
              )}
            </fieldset>

            {/* Design */}
            <fieldset>
              <legend className="label">Design</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {FLYER_PRESETS.map((p: FlyerPreset) => {
                  const checked = form.design === p.key;
                  return (
                    <label
                      key={p.key}
                      className={`relative cursor-pointer rounded-xl border p-1.5 transition-colors focus-within:ring-2 focus-within:ring-amber-500/50 ${
                        checked ? "border-amber-400 bg-amber-50 ring-1 ring-amber-300" : "border-metal-200 bg-white hover:border-metal-300"
                      }`}
                    >
                      <input
                        type="radio"
                        name="fl-design"
                        value={p.key}
                        checked={checked}
                        onChange={() => update({ design: p.key })}
                        className="sr-only"
                      />
                      <span className="block overflow-hidden rounded-lg" aria-hidden="true">
                        <ScaledFrame baseWidth={PHONE_FRAME_WIDTH} height={PHONE_BANNER_HEIGHT} className="w-full">
                          <FlyerSlide flyer={{ title: "", subtitle: null, cta_label: null, cta_href: null, design: p.key, accent: null, image_path: null }} active={false} interactive={false} size="phone" />
                        </ScaledFrame>
                      </span>
                      <span className="mt-1.5 flex items-center gap-1.5 px-0.5 text-xs font-medium text-metal-800">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: p.accent }} aria-hidden="true" />
                        {p.name}
                      </span>
                    </label>
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <label htmlFor="fl-accent" className="text-sm font-medium text-metal-700">Accent colour</label>
                <input
                  id="fl-accent"
                  type="color"
                  value={form.accent || selectedPreset.accent}
                  onChange={(e) => update({ accent: e.target.value.toUpperCase() })}
                  className="h-9 w-12 cursor-pointer rounded-md border border-metal-200 bg-white p-0.5"
                  aria-describedby="fl-accent-hint"
                />
                {form.accent ? (
                  <button type="button" onClick={() => update({ accent: "" })} className={rowBtn("neutral")}>
                    Use the preset colour
                  </button>
                ) : (
                  <span id="fl-accent-hint" className="text-xs text-metal-500">The preset&apos;s own colour.</span>
                )}
              </div>
            </fieldset>

            {/* Image */}
            <fieldset>
              <legend className="label">Image</legend>
              <div className="inline-flex max-w-full overflow-x-auto rounded-xl bg-metal-100 p-1" role="radiogroup" aria-label="Image source">
                {(
                  [
                    ["none", "No image"],
                    ["site", "Site photo"],
                    ["upload", "Upload"],
                  ] as const
                ).map(([mode, label]: readonly [ImageMode, string]) => {
                  const active = form.imageMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => update({ imageMode: mode })}
                      className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                        active ? "bg-white text-metal-900 shadow-sm ring-1 ring-metal-200" : "text-metal-600 hover:text-metal-900"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {form.imageMode === "none" && <FieldHint>The preset&apos;s artwork only (lightest for users&apos; phones).</FieldHint>}

              {form.imageMode === "site" && (
                <div className="mt-3">
                  <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Site photos">
                    {SITE_PHOTOS.map((p: SitePhoto) => {
                      const checked = form.sitePhoto === p.src;
                      return (
                        <button
                          key={p.src}
                          type="button"
                          role="radio"
                          aria-checked={checked}
                          aria-label={p.title}
                          title={p.title}
                          onClick={() => update({ sitePhoto: p.src })}
                          className={`relative aspect-[4/3] overflow-hidden rounded-lg ring-offset-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                            checked ? "ring-2 ring-amber-500" : "opacity-85 hover:opacity-100"
                          }`}
                        >
                          <Image src={p.src} alt="" fill sizes="7rem" className="object-cover" />
                          {checked && (
                            <span className="absolute right-1 top-1 rounded-full bg-amber-500 p-0.5 text-white" aria-hidden="true">
                              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                              </svg>
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <FieldHint>Free-licence photos already on the site, credited in the footer.</FieldHint>
                </div>
              )}

              {form.imageMode === "upload" && (
                <div className="mt-3 space-y-2">
                  <input
                    ref={fileRef}
                    id="fl-file"
                    type="file"
                    accept={FLYER_IMAGE_TYPES.join(",")}
                    onChange={onPickFile}
                    className="block w-full text-sm text-metal-700 file:mr-3 file:rounded-lg file:border-0 file:bg-metal-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-metal-800 hover:file:bg-metal-200"
                    aria-describedby="fl-file-hint"
                  />
                  {pending ? (
                    <p className="text-xs text-metal-600">
                      Ready to upload: <span className="font-medium">{pending.name}</span> ({formatBytes(pending.blob.size)}).{" "}
                      <button type="button" onClick={clearPending} className="font-medium text-metal-900 underline underline-offset-2">
                        Remove
                      </button>
                    </p>
                  ) : form.uploadPath ? (
                    <p className="text-xs text-metal-600">Current image kept. Choose a file to replace it.</p>
                  ) : null}
                  {imageError && (
                    <p role="alert" className="text-xs font-medium text-red-700">
                      {imageError}
                    </p>
                  )}
                  <FieldHint id="fl-file-hint">
                    JPEG, PNG or WebP, up to 1.5 MB. Large photos are shrunk before upload. Uploaded when you save.
                  </FieldHint>
                </div>
              )}
            </fieldset>

            {/* Audience and schedule */}
            <div>
              <label htmlFor="fl-locale" className="label">Language</label>
              <select
                id="fl-locale"
                value={form.locale}
                onChange={(e) => update({ locale: e.target.value as "" | Locale })}
                className="input-field text-sm"
                aria-describedby="fl-locale-hint"
              >
                <option value="">All languages</option>
                {LOCALES.map((l: Locale) => (
                  <option key={l} value={l}>
                    {LOCALE_NAMES[l]} only
                  </option>
                ))}
              </select>
              <FieldHint id="fl-locale-hint">Shown only to users reading the app in that language. The text is shown as you type it.</FieldHint>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="fl-starts" className="label">Starts</label>
                <input
                  id="fl-starts"
                  type="datetime-local"
                  value={form.startsAt}
                  onChange={(e) => update({ startsAt: e.target.value })}
                  className="input-field text-sm"
                  aria-describedby="fl-schedule-hint"
                />
              </div>
              <div>
                <label htmlFor="fl-ends" className="label">Ends <span className="font-normal text-metal-500">(optional)</span></label>
                <input
                  id="fl-ends"
                  type="datetime-local"
                  value={form.endsAt}
                  onChange={(e) => update({ endsAt: e.target.value })}
                  className="input-field text-sm"
                  aria-describedby="fl-schedule-hint"
                />
              </div>
            </div>
            <FieldHint id="fl-schedule-hint">Your local time. A blank start means now; a blank end keeps it running.</FieldHint>

            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-metal-100 bg-metal-50 px-4 py-3">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => update({ active: e.target.checked })}
                className="h-4 w-4 rounded accent-emerald-600"
              />
              <span className="text-sm font-medium text-metal-900">Active</span>
              <span className="text-xs text-metal-500">Off hides it whatever the dates</span>
            </label>

            <div className="flex gap-2 pt-1">
              <button type="submit" disabled={saving} className="btn-primary flex-1 text-sm py-2.5!">
                {saving ? "Saving..." : editing ? "Update" : "Create"}
              </button>
              {(editing || form !== EMPTY_FORM) && (
                <button type="button" onClick={resetForm} disabled={saving} className="btn-secondary flex-1 text-sm py-2.5!">
                  {editing ? "Cancel" : "Clear"}
                </button>
              )}
            </div>
          </form>
        </div>
      </div>

      {pendingDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-metal-900/40 p-4">
          <div role="alertdialog" aria-modal="true" aria-labelledby="delete-flyer-title" aria-describedby="delete-flyer-body" className="card w-full max-w-md shadow-xl">
            <h2 id="delete-flyer-title" className="text-base font-semibold text-metal-900">
              Delete “{pendingDelete.title}”?
            </h2>
            <p id="delete-flyer-body" className="mt-2 text-sm text-metal-600">
              It leaves every user&apos;s dashboard at once and cannot be undone
              {resolveFlyerImage(pendingDelete.image_path)?.kind === "upload" ? "; its uploaded image is deleted too" : ""}. To pause it
              instead, switch it off.
            </p>
            {deleteError && (
              <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {deleteError}
              </div>
            )}
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={confirmDelete} disabled={deleting} className="btn-danger flex-1 text-sm py-2.5!">
                {deleting ? "Deleting..." : "Delete flyer"}
              </button>
              <button type="button" onClick={() => setPendingDelete(null)} disabled={deleting} autoFocus className="btn-secondary flex-1 text-sm py-2.5!">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
