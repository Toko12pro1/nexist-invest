"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatDateTime } from "@/lib/utils";
import { isValidUssdTemplate, normalizeUssdTemplate, USSD_TEMPLATE_MAX_LENGTH } from "@/lib/ussd";
import { FieldHint, Switch } from "../_components/ui";
import { PaymentMethodTag } from "../_components/PaymentMethodTag";

/** Only these reach the Deposit page: they are the ones credited automatically from the operator SMS. */
const SMS_METHODS = ["mtn_momo", "orange_money"];

const FLAG_LABELS: Record<string, { label: string; desc: string }> = {
  real_money_enabled: { label: "Real Money", desc: "Enable real-money deposits and payouts." },
  casino_enabled: { label: "Casino", desc: "Allow users to access and play casino games." },
  withdrawals_enabled: { label: "Withdrawals", desc: "Allow users to request withdrawals." },
  maintenance_mode: { label: "Maintenance Mode", desc: "Show a maintenance banner and disable transactions." },
};

type PaymentMethodRow = {
  code: string;
  label: string;
  account_number: string;
  account_name: string;
  instructions: string;
  deposits_enabled: boolean;
  withdrawals_enabled: boolean;
  sort_order: number;
  updated_at: string | null;
  // Added by migration 0006; undefined until that migration has run.
  ussd_template?: string | null;
};

type MethodDraft = {
  account_number: string;
  account_name: string;
  instructions: string;
  ussd_template: string;
  deposits_enabled: boolean;
  withdrawals_enabled: boolean;
};

type Feedback = { kind: "success" | "error"; message: string };

function toDraft(m: PaymentMethodRow): MethodDraft {
  return {
    account_number: m.account_number ?? "",
    account_name: m.account_name ?? "",
    instructions: m.instructions ?? "",
    ussd_template: m.ussd_template ?? "",
    deposits_enabled: Boolean(m.deposits_enabled),
    withdrawals_enabled: Boolean(m.withdrawals_enabled),
  };
}

function isDirty(m: PaymentMethodRow, d: MethodDraft): boolean {
  const base = toDraft(m);
  return (
    base.account_number !== d.account_number ||
    base.account_name !== d.account_name ||
    base.instructions !== d.instructions ||
    base.ussd_template !== d.ussd_template ||
    base.deposits_enabled !== d.deposits_enabled ||
    base.withdrawals_enabled !== d.withdrawals_enabled
  );
}

/** Same rule as the database check in 0006. Empty means "no quick-pay code". Returns an error or null. */
function ussdTemplateError(raw: string): string | null {
  const value = normalizeUssdTemplate(raw);
  if (value === "") return null;
  if (value.length > USSD_TEMPLATE_MAX_LENGTH) return `At most ${USSD_TEMPLATE_MAX_LENGTH} characters.`;
  if (!isValidUssdTemplate(value)) return "Use only digits, *, # and the placeholders {number} and {amount}.";
  return null;
}

