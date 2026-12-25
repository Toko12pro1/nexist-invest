// Amounts are stored as 1/100 of a franc for internal precision; FCFA is
// displayed as whole francs with space-grouped thousands (francophone format).
export function formatMoney(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const francs = Math.round(Math.abs(cents) / 100);
  // No-break spaces, so "3 750 FCFA" never wraps across two lines.
  const grouped = francs.toLocaleString("en-US").replace(/,/g, " ");
  return `${sign}${grouped} FCFA`;
}

// Dates follow the language the user picked. LanguageProvider keeps this in sync;
// it stays at the default until then, so server and first client render agree.
let dateLocale = "fr";

export function setDateLocale(locale: string) {
  dateLocale = locale;
}

export function formatDate(date: string | Date): string {
  return new Date(date).toLocaleDateString(dateLocale, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatDateTime(date: string | Date): string {
  return new Date(date).toLocaleDateString(dateLocale, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function bpsToPercent(bps: number): string {
  return new Intl.NumberFormat(dateLocale, {
    style: "percent",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(bps / 10000);
}

export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

export function statusColor(status: string): string {
  switch (status) {
    case "approved":
    case "paid":
    case "active":
    case "verified":
    case "confirmed":
      return "badge-success";
    case "pending":
    case "requested":
    case "draft":
    case "none":
      return "badge-warning";
    case "rejected":
    case "cancelled":
    case "frozen":
      return "badge-danger";
    default:
      return "badge-neutral";
  }
}
