"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, bpsToPercent } from "@/lib/utils";
import { EmptyState, FieldHint, rowBtn } from "../_components/ui";

// Must match the machines_category_check constraint (migration 0007).
const CATEGORIES = [
  { value: "solar", label: "Solar" },
  { value: "wind", label: "Wind" },
  { value: "hydro", label: "Hydro" },
  { value: "biogas", label: "Biogas" },
  { value: "mining", label: "Bitcoin mining" },
  { value: "agriculture", label: "Agriculture" },
  { value: "real_estate", label: "Real estate" },
] as const;

/** Placeholder for the description box: what the owner should state for this kind of machine. */
const DESCRIPTION_PROMPTS: Record<string, string> = {
  solar: "Which company, which solar installations this machine funds, and where.",
  wind: "Which company, which wind turbines this machine funds, and where.",
  hydro: "Which company, which hydro plants this machine funds, and where.",
  biogas: "Which company, which biogas digesters this machine funds, and where.",
  mining:
    "Which mining hardware is run (model, how many), where it is hosted, how the electricity is paid for, and how mining income is turned into payouts.",
  agriculture: "Which farm or crop this machine funds, where, and when the harvest is sold.",
  real_estate: "Which property this machine funds, where, and whether income comes from rent or a sale.",
};

function categoryLabel(value: string | null | undefined): string {
  return CATEGORIES.find((c) => c.value === value)?.label ?? value ?? "—";
}

/** Rate per cycle (in %) scaled to a 365-day year, one decimal. Null when inputs aren't usable. */
function annualPercent(ratePercent: number, periodDays: number): string | null {
  if (!Number.isFinite(ratePercent) || !Number.isFinite(periodDays) || periodDays <= 0) return null;
  return ((ratePercent * 365) / periodDays).toFixed(1);
}

type MachineForm = {
  name: string;
  category: string;
  description: string;
  price: string;
  rate: string;
  period: string;
  term: string;
  max: string;
};

const EMPTY_FORM: MachineForm = {
  name: "",
  category: "solar",
  description: "",
  price: "",
  rate: "",
  period: "",
  term: "12",
  max: "1",
};

