"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { FieldHint, Switch } from "./ui";

/* Admin dialogs shared by Users and Ambassadors (English only, light theme). */

/** True when the error means a function or table isn't on the database yet. */
export function isMissingRpc(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST202" ||
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    error.code === "42883" ||
    /could not find the (function|table)|does not exist|schema cache/i.test(error.message || "")
  );
}

/** Whole francs typed in a field: null when blank, NaN when not a whole number ≥ min. */
export function francsOrBlank(value: string, min: number): number | null {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (!/^\d+$/.test(trimmed)) return NaN;
  const x = Number(trimmed);
  return Number.isSafeInteger(x) && x >= min ? x : NaN;
}

const num = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const x = typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN;
  return Number.isFinite(x) ? x : null;
};

/**
 * Modal frame: dimmed backdrop, Escape and the backdrop close it (unless busy),
 * focus moves into the dialog on open and back to the opener on close.
 */
export function AdminDialog({
  title,
  description,
  onClose,
  busy = false,
  children,
}: {
  title: string;
  description?: ReactNode;
  onClose: () => void;
  busy?: boolean;
  children: ReactNode;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const first = boxRef.current?.querySelector<HTMLElement>("input, select, textarea, button");
    first?.focus();
    return () => opener?.focus?.();
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-metal-900/40 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div ref={boxRef} role="dialog" aria-modal="true" aria-labelledby={titleId} className="card max-h-[90vh] w-full max-w-lg overflow-y-auto shadow-xl">
        <h2 id={titleId} className="text-base font-semibold text-metal-900">{title}</h2>
        {description && <div className="mt-1 text-sm text-metal-600">{description}</div>}
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

export interface UserLimits {
  withdrawals_blocked: boolean;
  withdrawal_block_reason: string | null;
  withdrawal_max_cents: number | null;
  withdrawal_daily_max_cents: number | null;
  role: string | null;
}

/** "Blocked" / "Limited" / null, for a badge in a list (profile columns, when the list has them). */
export function limitsBadge(row: { withdrawals_blocked?: unknown; withdrawal_max_cents?: unknown; withdrawal_daily_max_cents?: unknown }): "blocked" | "limited" | null {
  if (row.withdrawals_blocked === true) return "blocked";
  if (num(row.withdrawal_max_cents) !== null || num(row.withdrawal_daily_max_cents) !== null) return "limited";
  return null;
}

export function LimitsBadge({ kind }: { kind: "blocked" | "limited" | null }) {
  if (kind === "blocked") return <span className="badge-danger whitespace-nowrap">Withdrawals blocked</span>;
  if (kind === "limited") return <span className="badge-warning whitespace-nowrap">Limited</span>;
  return null;
}

/**
 * Per-account withdrawal limits (any account): block with an internal reason the
 * user never sees, a maximum per withdrawal and a maximum per day. Reads with
 * admin_get_user_limits, saves with admin_set_withdrawal_limits.
 */
export function WithdrawalLimitsDialog({
  userId,
  name,
  onClose,
  onSaved,
}: {
  userId: string;
  name: string;
  onClose: () => void;
  onSaved?: (limits: UserLimits) => void;
}) {
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [reason, setReason] = useState("");
  const [maxOne, setMaxOne] = useState("");
  const [maxDay, setMaxDay] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const { data, error: err } = await supabase.rpc("admin_get_user_limits", { p_user_id: userId });
      if (cancelled) return;
      if (err) {
        setState(isMissingRpc(err) ? "missing" : "error");
        setLoadError(err.message);
        return;
      }
      const r = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
      setBlocked(r.withdrawals_blocked === true);
      setReason(typeof r.withdrawal_block_reason === "string" ? r.withdrawal_block_reason : "");
      const one = num(r.withdrawal_max_cents);
      const day = num(r.withdrawal_daily_max_cents);
      setMaxOne(one === null ? "" : String(Math.round(one / 100)));
      setMaxDay(day === null ? "" : String(Math.round(day / 100)));
      setState("ready");
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const one = francsOrBlank(maxOne, 1);
    const day = francsOrBlank(maxDay, 1);
    if (Number.isNaN(one) || Number.isNaN(day)) {
      setError("Limits are whole francs of at least 1, or blank. To stop withdrawals completely, use Block withdrawals.");
      return;
    }
    if (blocked && reason.trim().length < 3) {
      setError("Add a short internal reason for the block (only admins see it).");
      return;
    }
    setBusy(true);
    setError("");
    const supabase = createClient();
    const payload = {
      p_user_id: userId,
      p_blocked: blocked,
      p_reason: blocked ? reason.trim() : reason.trim() || null,
      p_max_cents: one === null ? null : one * 100,
      p_daily_max_cents: day === null ? null : day * 100,
    };
    const { error: err } = await supabase.rpc("admin_set_withdrawal_limits", payload);
    setBusy(false);
    if (err) {
      setError(isMissingRpc(err) ? "This needs the database update (migration 0019) first. Nothing was saved." : `Limits NOT saved: ${err.message}`);
      return;
    }
    onSaved?.({
      withdrawals_blocked: blocked,
      withdrawal_block_reason: payload.p_reason,
      withdrawal_max_cents: payload.p_max_cents,
      withdrawal_daily_max_cents: payload.p_daily_max_cents,
      role: null,
    });
    onClose();
  }

  return (
    <AdminDialog title={`Withdrawal limits: ${name}`} description="Applies to this account only, on top of the global withdrawal rules." onClose={onClose} busy={busy}>
      {state === "loading" && <p className="py-6 text-center text-sm text-metal-500">Loading…</p>}
      {state === "missing" && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-600/20">
          Per-account limits need the database update (migration 0019). This works once it has been applied.
        </p>
      )}
      {state === "error" && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-600/15">Could not load the limits: {loadError}</p>}
      {state === "ready" && (
        <form onSubmit={save} className="space-y-4" noValidate>
          <div className="rounded-xl bg-metal-50 p-3.5 ring-1 ring-metal-100">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-metal-900">Block withdrawals</p>
                <p className="text-xs text-metal-500">The user sees only &quot;Withdrawals are paused on your account. Please contact support.&quot;</p>
              </div>
              <Switch checked={blocked} onToggle={() => setBlocked((b: boolean) => !b)} label="Block withdrawals" disabled={busy} />
            </div>
            {blocked && (
              <div className="mt-3">
                <label htmlFor="wl-reason" className="label">Internal reason</label>
                <textarea id="wl-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} className="input-field resize-y text-sm" aria-describedby="wl-reason-hint" disabled={busy} />
                <FieldHint id="wl-reason-hint">Admins only. Never shown to the user.</FieldHint>
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="wl-one" className="label">Max per withdrawal (FCFA)</label>
              <input id="wl-one" type="number" inputMode="numeric" min="1" step="1" value={maxOne} onChange={(e) => setMaxOne(e.target.value)} className="input-field tabular-nums" placeholder="Global rule" aria-describedby="wl-one-hint" disabled={busy} />
              <FieldHint id="wl-one-hint">{maxOne.trim() && Number.isFinite(Number(maxOne)) ? `= ${formatMoney(Number(maxOne) * 100)}. ` : ""}Blank = the global rule.</FieldHint>
            </div>
            <div>
              <label htmlFor="wl-day" className="label">Max per day (FCFA)</label>
              <input id="wl-day" type="number" inputMode="numeric" min="1" step="1" value={maxDay} onChange={(e) => setMaxDay(e.target.value)} className="input-field tabular-nums" placeholder="No daily limit" aria-describedby="wl-day-hint" disabled={busy} />
              <FieldHint id="wl-day-hint">{maxDay.trim() && Number.isFinite(Number(maxDay)) ? `= ${formatMoney(Number(maxDay) * 100)}. ` : ""}Blank = no daily limit.</FieldHint>
            </div>
          </div>
          {error && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700 ring-1 ring-red-600/15">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2 border-t border-metal-100 pt-4">
            <button type="button" onClick={onClose} disabled={busy} className="btn-secondary text-sm py-2!">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="btn-gold text-sm py-2!">
              {busy ? "Saving…" : "Save limits"}
            </button>
          </div>
        </form>
      )}
      {state !== "ready" && (
        <div className="mt-4 flex justify-end border-t border-metal-100 pt-4">
          <button type="button" onClick={onClose} className="btn-secondary text-sm py-2!">
            Close
          </button>
        </div>
      )}
    </AdminDialog>
  );
}
