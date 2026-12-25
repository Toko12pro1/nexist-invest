"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDateTime, statusColor } from "@/lib/utils";
import PaymentLogo, { PAYMENT_METHOD_LABELS, type PaymentMethodCode } from "@/components/brand/PaymentLogo";
import { useT } from "@/i18n/LanguageProvider";
import ClaimPayment from "@/components/payments/ClaimPayment";

interface PaymentMethod {
  code: string;
  label: string | null;
  account_number: string | null;
  account_name: string | null;
  instructions: string | null;
}

interface SubmittedDeposit {
  reference: string;
  amount_cents: number;
  method: string;
}

function methodLabel(code: string, methods: PaymentMethod[]): string {
  const found = methods.find((m) => m.code === code);
  if (found?.label) return found.label;
  return PAYMENT_METHOD_LABELS[code as PaymentMethodCode] ?? code.replace(/_/g, " ");
}

/** Translated status word; an unknown value falls back to its raw text. */
function statusLabel(t: (key: string) => string, status: string): string {
  const key = `common.status.${status}`;
  const label = t(key);
  return label === key ? status.replace(/_/g, " ") : label;
}

/** Small copy-to-clipboard button. */
function CopyButton({ value, label }: { value: string; label: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable (e.g. insecure context): the value stays selectable.
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
        copied ? "text-emerald-700 bg-emerald-50" : "text-metal-600 bg-white border border-metal-200 hover:text-metal-900 hover:border-metal-300"
      }`}
      aria-label={copied ? t("app.deposit.copiedAria", { label }) : t("app.deposit.copyAria", { label })}
    >
      {copied ? (
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
        </svg>
      ) : (
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 7.5V6.108c0-1.135.845-2.098 1.976-2.192.373-.03.748-.057 1.123-.08M15.75 18H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08M15.75 18.75v-1.875a3.375 3.375 0 00-3.375-3.375h-1.5a1.125 1.125 0 01-1.125-1.125v-1.5A3.375 3.375 0 006.375 7.5H5.25m11.9-3.664A2.251 2.251 0 0015 2.25h-1.5a2.251 2.251 0 00-2.15 1.586m5.8 0c.065.21.1.433.1.664v.75h-6V4.5c0-.231.035-.454.1-.664M6.75 7.5H4.875c-.621 0-1.125.504-1.125 1.125v12c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V16.5a9 9 0 00-9-9z" />
        </svg>
      )}
      {copied ? t("common.action.copied") : t("common.action.copy")}
    </button>
  );
}

/** Monospace reference chip with a copy button. */
function ReferenceChip({ value }: { value: string }) {
  const t = useT();
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-metal-200 bg-metal-50 pl-2.5 pr-1 py-1">
      <span className="font-mono text-xs text-metal-800 select-all whitespace-nowrap">{value}</span>
      <CopyButton value={value} label={t("app.deposit.labelReference")} />
    </span>
  );
}

/** One labelled row of payment details, optionally copyable. */
function DetailRow({ label, value, copyLabel, mono }: { label: string; value: string; copyLabel?: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <div className="text-xs text-metal-500">{label}</div>
        <div className={`text-sm font-semibold text-metal-900 break-all ${mono ? "font-mono" : "tabular-nums"}`}>{value}</div>
      </div>
      {copyLabel && <CopyButton value={value} label={copyLabel} />}
    </div>
  );
}

/** Where and how to send the money for the chosen method. Never shows invented numbers. */
function HowToPay({
  method,
  methods,
  amountCents,
  reference,
}: {
  method: PaymentMethod;
  methods: PaymentMethod[];
  amountCents: number;
  reference: string | null;
}) {
  const t = useT();
  const name = methodLabel(method.code, methods);
  return (
    <div className="rounded-xl border border-metal-100 bg-metal-50 p-4">
      <div className="flex items-center gap-3 mb-2">
        <PaymentLogo method={method.code as PaymentMethodCode} className="h-7 w-auto" />
        <div className="text-sm font-semibold text-metal-900">{t("app.deposit.howToTitle", { method: name })}</div>
      </div>

      {method.account_number ? (
        <div className="divide-y divide-metal-200/70">
          <DetailRow label={t("app.deposit.sendToNumber")} value={method.account_number} copyLabel={t("app.deposit.labelAccountNumber")} />
          {method.account_name && (
            <DetailRow label={t("app.deposit.accountName")} value={method.account_name} copyLabel={t("app.deposit.labelAccountName")} />
          )}
          <DetailRow label={t("app.deposit.amount")} value={amountCents > 0 ? formatMoney(amountCents) : t("app.deposit.enterAmount")} />
          {reference ? (
            <DetailRow label={t("app.deposit.reference")} value={reference} copyLabel={t("app.deposit.labelReference")} mono />
          ) : (
            <div className="py-2.5 text-xs text-metal-600 leading-relaxed">
              {t("app.deposit.referenceLater")}
            </div>
          )}
        </div>
      ) : (
        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800 leading-relaxed">
          {t("app.deposit.noDetails")}
        </p>
      )}

      {method.instructions && (
        <p className="mt-3 pt-3 border-t border-metal-200/70 text-xs text-metal-600 leading-relaxed whitespace-pre-line">
          {method.instructions}
        </p>
      )}
    </div>
  );
}

export default function DepositPage() {
  const t = useT();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("mtn_momo");
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [methodsLoaded, setMethodsLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [submitted, setSubmitted] = useState<SubmittedDeposit | null>(null);
  const [error, setError] = useState("");
  const [deposits, setDeposits] = useState<any[]>([]);

  useEffect(() => {
    loadDeposits();
    loadMethods();
  }, []);

  async function loadMethods() {
    const supabase = createClient();
    const { data } = await supabase
      .from("payment_methods")
      .select("code, label, account_number, account_name, instructions")
      .eq("deposits_enabled", true)
      .order("sort_order");
    const list = (data as PaymentMethod[] | null) || [];
    setMethods(list);
    setMethod((prev: string) => (list.some((m) => m.code === prev) ? prev : list[0]?.code ?? prev));
    setMethodsLoaded(true);
  }

  async function loadDeposits() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase
      .from("deposits")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    setDeposits(data || []);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess(false);
    setSubmitted(null);
    const cents = Math.round(parseFloat(amount) * 100);
    if (isNaN(cents) || cents <= 0) { setError(t("app.deposit.errorAmount")); return; }
    if (!methods.some((m) => m.code === method)) { setError(t("app.deposit.errorMethod")); return; }

    setLoading(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setError(t("app.deposit.errorAuth")); setLoading(false); return; }

    const reference = `DEP-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

    const { error: insertError } = await supabase.from("deposits").insert({
      user_id: user.id,
      amount_cents: cents,
      method,
      reference,
    });

    if (insertError) { setError(insertError.message); setLoading(false); return; }

    setSuccess(true);
    setSubmitted({ reference, amount_cents: cents, method });
    setAmount("");
    setLoading(false);
    loadDeposits();
  }

  const selected = methods.find((m) => m.code === method) || null;
  const submittedMethod = submitted ? methods.find((m) => m.code === submitted.method) || null : null;
  const previewCents = Math.round(parseFloat(amount) * 100) || 0;

  return (
    <div>
      <div className="page-header">
        <h1>{t("app.deposit.title")}</h1>
        <p>{t("app.deposit.subtitle")}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
        {/* Form */}
        <div className="lg:col-span-2 space-y-6">
          {success && submitted && (
            <div role="status" className="card !p-5 border-emerald-200 animate-nx-fade">
              <div className="flex gap-3 mb-4">
                <span className="w-9 h-9 shrink-0 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                  </svg>
                </span>
                <div>
                  <h2 className="text-base font-semibold text-metal-900">{t("app.deposit.successTitle")}</h2>
                  <p className="text-sm text-metal-500 mt-0.5">
                    {t("app.deposit.successBody")}
                  </p>
                </div>
              </div>
              {submittedMethod ? (
                <HowToPay method={submittedMethod} methods={methods} amountCents={submitted.amount_cents} reference={submitted.reference} />
              ) : (
                <div className="rounded-xl border border-metal-100 bg-metal-50 p-4">
                  <DetailRow label={t("app.deposit.reference")} value={submitted.reference} copyLabel={t("app.deposit.labelReference")} mono />
                </div>
              )}
              <button
                type="button"
                onClick={() => { setSuccess(false); setSubmitted(null); }}
                className="btn-secondary w-full mt-4 text-sm !py-2.5"
              >
                {t("app.deposit.another")}
              </button>
            </div>
          )}

          <div className="card">
            <h2 className="text-base font-semibold text-metal-900">{t("app.deposit.formTitle")}</h2>
            <p className="text-sm text-metal-500 mt-1 mb-6">{t("app.deposit.formSubtitle")}</p>

            {error && (
              <div role="alert" className="mb-6 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              <fieldset>
                <legend className="label">{t("app.deposit.methodLegend")}</legend>
                {!methodsLoaded ? (
                  <div className="grid grid-cols-2 gap-3" aria-hidden="true">
                    <div className="h-[84px] rounded-xl bg-metal-50 border border-metal-100 animate-pulse" />
                    <div className="h-[84px] rounded-xl bg-metal-50 border border-metal-100 animate-pulse" />
                  </div>
                ) : methods.length === 0 ? (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-800">
                    {t("app.deposit.methodsNone")}
                  </p>
                ) : (
                  <div className={`grid gap-3 ${methods.length >= 3 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2"}`}>
                    {methods.map((m) => {
                      const checked = method === m.code;
                      return (
                        <label
                          key={m.code}
                          className={`relative flex flex-col items-center justify-center gap-2 rounded-xl border bg-white px-3 py-4 text-center cursor-pointer transition-colors focus-within:ring-4 focus-within:ring-emerald-600/15 ${
                            checked ? "border-emerald-600 bg-emerald-50/40 ring-1 ring-emerald-600" : "border-metal-200 hover:border-metal-300 hover:bg-metal-50"
                          }`}
                        >
                          <input
                            type="radio"
                            name="deposit-method"
                            value={m.code}
                            checked={checked}
                            onChange={() => setMethod(m.code)}
                            className="sr-only"
                          />
                          {checked && (
                            <span aria-hidden="true" className="absolute right-2 top-2 w-4 h-4 rounded-full bg-emerald-700 text-white flex items-center justify-center">
                              <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                              </svg>
                            </span>
                          )}
                          <PaymentLogo method={m.code as PaymentMethodCode} className="h-8 w-auto" />
                          <span className={`text-sm font-medium ${checked ? "text-emerald-800" : "text-metal-700"}`}>
                            {methodLabel(m.code, methods)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </fieldset>

              <div>
                <label htmlFor="deposit-amount" className="label">{t("app.deposit.amountLabel")}</label>
                <div className="relative">
                  <input
                    id="deposit-amount"
                    type="number"
                    min="500"
                    step="100"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="input-field pr-16 tabular-nums"
                    placeholder="0"
                    inputMode="numeric"
                    aria-describedby="deposit-amount-help"
                    required
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-metal-500 text-sm font-medium">FCFA</span>
                </div>
                <p id="deposit-amount-help" className="mt-1.5 text-xs text-metal-500">{t("app.deposit.amountHelp")}</p>
              </div>

              {selected && !submitted && (
                <HowToPay method={selected} methods={methods} amountCents={previewCents} reference={null} />
              )}

              <p className="text-xs text-metal-500 leading-relaxed">
                {t("app.deposit.approvalNote")}
              </p>

              <button type="submit" disabled={loading || methods.length === 0} className="btn-primary w-full">
                {loading ? t("app.deposit.submitting") : t("app.deposit.submit")}
              </button>
            </form>
          </div>

          <ClaimPayment />
        </div>

        {/* History */}
        <div className="lg:col-span-3">
          <h2 className="text-sm font-semibold text-metal-900 mb-4">{t("app.deposit.historyTitle")}</h2>
          {deposits.length === 0 ? (
            <div className="card text-center py-10">
              <div className="mx-auto mb-3 w-11 h-11 rounded-full bg-metal-50 text-metal-500 flex items-center justify-center">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v6m3-3H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <p className="text-sm font-medium text-metal-900">{t("app.deposit.historyEmptyTitle")}</p>
              <p className="text-sm text-metal-500 mt-1">{t("app.deposit.historyEmptyBody")}</p>
            </div>
          ) : (
            <div className="card !p-0 table-container">
              <table>
                <thead>
                  <tr>
                    <th>{t("app.deposit.colDate")}</th>
                    <th>{t("app.deposit.colAmount")}</th>
                    <th>{t("app.deposit.colMethod")}</th>
                    <th>{t("app.deposit.colReference")}</th>
                    <th>{t("app.deposit.colStatus")}</th>
                  </tr>
                </thead>
                <tbody>
                  {deposits.map((d) => (
                    <tr key={d.id}>
                      <td className="whitespace-nowrap">{formatDateTime(d.created_at)}</td>
                      <td className="font-semibold text-metal-900 whitespace-nowrap tabular-nums">{formatMoney(d.amount_cents)}</td>
                      <td className="whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <PaymentLogo method={d.method as PaymentMethodCode} className="h-5 w-auto" />
                          {methodLabel(String(d.method || ""), methods)}
                        </span>
                      </td>
                      <td><ReferenceChip value={d.reference} /></td>
                      <td><span className={statusColor(d.status)}>{statusLabel(t, String(d.status || ""))}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
