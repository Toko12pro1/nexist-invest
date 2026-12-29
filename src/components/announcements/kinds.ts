/**
 * Announcement kinds (migration 0015, announcements.kind). Each kind sets the
 * ticker's colour and label: info emerald, update sky, maintenance amber,
 * festive gold (with a sparkle), promo violet. Keep in sync with the
 * announcements_kind_check constraint.
 */
export const ANNOUNCEMENT_KINDS = ["info", "update", "maintenance", "festive", "promo"] as const;

export type AnnouncementKind = (typeof ANNOUNCEMENT_KINDS)[number];

export function asAnnouncementKind(value: unknown): AnnouncementKind {
  return (ANNOUNCEMENT_KINDS as readonly string[]).includes(String(value)) ? (value as AnnouncementKind) : "info";
}

/** English labels for the admin panel (the user app reads app.ticker.kind.* instead). */
export const ANNOUNCEMENT_KIND_ADMIN_LABELS: Record<AnnouncementKind, string> = {
  info: "Info",
  update: "Update",
  maintenance: "Maintenance",
  festive: "Festive",
  promo: "Promo",
};

/** Longest title that reads well in the ticker strip; the admin form counts against it. */
export const TICKER_TITLE_MAX = 90;
