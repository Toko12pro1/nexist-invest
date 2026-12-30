"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDateTime } from "@/lib/utils";
import { friendlyError } from "@/lib/friendly-error";
import { useT } from "@/i18n/LanguageProvider";

/** Shape returned by the get_casino_limits / set_casino_limits RPCs (migration 0005). */
interface CasinoLimits {
  daily_loss_limit_cents: number | null;
  /** With pending_effective_at set, null here means "limit removal pending". */
  pending_limit_cents: number | null;
  pending_effective_at: string | null;
  self_excluded_until: string | null;
  net_loss_24h_cents: number;
}

// Mirrors the range enforced by set_casino_limits (whole francs).
const MIN_LIMIT_FRANCS = 1000;
const MAX_LIMIT_FRANCS = 10_000_000;
const EXCLUSION_DAYS = [7, 30, 90];

export default function LimitsPage() {
  const t = useT();
  const [limits, setLimits] = useState<CasinoLimits | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [limitInput, setLimitInput] = useState("");
  const [limitSaving, setLimitSaving] = useState(false);
  const [limitError, setLimitError] = useState("");
  const [limitSaved, setLimitSaved] = useState(false);

  const [excludeDays, setExcludeDays] = useState("");
  const [excludeSaving, setExcludeSaving] = useState(false);
  const [excludeError, setExcludeError] = useState("");
  const [excludeSaved, setExcludeSaved] = useState(false);

  useEffect(() => { load(); }, []);

  function apply(next: CasinoLimits) {
    setLimits(next);
    setLimitInput(next.daily_loss_limit_cents ? String(Math.round(next.daily_loss_limit_cents / 100)) : "");
  }

  async function load() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }

    const { data, error } = await supabase.rpc("get_casino_limits", { p_user_id: user.id });
    if (error || !data) {
      setLoadError(error ? friendlyError(t, error) : t("limits.errorGeneric"));
    } else {
      apply(data as CasinoLimits);
    }
    setLoading(false);
  }

  async function saveLimit(e: FormEvent) {
    e.preventDefault();
    setLimitError("");
    setLimitSaved(false);

    // Empty field = no limit (sent as 0). Removing or raising a limit only applies after 24 hours.
    const raw = limitInput.trim();
    let cents = 0;
    if (raw !== "") {
      const francs = Number(raw);
      if (!Number.isInteger(francs) || francs < MIN_LIMIT_FRANCS || francs > MAX_LIMIT_FRANCS) {
        setLimitError(t("limits.limitRange", {
          min: formatMoney(MIN_LIMIT_FRANCS * 100),
          max: formatMoney(MAX_LIMIT_FRANCS * 100),
        }));
        return;
      }
      cents = francs * 100;
    }

    setLimitSaving(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLimitSaving(false); return; }

    const { data, error } = await supabase.rpc("set_casino_limits", {
      p_user_id: user.id,
      p_daily_loss_limit_cents: cents,
      p_exclude_days: 0,
    });
    setLimitSaving(false);

    if (error || !data) { setLimitError(error ? friendlyError(t, error) : t("limits.errorGeneric")); return; }
    apply(data as CasinoLimits);
    setLimitSaved(true);
  }

  async function startExclusion(e: FormEvent) {
    e.preventDefault();
    setExcludeError("");
    setExcludeSaved(false);

    const days = Number(excludeDays);
    if (!EXCLUSION_DAYS.includes(days)) return;
    if (!window.confirm(t("limits.exclusionConfirm", { days }))) return;

    setExcludeSaving(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setExcludeSaving(false); return; }

    const { data, error } = await supabase.rpc("set_casino_limits", {
      p_user_id: user.id,
      p_daily_loss_limit_cents: null,
      p_exclude_days: days,
    });
    setExcludeSaving(false);

    if (error || !data) { setExcludeError(error ? friendlyError(t, error) : t("limits.errorGeneric")); return; }
    apply(data as CasinoLimits);
    setExcludeDays("");
    setExcludeSaved(true);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const limit = limits?.daily_loss_limit_cents ?? null;
  const netLoss = limits?.net_loss_24h_cents ?? 0;

  return (
    <div>
      <div className="page-header">
        <span className="l-eyebrow mb-2">{t("limits.eyebrow")}</span>
        <h1>{t("limits.title")}</h1>
        <p>{t("limits.subtitle")}</p>
      </div>

      <div role="note" className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-5 flex gap-4">
        <svg className="w-6 h-6 shrink-0 text-amber-700" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
        </svg>
        <div>
          <p className="font-semibold text-amber-900">{t("limits.noticeTitle")}</p>
          <p className="mt-1 text-sm leading-relaxed text-amber-900/90">{t("limits.noticeBody")}</p>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{loadError}</div>
      )}

      {limits?.self_excluded_until && (
        <div role="status" className="mb-6 rounded-2xl border border-metal-200 bg-metal-50 p-5">
          <p className="font-semibold text-metal-900">{t("limits.excludedTitle")}</p>
          <p className="mt-1 text-sm text-metal-700">
            {t("limits.excludedUntil", { date: formatDateTime(limits.self_excluded_until) })}
          </p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 mb-6">
        <div className="l-card p-5">
          <div className="text-xs font-medium text-metal-500 uppercase tracking-wider mb-1">{t("limits.netLoss")}</div>
          <div className="text-3xl font-semibold tracking-tight tabular-nums text-metal-900">{formatMoney(netLoss)}</div>
          <p className="mt-2 text-sm text-metal-500">{t("limits.netLossHelp")}</p>
        </div>
        <div className="l-card p-5">
          <div className="text-xs font-medium text-metal-500 uppercase tracking-wider mb-1">{t("limits.currentLimit")}</div>
          <div className="text-3xl font-semibold tracking-tight tabular-nums text-metal-900">
            {limit === null ? t("limits.noLimit") : formatMoney(limit)}
          </div>
          {limit !== null && (
            <p className="mt-2 text-sm text-metal-500 tabular-nums">
              {t("limits.remaining", { amount: formatMoney(Math.max(0, limit - netLoss)) })}
            </p>
          )}
          {limits?.pending_effective_at && (
            <p className="mt-2 text-sm text-amber-800">
              {limits.pending_limit_cents === null
                ? t("limits.pendingRemoval", { date: formatDateTime(limits.pending_effective_at) })
                : t("limits.pendingIncrease", {
                    amount: formatMoney(limits.pending_limit_cents),
                    date: formatDateTime(limits.pending_effective_at),
                  })}
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={saveLimit} className="l-card p-6" noValidate>
          <h2 className="text-lg font-semibold text-metal-900">{t("limits.limitTitle")}</h2>
          <p className="mt-1 mb-5 text-sm text-metal-500">{t("limits.limitHelp")}</p>

          <label htmlFor="daily-limit" className="l-label">{t("limits.limitLabel")}</label>
          <input
            id="daily-limit"
            type="number"
            inputMode="numeric"
            min={MIN_LIMIT_FRANCS}
            max={MAX_LIMIT_FRANCS}
            step={1}
            className="l-input tabular-nums"
            placeholder={t("limits.limitPlaceholder")}
            value={limitInput}
            onChange={(e) => { setLimitInput(e.target.value); setLimitSaved(false); }}
          />

          {limitError && <p role="alert" className="mt-3 text-sm text-red-700">{limitError}</p>}
          {limitSaved && <p role="status" className="mt-3 text-sm text-emerald-700">{t("limits.savedLimit")}</p>}

          <button type="submit" disabled={limitSaving} className="l-btn-primary mt-5 w-full sm:w-auto">
            {limitSaving ? t("limits.saving") : t("limits.saveLimit")}
          </button>
        </form>

        <form onSubmit={startExclusion} className="l-card p-6">
          <h2 className="text-lg font-semibold text-metal-900">{t("limits.exclusionTitle")}</h2>
          <p className="mt-1 mb-5 text-sm text-metal-500">{t("limits.exclusionHelp")}</p>

          <label htmlFor="exclude-days" className="l-label">{t("limits.exclusionLabel")}</label>
          <select
            id="exclude-days"
            className="l-input"
            value={excludeDays}
            onChange={(e) => { setExcludeDays(e.target.value); setExcludeSaved(false); }}
          >
            <option value="">{t("limits.exclusionChoose")}</option>
            {EXCLUSION_DAYS.map((d: number) => (
              <option key={d} value={String(d)}>{t("limits.days", { days: d })}</option>
            ))}
          </select>

          {excludeError && <p role="alert" className="mt-3 text-sm text-red-700">{excludeError}</p>}
          {excludeSaved && <p role="status" className="mt-3 text-sm text-emerald-700">{t("limits.savedExclusion")}</p>}

          <button type="submit" disabled={excludeSaving || excludeDays === ""} className="l-btn-ink mt-5 w-full sm:w-auto">
            {excludeSaving ? t("limits.saving") : t("limits.startExclusion")}
          </button>
        </form>
      </div>
    </div>
  );
}
