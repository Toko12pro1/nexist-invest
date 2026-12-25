/**
 * Number display for the casino screens, in the reader's language:
 * "1,96×" and "49 %" in French, "1.96×" and "49%" in English.
 */

export function formatMultiplier(locale: string, value: number, maxDigits = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  const text = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: maxDigits }).format(safe);
  return `${text}×`;
}

export function formatPercent(locale: string, value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(safe / 100);
}
