export function formatMoney(cents: number): string {
  const abs = Math.abs(cents);
  const sign = cents < 0 ? "-" : "";
  const dollars = Math.floor(abs / 100);
  const remaining = abs % 100;
  return `${sign}$${dollars.toLocaleString()}.${String(remaining).padStart(2, "0")}`;
}

export function formatDate(date: string | Date): string {
  return new Date(date).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatDateTime(date: string | Date): string {
  return new Date(date).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function bpsToPercent(bps: number): string {
  return `${(bps / 100).toFixed(2)}%`;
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