export default function AdminMachinesPage() {
  const [machines, setMachines] = useState<any[]>([]);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<MachineForm>(EMPTY_FORM);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<any>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (!pendingDelete) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !deleting) closeDelete();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pendingDelete, deleting]);

  async function load() {
    const supabase = createClient();
    const { data } = await supabase.from("machines").select("*").order("created_at", { ascending: false });
    setMachines(data || []);
  }

  function editMachine(m: any) {
    setEditing(m);
    setError("");
    setForm({
      name: m.name,
      category: m.category || "solar",
      description: m.description || "",
      price: String(m.price_cents / 100),
      rate: String(m.rate_bps / 100),
      period: String(m.period_days),
      term: String(m.term_cycles ?? 12),
      max: String(m.max_per_user),
    });
  }

  function resetForm() {
    setEditing(null);
    setError("");
    setForm(EMPTY_FORM);
  }

  async function saveMachine(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const termCycles = parseInt(form.term, 10);
    if (!Number.isInteger(termCycles) || termCycles < 1) {
      setError("Term must be at least 1 cycle.");
      return;
    }

    setSaving(true);
    const supabase = createClient();
    const payload = {
      name: form.name.trim(),
      category: form.category,
      description: form.description.trim(),
      price_cents: Math.round(parseFloat(form.price) * 100),
      rate_bps: Math.round(parseFloat(form.rate) * 100),
      period_days: parseInt(form.period, 10),
      term_cycles: termCycles,
      max_per_user: parseInt(form.max, 10),
    };

    const { error: saveError } = editing
      ? await supabase.from("machines").update(payload).eq("id", editing.id)
      : await supabase.from("machines").insert(payload);

    setSaving(false);
    if (saveError) {
      setError(saveError.message);
      return;
    }

    resetForm();
    load();
  }

  async function toggleActive(id: string, active: boolean) {
    const supabase = createClient();
    await supabase.from("machines").update({ active: !active }).eq("id", id);
    load();
  }

  function askDelete(m: any) {
    setDeleteError("");
    setPendingDelete(m);
  }

  function closeDelete() {
    setPendingDelete(null);
    setDeleteError("");
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    setDeleteError("");
    const supabase = createClient();
    const { error: rpcError } = await supabase.rpc("admin_delete_machine", { p_machine_id: pendingDelete.id });
    setDeleting(false);
    if (rpcError) {
      // e.g. "This machine has investors. Deactivate it instead."
      setDeleteError(rpcError.message);
      return;
    }
    if (editing?.id === pendingDelete.id) resetForm();
    setPendingDelete(null);
    load();
  }

  const annualHint = annualPercent(parseFloat(form.rate), parseInt(form.period, 10));

  return (
    <div>
      <div className="page-header">
        <h1>Machines</h1>
        <p>
          Create, edit and delete investment machines. Each machine is a stake in one kind of business: renewable energy,
          Bitcoin mining, agriculture or real estate. Use the description to say exactly what the money funds.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        <div className="lg:col-span-2">
          {machines.length === 0 ? (
            <EmptyState>No machines yet. Create one.</EmptyState>
          ) : (
            <div className="card p-0! table-container">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Category</th>
                    <th className="text-right">Price</th>
                    <th className="text-right">Rate</th>
                    <th className="text-right">Period</th>
                    <th className="text-right">Term</th>
                    <th className="text-right">Max</th>
                    <th>Status</th>
                    <th className="text-right"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {machines.map((m) => {
                    const annual = annualPercent(m.rate_bps / 100, m.period_days);
                    const isEditing = editing?.id === m.id;
                    return (
                      <tr key={m.id} className={isEditing ? "[&>td]:bg-amber-50" : undefined}>
                        <td className="font-medium text-metal-900">
                          {m.name}
                          {m.description && <div className="text-xs font-normal text-metal-500 line-clamp-1 max-w-64">{m.description}</div>}
                        </td>
                        <td><span className="badge-neutral">{categoryLabel(m.category)}</span></td>
                        <td className="text-right whitespace-nowrap tabular-nums font-semibold text-metal-900">{formatMoney(m.price_cents)}</td>
                        <td className="text-right whitespace-nowrap tabular-nums">
                          <span className="font-semibold text-emerald-700">{bpsToPercent(m.rate_bps)}</span>
                          {annual && <div className="text-xs text-metal-500">≈ {annual}% / year</div>}
                        </td>
                        <td className="text-right whitespace-nowrap tabular-nums">{m.period_days}d</td>
                        <td className="text-right whitespace-nowrap tabular-nums">{m.term_cycles ?? 12} cycles</td>
                        <td className="text-right tabular-nums">{m.max_per_user}</td>
                        <td>{m.active ? <span className="badge-success">Active</span> : <span className="badge-neutral">Inactive</span>}</td>
                        <td className="text-right">
                          <div className="inline-flex gap-2">
                            <button onClick={() => editMachine(m)} className={rowBtn("neutral")}>Edit</button>
                            <button onClick={() => toggleActive(m.id, m.active)} className={rowBtn(m.active ? "danger" : "approve")}>
                              {m.active ? "Disable" : "Enable"}
                            </button>
                            <button onClick={() => askDelete(m)} className={rowBtn("danger")} aria-label={`Delete ${m.name}`}>
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card lg:sticky lg:top-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-sm font-semibold text-metal-900">{editing ? "Edit Machine" : "New Machine"}</h2>
            {editing && <span className="badge-warning">Editing</span>}
          </div>
          {error && (
            <div role="alert" className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
          )}
          <form onSubmit={saveMachine} className="space-y-4">
            <div>
              <label htmlFor="m-name" className="label">Name</label>
              <input id="m-name" type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input-field text-sm" required />
            </div>
            <div>
              <label htmlFor="m-category" className="label">Category</label>
              <select id="m-category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="input-field text-sm" required>
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="m-description" className="label">Description</label>
              <textarea
                id="m-description"
                rows={4}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="input-field text-sm resize-y"
                placeholder={DESCRIPTION_PROMPTS[form.category] ?? "What this machine funds, where, and how it earns."}
                aria-describedby="m-description-hint"
              />
              <FieldHint id="m-description-hint">
                Shown to users on the machine card. State the facts for this machine only; never promise a return.
              </FieldHint>
            </div>
            <div>
              <label htmlFor="m-price" className="label">Price (FCFA)</label>
              <input id="m-price" type="number" min="100" step="100" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className="input-field text-sm tabular-nums" required />
              <FieldHint>What the user pays once to buy the machine.</FieldHint>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="m-rate" className="label">Rate per cycle (%)</label>
                <input id="m-rate" type="number" min="0" step="0.01" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} className="input-field text-sm tabular-nums" required aria-describedby="m-rate-hint" />
              </div>
              <div>
                <label htmlFor="m-period" className="label">Period (days)</label>
                <input id="m-period" type="number" min="1" value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} className="input-field text-sm tabular-nums" required aria-describedby="m-rate-hint" />
              </div>
            </div>
            <FieldHint id="m-rate-hint">
              Rate is paid on the price every period (one cycle).{" "}
              {annualHint ? (
                <span className="font-medium text-emerald-700">≈ {annualHint}% per year (rate × 365 ÷ period days).</span>
              ) : (
                "Enter a rate and period to see the yearly equivalent."
              )}
            </FieldHint>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="m-term" className="label">Term (cycles)</label>
                <input id="m-term" type="number" min="1" step="1" value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })} className="input-field text-sm tabular-nums" required aria-describedby="m-term-hint" />
              </div>
              <div>
                <label htmlFor="m-max" className="label">Max per user</label>
                <input id="m-max" type="number" min="1" value={form.max} onChange={(e) => setForm({ ...form, max: e.target.value })} className="input-field text-sm tabular-nums" required />
              </div>
            </div>
            <FieldHint id="m-term-hint">Term is the number of payouts before the machine ends. The last payout also returns the purchase price.</FieldHint>
            <div className="flex gap-2 pt-1">
              <button type="submit" disabled={saving} className="btn-primary flex-1 text-sm py-2.5!">{saving ? "Saving..." : editing ? "Update" : "Create"}</button>
              {editing && <button type="button" onClick={resetForm} className="btn-secondary flex-1 text-sm py-2.5!">Cancel</button>}
            </div>
          </form>
        </div>
      </div>

      {pendingDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-metal-900/40 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-machine-title"
            aria-describedby="delete-machine-body"
            className="card w-full max-w-md shadow-xl"
          >
            <h2 id="delete-machine-title" className="text-base font-semibold text-metal-900">
              Delete “{pendingDelete.name}”?
            </h2>
            <p id="delete-machine-body" className="mt-2 text-sm text-metal-600">
              This permanently removes the machine and cannot be undone. A machine that anyone has already bought cannot be
              deleted; disable it instead so nobody new can buy it.
            </p>
            {deleteError && (
              <div role="alert" className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{deleteError}</div>
            )}
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={confirmDelete} disabled={deleting} className="btn-danger flex-1 text-sm py-2.5!">
                {deleting ? "Deleting..." : "Delete machine"}
              </button>
              <button type="button" onClick={closeDelete} disabled={deleting} autoFocus className="btn-secondary flex-1 text-sm py-2.5!">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
