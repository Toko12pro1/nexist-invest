import type { CSSProperties } from "react";

/**
 * Visual identity of the machine sectors, in one place: each category's palette and
 * translation keys. The artwork itself lives in src/components/machines/MachineArt.tsx
 * and the classes that read these colours in src/components/machines/visuals.module.css.
 *
 * Colours are handed to the page as CSS custom properties (see `categoryVars`), so one
 * set of classes paints every sector. Text and tint colours are mixed in CSS with the
 * theme's own --color-white / --color-metal-900, so they follow light and dark mode.
 */

/** Must match the machines_category_check constraint (migration 0007). */
export type MachineCategory = "solar" | "wind" | "hydro" | "biogas" | "mining" | "agriculture" | "real_estate";

export const MACHINE_CATEGORIES: readonly MachineCategory[] = [
  "solar",
  "wind",
  "hydro",
  "biogas",
  "mining",
  "agriculture",
  "real_estate",
];

/** A known category, or null for a value this build does not know yet (shown neutral). */
export function categoryOf(value: string | null | undefined): MachineCategory | null {
  return MACHINE_CATEGORIES.find((c: MachineCategory) => c === value) ?? null;
}

export type Palette = {
  /** Art gradient, light → deep (top-left to bottom-right). */
  a: string;
  b: string;
  c: string;
  /** Mid-tone accent: progress fills, dots, tints (text is mixed from it in CSS). */
  accent: string;
  /** Deep shade for solid fills under white text (at least 4.5:1 with white). */
  deep: string;
};

export type CategoryVisual = Palette & {
  labelKey: string;
  /** What the sector funds and its main risk, shown on the card (newer sectors only). */
  noteKey?: string;
};

export const CATEGORY_VISUALS: Record<MachineCategory, CategoryVisual> = {
  // Warm sunlight: amber to orange.
  solar: {
    labelKey: "app.machines.category.solar",
    a: "#FCD34D",
    b: "#F59E0B",
    c: "#D9480F",
    accent: "#F59E0B",
    deep: "#B45309",
  },
  // Open sky blue.
  wind: {
    labelKey: "app.machines.category.wind",
    a: "#7DD3FC",
    b: "#0EA5E9",
    c: "#075985",
    accent: "#0EA5E9",
    deep: "#0369A1",
  },
  // Cyan water into deep blue.
  hydro: {
    labelKey: "app.machines.category.hydro",
    a: "#22D3EE",
    b: "#2563EB",
    c: "#1E3A8A",
    accent: "#2563EB",
    deep: "#1D4ED8",
  },
  // Living green.
  biogas: {
    labelKey: "app.machines.category.biogas",
    a: "#6EE7B7",
    b: "#10B981",
    c: "#065F46",
    accent: "#10B981",
    deep: "#047857",
  },
  // Bitcoin orange-gold glowing on graphite.
  mining: {
    labelKey: "app.machines.category.mining",
    noteKey: "app.machines.categoryNote.mining",
    a: "#FB923C",
    b: "#9A3412",
    c: "#1C1917",
    accent: "#F7931A",
    deep: "#C2410C",
  },
  // Fresh crops: lime to deep field green.
  agriculture: {
    labelKey: "app.machines.category.agriculture",
    noteKey: "app.machines.categoryNote.agriculture",
    a: "#D9F99D",
    b: "#65A30D",
    c: "#365314",
    accent: "#65A30D",
    deep: "#4D7C0F",
  },
  // City dusk: indigo to violet.
  real_estate: {
    labelKey: "app.machines.category.real_estate",
    noteKey: "app.machines.categoryNote.real_estate",
    a: "#A5B4FC",
    b: "#6366F1",
    c: "#4C1D95",
    accent: "#6366F1",
    deep: "#4F46E5",
  },
};

/** Brand metal, for a category this build does not know yet. */
export const NEUTRAL_PALETTE: Palette = {
  a: "#CDD3DA",
  b: "#84909C",
  c: "#3A4450",
  accent: "#5F6B78",
  deep: "#3A4450",
};

/**
 * Accent palettes for the rest of the app (stat tiles, quick actions, rewards), so the
 * dashboard, videos and tasks share the machines' colour language.
 */
export type Tone = "emerald" | "sky" | "blue" | "indigo" | "violet" | "rose" | "amber" | "teal" | "orange" | "slate";

export const TONES: Record<Tone, Palette> = {
  emerald: { a: "#6EE7B7", b: "#10B981", c: "#047857", accent: "#10B981", deep: "#047857" },
  sky: { a: "#7DD3FC", b: "#0EA5E9", c: "#0369A1", accent: "#0EA5E9", deep: "#0369A1" },
  blue: { a: "#93C5FD", b: "#3B82F6", c: "#1D4ED8", accent: "#3B82F6", deep: "#1D4ED8" },
  indigo: { a: "#A5B4FC", b: "#6366F1", c: "#4338CA", accent: "#6366F1", deep: "#4F46E5" },
  violet: { a: "#C4B5FD", b: "#8B5CF6", c: "#6D28D9", accent: "#8B5CF6", deep: "#6D28D9" },
  rose: { a: "#FDA4AF", b: "#F43F5E", c: "#BE123C", accent: "#F43F5E", deep: "#BE123C" },
  amber: { a: "#FDE68A", b: "#F59E0B", c: "#B45309", accent: "#F59E0B", deep: "#B45309" },
  teal: { a: "#5EEAD4", b: "#14B8A6", c: "#0F766E", accent: "#14B8A6", deep: "#0F766E" },
  orange: { a: "#FDBA74", b: "#F97316", c: "#C2410C", accent: "#F97316", deep: "#C2410C" },
  slate: NEUTRAL_PALETTE,
};

export function paletteFor(category: MachineCategory | null): Palette {
  return category ? CATEGORY_VISUALS[category] : NEUTRAL_PALETTE;
}

/** The palette as CSS custom properties, for a `style` prop. */
export function paletteVars(p: Palette): CSSProperties {
  return {
    "--cat-a": p.a,
    "--cat-b": p.b,
    "--cat-c": p.c,
    "--cat-accent": p.accent,
    "--cat-deep": p.deep,
  } as CSSProperties;
}

export function categoryVars(category: MachineCategory | null): CSSProperties {
  return paletteVars(paletteFor(category));
}

export function toneVars(tone: Tone): CSSProperties {
  return paletteVars(TONES[tone]);
}
