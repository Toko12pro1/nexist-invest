"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDate, statusColor } from "@/lib/utils";
import { formatPhone } from "@/lib/phone";
import { EmptyState, FieldHint, SectionTitle } from "../_components/ui";

/**
 * Today in Cameroon (YYYY-MM-DD). confirm_payouts refuses any later date
 * (0017), whatever time zone the admin's browser is in.
 */
function doualaToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Douala" }).format(new Date());
}

type AutoSettings = {
  auto_payouts_enabled: boolean;
  last_run_at: string | null;
  last_run_status: string | null;
  last_run_dates: string[] | null;
  last_run_total_cents: number;
  last_run_count: number;
};

function lastRunLabel(s: AutoSettings): string {
  const status = s.last_run_status || "";
  if (status === "paid") return `Paid ${s.last_run_count} payout${s.last_run_count === 1 ? "" : "s"}, ${formatMoney(s.last_run_total_cents)}`;
  if (status === "nothing_due") return "Ran, nothing was due";
  if (status === "paused") return "Skipped: automatic payouts were paused";
  if (status.startsWith("error")) return `Failed, nothing was paid (${status.replace(/^error:\s*/, "")})`;
  return "Not run yet";
}

/** Morning payouts run by the database (0018, pg_cron 06:05 Cameroon time). */
function AutoPayoutsCard({ onRun }: { onRun: () => void }) {
  const [settings, setSettings] = useState<AutoSettings | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load() {
    const supabase = createClient();
    const { data, error } = await supabase.from("automation_settings").select("*").eq("id", 1).maybeSingle();
    if (error || !data) { setMissing(true); return; }
    setSettings(data as AutoSettings);
  }

  useEffect(() => { load(); }, []);

  async function toggle() {
    if (!settings) return;
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase.rpc("admin_set_auto_payouts", { p_enabled: !settings.auto_payouts_enabled });
    setBusy(false);
    if (error) { alert(`Could not change automatic payouts: ${error.message}`); return; }
    load();
  }

  async function runNow() {
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase.rpc("admin_run_auto_payouts");
    setBusy(false);
    if (error) { alert(`Run failed: ${error.message}`); return; }
    load();
    onRun();
  }

  if (missing) {
    return (
      <div className="card">
        <h2 className="text-sm font-semibold text-metal-900">Automatic daily payouts</h2>
        <p className="mt-1 text-sm text-metal-500">Not set up on this database yet (migration 0018).</p>
      </div>
    );
  }
  if (!settings) return <div className="card h-32 animate-pulse" aria-hidden="true" />;

  const on = settings.auto_payouts_enabled;
  return (
    <div className="card">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-metal-900">Automatic daily payouts</h2>
          <p className="mt-1 text-sm text-metal-500">
            Every day at 06:05 (Cameroon time) the database pays what is due, and catches up to 6 missed days. A date is never paid twice.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Automatic daily payouts"
          onClick={toggle}
          disabled={busy}
          className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/25 disabled:opacity-60 ${on ? "bg-emerald-600" : "bg-metal-300"}`}
        >
          <span className={`inline-block h-6 w-6 rounded-full bg-white shadow transition-transform ${on ? "translate-x-7" : "translate-x-1"}`} />
        </button>
      </div>
      <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-metal-500">Status</dt>
          <dd className={`mt-0.5 font-semibold ${on ? "text-emerald-700" : "text-amber-700"}`}>{on ? "On" : "Paused"}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-metal-500">Last run</dt>
          <dd className="mt-0.5 text-metal-900">
            {settings.last_run_at
              ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Douala" }).format(new Date(settings.last_run_at))
              : "—"}
            <span className="block text-metal-500">{lastRunLabel(settings)}</span>
          </dd>
        </div>
      </dl>
      <button type="button" onClick={runNow} disabled={busy} className="btn-secondary mt-4 text-sm py-2.5!">
        {busy ? "Working..." : "Run now"}
      </button>
    </div>
  );
}

export default function AdminPayoutsPage() {
  const [today] = useState(doualaToday);
  const [date, setDate] = useState(doualaToday);
  const isFuture = date > today;
  const [preview, setPreview] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [totalPreview, setTotalPreview] = useState(0);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => { loadBatches(); }, []);

  async function loadBatches() {
    const supabase = createClient();
    const { data } = await supabase.from("payout_batches").select("*").order("payout_date", { ascending: false }).limit(20);
    setBatches(data || []);
  }

  async function previewPayouts() {
    setLoading(true);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("preview_payouts", { p_date: date });
    if (error) alert(`Could not calculate payouts: ${error.message}`);
    const items = data || [];
    setPreview(items);
    setTotalPreview(items.reduce((s: number, p: any) => s + (p.amount_cents || 0), 0));
    setLoading(false);
  }

  async function confirmPayouts() {
    setConfirming(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.rpc("confirm_payouts", { p_date: date, p_admin_id: user?.id });
    setConfirming(false);
    if (error) {
      // Keep the preview on screen so the admin can see what was not paid.
      alert(`Payouts were NOT confirmed: ${error.message}`);
      return;
    }
    setPreview([]);
    loadBatches();
  }

  return (
    <div>
      <div className="page-header">
        <h1>Payouts</h1>
        <p>Calculate and authorize machine payouts for a given date.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          <AutoPayoutsCard onRun={loadBatches} />

          <div className="card">
            <h2 className="text-sm font-semibold text-metal-900 mb-4">Run Payout Calculation</h2>
            <label htmlFor="payout-date" className="label">Payout date</label>
            <div className="flex flex-wrap gap-3">
              <input id="payout-date" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className="input-field py-2.5 flex-1 min-w-48" aria-describedby="payout-date-hint" />
              <button onClick={previewPayouts} disabled={loading} className="btn-gold text-sm py-2.5! disabled:opacity-50 disabled:cursor-not-allowed">
                {loading ? "Calculating..." : "Preview"}
              </button>
            </div>
            <FieldHint id="payout-date-hint">
              Preview first. Nothing is credited until you confirm the batch. Dates after today (Cameroon time) cannot be confirmed.
            </FieldHint>
          </div>

          {preview.length > 0 && (
            <div className="card p-0!">
              <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-metal-100">
                <h2 className="text-sm font-semibold text-metal-900">
                  Preview <span className="ml-1 badge-neutral tabular-nums">{preview.length} payouts</span>
                </h2>
                <div className="text-sm text-metal-600">
                  Total <span className="ml-1 text-base font-semibold text-emerald-700 tabular-nums">{formatMoney(totalPreview)}</span>
                </div>
              </div>
              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Phone</th>
                      <th>Machine</th>
                      <th>Cycle</th>
                      <th className="text-right">Return</th>
                      <th className="text-right">Capital returned</th>
                      <th className="text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.map((p: any, i: number) => {
                      // preview_payouts: the "email" column holds the phone; amount_cents already includes principal_cents.
                      const principal = Number(p.principal_cents || 0);
                      const total = Number(p.amount_cents || 0);
                      return (
                        <tr key={p.user_machine_id || i}>
                          <td className="text-metal-900 whitespace-nowrap tabular-nums">{formatPhone(p.email) || p.user_id}</td>
                          <td>{p.machine_name || p.machine_id}</td>
                          <td className="whitespace-nowrap tabular-nums">{p.cycle_no && p.term_cycles ? `${p.cycle_no} of ${p.term_cycles}` : "—"}</td>
                          <td className="text-right whitespace-nowrap tabular-nums">{formatMoney(total - principal)}</td>
                          <td className="text-right whitespace-nowrap tabular-nums">
                            {principal > 0 ? <span className="text-amber-700 font-semibold">{formatMoney(principal)}</span> : <span className="text-metal-500">—</span>}
                          </td>
                          <td className="text-right whitespace-nowrap tabular-nums text-emerald-700 font-semibold">{formatMoney(total)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="px-6 py-4 border-t border-metal-100 bg-metal-50 rounded-b-2xl">
                <button onClick={confirmPayouts} disabled={confirming || isFuture} className="btn-primary w-full">
                  {confirming ? "Confirming..." : `Confirm & Credit ${preview.length} Payouts`}
                </button>
                <p className="mt-2 text-center text-xs text-metal-500">
                  {isFuture
                    ? `${date} is in the future: payouts can be confirmed from that day on.`
                    : `Credits every wallet listed above for ${date}.`}
                </p>
              </div>
            </div>
          )}
        </div>

        <div>
          <SectionTitle className="mb-3">Past Batches</SectionTitle>
          {batches.length === 0 ? (
            <EmptyState>No payout batches yet.</EmptyState>
          ) : (
            <div className="card p-0! divide-y divide-metal-100">
              {batches.map((b) => (
                <div key={b.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-metal-900">{formatDate(b.payout_date)}</div>
                    <span className={`${statusColor(b.status)} capitalize mt-1`}>{b.status}</span>
                    {!b.created_by && <span className="badge-neutral ml-1.5 mt-1">Auto</span>}
                  </div>
                  <span className="text-sm font-semibold text-emerald-700 tabular-nums whitespace-nowrap">{formatMoney(b.total_cents)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
