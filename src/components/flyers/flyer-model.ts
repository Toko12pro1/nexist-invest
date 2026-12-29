import { PHOTO_CREDITS } from "@/lib/photo-credits";
import type { Locale } from "@/i18n/config";

/*
 * Dashboard flyers (migration 0016): the data shape, the design presets, the length
 * limits and the validators shared by the dashboard renderer and Admin -> Flyers.
 * Every limit and pattern here mirrors a check constraint on public.flyers.
 */

/** Must match flyers.design's check constraint. */
export type FlyerDesign = "emerald" | "gold" | "sapphire" | "crimson" | "violet" | "solar";

export type FlyerPreset = {
  key: FlyerDesign;
  /** Admin-facing name (the admin panel is English only). */
  name: string;
  /** The preset's one accent colour (glow, motif, button). */
  accent: string;
  /** Title in the display serif (Cinzel) instead of IBM Plex Sans. */
  display: boolean;
};

/** Graphite base with one accent each: calm, never rainbow. Order = picker order. */
export const FLYER_PRESETS: readonly FlyerPreset[] = [
  { key: "emerald", name: "Emerald aurora", accent: "#34D399", display: false },
  { key: "gold", name: "Gold festive", accent: "#F5C55A", display: true },
  { key: "sapphire", name: "Sapphire night", accent: "#7DB4FF", display: false },
  { key: "crimson", name: "Crimson energy", accent: "#FB7185", display: false },
  { key: "violet", name: "Violet neon", accent: "#B79CFF", display: false },
  { key: "solar", name: "Solar sunrise", accent: "#FBBF24", display: false },
];

export function presetOf(design: string | null | undefined): FlyerPreset {
  return FLYER_PRESETS.find((p: FlyerPreset) => p.key === design) ?? FLYER_PRESETS[0];
}

export function isFlyerDesign(value: string | null | undefined): value is FlyerDesign {
  return FLYER_PRESETS.some((p: FlyerPreset) => p.key === value);
}

/** A public.flyers row as the app reads it. */
export type Flyer = {
  id: string;
  title: string;
  subtitle: string | null;
  cta_label: string | null;
  cta_href: string | null;
  design: FlyerDesign;
  accent: string | null;
  image_path: string | null;
  locale: Locale | null;
  starts_at: string;
  ends_at: string | null;
  sort_order: number;
  active: boolean;
  created_at?: string;
  updated_at?: string;
};

/** What the renderer needs. */
export type FlyerContent = Pick<Flyer, "title" | "subtitle" | "cta_label" | "cta_href" | "design" | "accent" | "image_path">;

export const FLYER_COLUMNS =
  "id, title, subtitle, cta_label, cta_href, design, accent, image_path, locale, starts_at, ends_at, sort_order, active, created_at, updated_at";

/* ---------- Limits (same numbers as the check constraints) ---------- */

export const FLYER_TITLE_MAX = 40;
export const FLYER_SUBTITLE_MAX = 80;
export const FLYER_CTA_MAX = 24;

/* ---------- Links: internal paths only ---------- */

/**
 * "/" or "/x…": no "//" (protocol-relative), no backslash (browsers read "/\host" as
 * "//host"), no spaces or control characters. Same rule as flyers.cta_href's check.
 */
export function isSafeInternalHref(href: string | null | undefined): href is string {
  return typeof href === "string" && /^\/([^/\\\s\u0000-\u001f\u007f][^\\\s\u0000-\u001f\u007f]*)?$/.test(href);
}

/** App pages the admin can pick as the button's destination. */
export const FLYER_LINK_SUGGESTIONS: readonly { href: string; label: string }[] = [
  { href: "/machines", label: "Machines" },
  { href: "/deposit", label: "Deposit" },
  { href: "/withdraw", label: "Withdraw" },
  { href: "/wallet", label: "Wallet" },
  { href: "/videos", label: "Videos" },
  { href: "/tasks", label: "Tasks" },
  { href: "/profile", label: "Profile" },
  { href: "/dashboard", label: "Dashboard" },
];

/* ---------- Images: a site photo or an uploaded object ---------- */

export const FLYER_BUCKET = "flyers";
export const SITE_PHOTO_PREFIX = "site:";
export const FLYER_IMAGE_MAX_BYTES = 1.5 * 1024 * 1024;
export const FLYER_IMAGE_TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp"];

export type SitePhoto = { src: string; title: string };

/** The credited photos shipped in public/images (see src/lib/photo-credits.ts). */
export const SITE_PHOTOS: readonly SitePhoto[] = PHOTO_CREDITS.map((c: { file: string; title: string }) => ({
  src: c.file,
  title: c.title,
}));

const SITE_PATH = /^site:(\/images\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp))$/;
const BUCKET_PATH = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.(?:jpg|jpeg|png|webp)$/;

export type FlyerImage =
  | { kind: "site"; src: string }
  | { kind: "upload"; src: string; path: string };

/** Public URL of an object in the flyers bucket. */
export function flyerObjectUrl(path: string): string {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  return `${base}/storage/v1/object/public/${FLYER_BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** Resolve flyers.image_path; null for no image or a value this build does not accept. */
export function resolveFlyerImage(imagePath: string | null | undefined): FlyerImage | null {
  if (!imagePath) return null;
  const site = SITE_PATH.exec(imagePath);
  if (site) {
    const src = site[1];
    return SITE_PHOTOS.some((p: SitePhoto) => p.src === src) ? { kind: "site", src } : null;
  }
  if (BUCKET_PATH.test(imagePath)) return { kind: "upload", src: flyerObjectUrl(imagePath), path: imagePath };
  return null;
}

/** "site:/images/x.jpg" for a library photo. */
export function sitePhotoPath(src: string): string {
  return `${SITE_PHOTO_PREFIX}${src}`;
}

/* ---------- Colour ---------- */

export function isHexColor(value: string | null | undefined): value is string {
  return typeof value === "string" && /^#[0-9A-Fa-f]{6}$/.test(value);
}

/** Dark or white ink for text on a filled button of this colour (WCAG relative luminance). */
export function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
  // Contrast with #0E1114 (lum ≈ 0.0055) vs white: pick the larger.
  return (lum + 0.05) / (0.0055 + 0.05) >= 1.05 / (lum + 0.05) ? "#0E1114" : "#FFFFFF";
}

/* ---------- Status (admin list) ---------- */

export type FlyerStatus = "live" | "scheduled" | "ended" | "inactive";

export function flyerStatus(f: Pick<Flyer, "active" | "starts_at" | "ends_at">, now: number = Date.now()): FlyerStatus {
  if (!f.active) return "inactive";
  if (new Date(f.starts_at).getTime() > now) return "scheduled";
  if (f.ends_at && new Date(f.ends_at).getTime() <= now) return "ended";
  return "live";
}

/** Live right now (the client-side mirror of the RLS read policy). */
export function isFlyerLive(f: Pick<Flyer, "active" | "starts_at" | "ends_at">, now: number = Date.now()): boolean {
  return flyerStatus(f, now) === "live";
}