export default function AdminSettingsPage() {
  const [flags, setFlags] = useState<{ key: string; enabled: boolean }[]>([]);
  const [saving, setSaving] = useState<string | null>(null);

  const [methods, setMethods] = useState<PaymentMethodRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, MethodDraft>>({});
  const [savingMethod, setSavingMethod] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, Feedback>>({});
  const [methodsError, setMethodsError] = useState("");

  const [supportContact, setSupportContact] = useState("");
  const [savedSupportContact, setSavedSupportContact] = useState("");
  const [savingSupport, setSavingSupport] = useState(false);
  const [supportFeedback, setSupportFeedback] = useState<Feedback | null>(null);

  useEffect(() => {
    load();
    loadMethods();
    loadSupportContact();
  }, []);

  async function loadSupportContact() {
    const supabase = createClient();
    const { data } = await supabase.from("site_settings").select("value").eq("key", "support_contact").maybeSingle();
    const value = String((data as { value?: unknown } | null)?.value ?? "");
    setSupportContact(value);
    setSavedSupportContact(value);
  }

  async function saveSupportContact() {
    setSavingSupport(true);
    setSupportFeedback(null);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("site_settings")
      .update({ value: supportContact.trim(), updated_at: new Date().toISOString() })
      .eq("key", "support_contact")
      .select();
    setSavingSupport(false);
    if (error || !data || data.length === 0) {
      setSupportFeedback({ kind: "error", message: error?.message || "Nothing was saved. Check that you are signed in as an admin." });
      return;
    }
    setSavedSupportContact(supportContact.trim());
    setSupportContact(supportContact.trim());
    setSupportFeedback({ kind: "success", message: "Saved. The landing page shows it within 5 minutes." });
  }

  async function load() {
    const supabase = createClient();
    const { data } = await supabase.from("feature_flags").select("*").order("key");
    setFlags(data || []);
  }

  async function toggle(key: string, currentValue: boolean) {
    setSaving(key);
    const supabase = createClient();
    await supabase.from("feature_flags").update({ enabled: !currentValue, updated_at: new Date().toISOString() }).eq("key", key);
    setSaving(null);
    load();
  }

  async function loadMethods() {
    const supabase = createClient();
    const { data, error } = await supabase.from("payment_methods").select("*").order("sort_order");
    if (error) {
      setMethodsError(error.message);
      return;
    }
    const rows: PaymentMethodRow[] = data || [];
    setMethodsError("");
    setMethods(rows);
    const next: Record<string, MethodDraft> = {};
    for (const row of rows) next[row.code] = toDraft(row);
    setDrafts(next);
  }

  function updateDraft(code: string, patch: Partial<MethodDraft>) {
    setDrafts((prev: Record<string, MethodDraft>) => ({ ...prev, [code]: { ...prev[code], ...patch } }));
    setFeedback((prev: Record<string, Feedback>) => {
      if (!prev[code]) return prev;
      const next = { ...prev };
      delete next[code];
      return next;
    });
  }

  async function saveMethod(code: string) {
    const draft = drafts[code];
    if (!draft) return;

    const templateError = ussdTemplateError(draft.ussd_template);
    if (templateError) {
      setFeedback((prev: Record<string, Feedback>) => ({
        ...prev,
        [code]: { kind: "error", message: `Quick-pay USSD code: ${templateError}` },
      }));
      return;
    }

    setSavingMethod(code);

    const update: Record<string, string | boolean | null> = {
      account_number: draft.account_number.trim(),
      account_name: draft.account_name.trim(),
      instructions: draft.instructions.trim(),
      deposits_enabled: draft.deposits_enabled,
      withdrawals_enabled: draft.withdrawals_enabled,
      updated_at: new Date().toISOString(),
    };
    // Only send the column once migration 0006 has added it, so saving the
    // other fields keeps working on a database that has not been migrated yet.
    const row = methods.find((m: PaymentMethodRow) => m.code === code);
    if (row && "ussd_template" in row) {
      const template = normalizeUssdTemplate(draft.ussd_template);
      update.ussd_template = template === "" ? null : template;
    }

    const supabase = createClient();
    const { data, error } = await supabase
      .from("payment_methods")
      .update(update)
      .eq("code", code)
      .select();

    setSavingMethod(null);

    if (error || !data || data.length === 0) {
      setFeedback((prev: Record<string, Feedback>) => ({
        ...prev,
        [code]: { kind: "error", message: error?.message || "Nothing was saved. Check that you are signed in as an admin." },
      }));
      return;
    }

    const saved = data[0] as PaymentMethodRow;
    setMethods((prev: PaymentMethodRow[]) => prev.map((m: PaymentMethodRow) => (m.code === code ? saved : m)));
    setDrafts((prev: Record<string, MethodDraft>) => ({ ...prev, [code]: toDraft(saved) }));
    setFeedback((prev: Record<string, Feedback>) => ({ ...prev, [code]: { kind: "success", message: "Changes saved."} }));
  }

  return (
    <div>
      <div className="page-header">
        <h1>Settings</h1>
        <p>Payment methods and platform-wide feature flags.</p>
      </div>

      <div className="max-w-3xl space-y-10">
        <section aria-labelledby="support-contact-title">
          <h2 id="support-contact-title" className="text-base font-semibold text-metal-900">Support contact</h2>
          <p className="mt-1 mb-4 text-sm text-metal-500">
            Shown in the landing-page footer and in the login &quot;Forgot password?&quot; help, for example
            &quot;WhatsApp +237 6XX XX XX XX · support@yourdomain.com&quot;. Leave it empty to hide it.
          </p>
          <div className="card space-y-3">
            <label htmlFor="support-contact" className="label">Contact details</label>
            <textarea
              id="support-contact"
              rows={3}
              maxLength={500}
              value={supportContact}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
                setSupportContact(e.target.value);
                setSupportFeedback(null);
              }}
              className="input-field"
            />
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={saveSupportContact}
                disabled={savingSupport || supportContact.trim() === savedSupportContact}
                className="btn-primary"
              >
                {savingSupport ? "Saving…" : "Save contact"}
              </button>
              {supportFeedback && (
                <span
                  role={supportFeedback.kind === "error" ? "alert" : "status"}
                  className={`text-sm ${supportFeedback.kind === "error" ? "text-red-700" : "text-emerald-700"}`}
                >
                  {supportFeedback.message}
                </span>
              )}
            </div>
          </div>
        </section>

        {/* Payment methods */}
        <section aria-labelledby="payment-methods-title">
          <h2 id="payment-methods-title" className="text-base font-semibold text-metal-900">Payment methods</h2>
          <p className="mt-1 mb-4 text-sm text-metal-500">
            Users see these details on the Deposit page. A method&apos;s payment card stays hidden until its number is filled in.
            Only MTN MoMo and Orange Money are offered for deposits, because those are credited automatically from the payment SMS.
          </p>

          {methodsError && (
            <div role="alert" className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
              Could not load payment methods: {methodsError}
            </div>
          )}

          <div className="space-y-4">
            {methods.map((m) => {
              const draft = drafts[m.code];
              if (!draft) return null;
              const dirty = isDirty(m, draft);
              const fb = feedback[m.code];
              const hidden = draft.account_number.trim() === "";
              const smsMethod = SMS_METHODS.includes(m.code);
              const templateError = ussdTemplateError(draft.ussd_template);
              const id = (field: string) => `pm-${m.code}-${field}`;
              return (
                <form
                  key={m.code}
                  className="card p-0!"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveMethod(m.code);
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-metal-100">
                    <PaymentMethodTag code={m.code}>
                      <span className="text-sm font-semibold text-metal-900">{m.label}</span>
                    </PaymentMethodTag>
                    <div className="flex flex-wrap items-center gap-2">
                      {!smsMethod ? (
                        <span className="badge-neutral">Not offered on Deposit</span>
                      ) : hidden ? (
                        <span className="badge-warning">Hidden: no number</span>
                      ) : draft.deposits_enabled ? (
                        <span className="badge-success">Visible on Deposit</span>
                      ) : (
                        <span className="badge-neutral">Deposits off</span>
                      )}
                      {dirty && <span className="badge-neutral">Unsaved changes</span>}
                    </div>
                  </div>

                  <div className="px-6 py-5 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor={id("number")} className="label">Merchant / account number</label>
                        <input
                          id={id("number")}
                          type="text"
                          inputMode={m.code === "bank_transfer" ? "text" : "tel"}
                          value={draft.account_number}
                          onChange={(e) => updateDraft(m.code, { account_number: e.target.value })}
                          className="input-field text-sm tabular-nums"
                          placeholder={m.code === "bank_transfer" ? "IBAN / RIB" : "e.g. 6 90 00 00 01"}
                          aria-describedby={id("number-hint")}
                        />
                        <FieldHint id={id("number-hint")}>Where users send their deposit. Leave blank to hide this method.</FieldHint>
                      </div>
                      <div>
                        <label htmlFor={id("name")} className="label">Account name</label>
                        <input
                          id={id("name")}
                          type="text"
                          value={draft.account_name}
                          onChange={(e) => updateDraft(m.code, { account_name: e.target.value })}
                          className="input-field text-sm"
                          placeholder="e.g. NEXIS INVEST SARL"
                          aria-describedby={id("name-hint")}
                        />
                        <FieldHint id={id("name-hint")}>The name the payer sees when confirming the transfer.</FieldHint>
                      </div>
                    </div>

                    <div>
                      <label htmlFor={id("instructions")} className="label">Instructions</label>
                      <textarea
                        id={id("instructions")}
                        rows={3}
                        value={draft.instructions}
                        onChange={(e) => updateDraft(m.code, { instructions: e.target.value })}
                        className="input-field text-sm resize-y"
                        placeholder="e.g. Payments from the phone number on the account are credited automatically."
                        aria-describedby={id("instructions-hint")}
                      />
                      <FieldHint id={id("instructions-hint")}>Shown to users next to the number on the Deposit page.</FieldHint>
                    </div>

                    {smsMethod && (
                      <div>
                        <label htmlFor={id("ussd")} className="label">Quick-pay USSD code</label>
                        <input
                          id={id("ussd")}
                          type="text"
                          inputMode="text"
                          autoComplete="off"
                          autoCapitalize="off"
                          spellCheck={false}
                          maxLength={USSD_TEMPLATE_MAX_LENGTH + 20}
                          value={draft.ussd_template}
                          onChange={(e) => updateDraft(m.code, { ussd_template: e.target.value })}
                          className="input-field text-sm font-mono"
                          placeholder="*…*{number}*{amount}#"
                          aria-invalid={templateError ? true : undefined}
                          aria-describedby={templateError ? `${id("ussd-hint")} ${id("ussd-error")}` : id("ussd-hint")}
                        />
                        <FieldHint id={id("ussd-hint")}>
                          Optional. The code your operator uses to send money, with {"{number}"} and {"{amount}"} where the
                          merchant number and amount go — e.g. a code ending in *{"{number}"}*{"{amount}"}#. Test it on your
                          own phone before saving.
                        </FieldHint>
                        {templateError && (
                          <p id={id("ussd-error")} role="alert" className="mt-1.5 text-xs font-medium text-red-700">
                            {templateError}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex items-center justify-between gap-4 rounded-xl border border-metal-100 bg-metal-50 px-4 py-3">
                        <div>
                          <div className="text-sm font-medium text-metal-900">Accept deposits</div>
                          <div className="text-xs text-metal-500">Offer this method on the Deposit page.</div>
                        </div>
                        <Switch
                          checked={draft.deposits_enabled}
                          onToggle={() => updateDraft(m.code, { deposits_enabled: !draft.deposits_enabled })}
                          label={`Accept deposits via ${m.label}`}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-4 rounded-xl border border-metal-100 bg-metal-50 px-4 py-3">
                        <div>
                          <div className="text-sm font-medium text-metal-900">Pay withdrawals</div>
                          <div className="text-xs text-metal-500">Let users choose it for payouts.</div>
                        </div>
                        <Switch
                          checked={draft.withdrawals_enabled}
                          onToggle={() => updateDraft(m.code, { withdrawals_enabled: !draft.withdrawals_enabled })}
                          label={`Pay withdrawals via ${m.label}`}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-metal-100 bg-metal-50 rounded-b-2xl">
                    <div className="min-h-5 text-sm" aria-live="polite">
                      {fb ? (
                        <span className={fb.kind === "success" ? "text-emerald-700 font-medium" : "text-red-700 font-medium"}>{fb.message}</span>
                      ) : m.updated_at ? (
                        <span className="text-xs text-metal-500">Last updated {formatDateTime(m.updated_at)}</span>
                      ) : null}
                    </div>
                    <button
                      type="submit"
                      disabled={savingMethod === m.code || !dirty}
                      className="btn-primary text-sm py-2! px-5!"
                    >
                      {savingMethod === m.code ? "Saving..." : "Save"}
                    </button>
                  </div>
                </form>
              );
            })}
          </div>
        </section>

        {/* Feature flags */}
        <section aria-labelledby="feature-flags-title">
          <h2 id="feature-flags-title" className="text-base font-semibold text-metal-900">Feature flags</h2>
          <p className="mt-1 mb-4 text-sm text-metal-500">Platform-wide switches. Each change is saved as soon as you flip it.</p>
          <div className="card p-0! divide-y divide-metal-100">
            {flags.map((flag) => {
              const info = FLAG_LABELS[flag.key];
              return (
                <div key={flag.key} className="flex items-center justify-between gap-6 px-6 py-4">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-metal-900">{info?.label || flag.key}</h3>
                    <p className="text-sm text-metal-500">{info?.desc || ""}</p>
                  </div>
                  <Switch
                    checked={flag.enabled}
                    onToggle={() => toggle(flag.key, flag.enabled)}
                    disabled={saving === flag.key}
                    label={info?.label || flag.key}
                  />
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
