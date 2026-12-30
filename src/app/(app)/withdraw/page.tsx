"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDateTime, statusColor, bpsToPercent } from "@/lib/utils";
import { COUNTRIES, DEFAULT_COUNTRY, checkCountryPhone, formatPhone, type Country, type CountryPhoneCheck } from "@/lib/phone";
import PaymentLogo, { paymentMethodName, type PaymentMethodCode } from "@/components/brand/PaymentLogo";
import { friendlyError } from "@/lib/friendly-error";
import { useLanguage, useT } from "@/i18n/LanguageProvider";
import {
  minutesToTime,
  scheduleDays,
  scheduleHours,
  scheduleState,
  weekdayList,
  weekdayName,
  type ScheduleState,
} from "@/lib/withdraw-schedule";

interface Rules {
  min_cents: number;
  max_cents: number;
  fee_bps: number;
  flat_fee_cents: number;
  conditions_text: string;
  // Schedule (0001 / 0017): ISO weekdays and optional opening hours, Cameroon time.
  allowed_weekdays?: number[] | null;
  open_time?: string | null;
  close_time?: string | null;
}

/**
 * An amount the server put in a refusal (per-account limits, 0019), in cents:
 * "…_cents=5000000" / "5000000 cents", or "50 000 FCFA" in the message or details.
 * Null when there is none; the wording then simply leaves the amount out.
 */
function refusalAmountCents(error: { message?: string | null; details?: string | null }): number | null {
  // 0019 refusals carry {"limit_cents": N} in `details`.
  try {
    const parsed: unknown = error.details ? JSON.parse(error.details) : null;
    if (parsed && typeof parsed === "object" && "limit_cents" in parsed) {
      const cents = Number((parsed as { limit_cents: unknown }).limit_cents);
      if (Number.isFinite(cents) && cents > 0) return cents;
    }
  } catch {
    /* not JSON: fall through to the text patterns */
  }
  const text = `${error.message ?? ""} ${error.details ?? ""}`;
  const explicitCents = text.match(/_cents\s*[=:]\s*(\d+)|(\d+)\s*cents\b/i);
  if (explicitCents) return Number(explicitCents[1] ?? explicitCents[2]);
  const francs = text.match(/(\d[\d   ]*\d|\d)\s*(?:FCFA|XAF|XOF)\b/i);
  if (francs) {
    const value = Number(francs[1].replace(/\D/g, ""));
    return Number.isFinite(value) && value > 0 ? value * 100 : null;
  }
  // A bare number in `details` is taken as cents (the database's unit).
  if (error.details && /^\s*\d+\s*$/.test(error.details)) return Number(error.details.trim());
  return null;
}

/**
 * request_withdrawal refusals that have their own wording here (0017, 0019), read
 * from the error hint, or the message when an older server sends no hint.
 * A blocked account only ever sees "paused, contact support": the admin's
 * internal reason is never shown.
 */
function withdrawRefusal(
  t: (key: string, values?: Record<string, string | number>) => string,
  error: { message?: string | null; hint?: string | null; details?: string | null }
): string | null {
  const message = error.message ?? "";
  if (error.hint === "withdrawals_blocked" || /withdrawals are (paused|blocked|suspended) (on|for) (your|this) account/i.test(message)) {
    return t("invest.withdrawSchedule.accountPaused");
  }
  if (error.hint === "user_daily_max_exceeded" || /daily (withdrawal )?limit/i.test(message)) {
    const cents = refusalAmountCents(error);
    return cents !== null
      ? t("invest.withdrawSchedule.userDailyMaxAmount", { amount: formatMoney(cents) })
      : t("invest.withdrawSchedule.userDailyMax");
  }
  if (error.hint === "user_max_exceeded" || /above your (maximum|limit)/i.test(message)) {
    const cents = refusalAmountCents(error);
    return cents !== null
      ? t("invest.withdrawSchedule.userMaxAmount", { amount: formatMoney(cents) })
      : t("invest.withdrawSchedule.userMax");
  }
  if (error.hint === "deposit_required" || /deposit before your first withdrawal/i.test(message)) {
    return t("invest.withdrawSchedule.depositRequired");
  }
  const hours = message.match(/open from (\d{2}:\d{2}) to (\d{2}:\d{2})/i);
  if (error.hint === "outside_hours" || hours) {
    return hours
      ? t("invest.withdrawSchedule.serverHours", { from: hours[1], to: hours[2] })
      : t("invest.withdrawSchedule.closedHours");
  }
  if (error.hint === "closed_today") return t("invest.withdrawSchedule.closedDay");
  return null;
}

interface PayoutMethod {
  code: string;
  label: string | null;
  // Network and country of the method (0001 / 0010).
  operator?: string | null;
  country_iso?: string | null;
}

/**
 * Country whose methods are shown when the profile has none (accounts made
 * without a phone). request_withdrawal (0011) applies the same fallback.
 */
const FALLBACK_COUNTRY_ISO = "CM";

function methodLabel(code: string, methods: PayoutMethod[], t: (key: string) => string): string {
  // Operator names are brands; only the generic bank label needs translating.
  if (code === "bank_transfer") return t("common.payment.bankTransfer");
  const found = methods.find((m) => m.code === code);
  if (found?.label) return found.label;
  return paymentMethodName(code, found?.operator);
}

/** The country's name in the current language (`auth.countries.*`), else its English name. */
function countryName(t: (key: string) => string, country: Country): string {
  const key = `auth.countries.${country.iso}`;
  const translated = t(key);
  return translated === key ? country.name : translated;
}

/**
 * Translated status word. `requested` lives in `app.status`, the rest in
 * `common.status`; an unknown value falls back to its raw text.
 */
function statusLabel(t: (key: string) => string, status: string): string {
  for (const namespace of ["app.status", "common.status"]) {
    const key = `${namespace}.${status}`;
    const label = t(key);
    if (label !== key) return label;
  }
  return status.replace(/_/g, " ");
}

/** The spaced national part ("690 000 001") of a number of `country`; "" for a number of another country. */
function nationalPart(e164: string | null | undefined, country: Country): string {
  if (!e164 || !e164.startsWith("+" + country.dial)) return "";
  return e164.slice(1 + country.dial.length).replace(/(\d{3})(?=\d)/g, "$1 ");
}

/** Rows fade in one after another; the stagger stops after 12 rows. */
const rowStyle = (i: number): CSSProperties => ({ "--nx-i": Math.min(i, 12) }) as CSSProperties;

function Bone({ className }: { className: string }) {
  return <span aria-hidden="true" className={`nx-skeleton block ${className}`} />;
}

/** Same shape as the history table, so nothing jumps when the rows arrive. */
function HistorySkeleton() {
  return (
    <div className="card !p-0" aria-hidden="true">
      <div className="flex gap-6 px-4 py-3 border-b border-metal-100">
        {[0, 1, 2, 3].map((i: number) => (
          <Bone key={i} className="h-2.5 w-14 rounded-full" />
        ))}
      </div>
      {[0, 1, 2].map((i: number) => (
        <div key={i} className="flex items-center justify-between gap-4 px-4 py-4 border-b border-metal-100 last:border-0">
          <Bone className="h-3.5 w-28 rounded-full" />
          <Bone className="h-3.5 w-20 rounded-full" />
          <span aria-hidden="true" className="nx-skeleton hidden sm:block h-3.5 w-24 rounded-full" />
          <Bone className="h-5 w-16 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export default function WithdrawPage() {
  const t = useT();
  const { locale } = useLanguage();
  /** Re-renders every minute so the open/closed state follows the clock. */
  const [, setMinuteTick] = useState(0);
  const [amount, setAmount] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [rules, setRules] = useState<Rules | null>(null);
  const [balance, setBalance] = useState(0);
  const [accepted, setAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<{ amountCents: number; method: string; account: string } | null>(null);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [withdrawals, setWithdrawals] = useState<any[]>([]);
  const [methods, setMethods] = useState<PayoutMethod[]>([]);
  const [methodsLoaded, setMethodsLoaded] = useState(false);
  const [payoutMethod, setPayoutMethod] = useState("mtn_momo");
  /** The account's country (profiles.country_iso): its methods only, and a payout number of that country. */
  const [country, setCountry] = useState<Country>(DEFAULT_COUNTRY);
  const [payoutNumber, setPayoutNumber] = useState("");
  const [prefilled, setPrefilled] = useState(false);
  /** "form" = editable inputs; "confirm" = read-only review before the RPC runs. */
  const [step, setStep] = useState<"form" | "confirm">("form");

  useEffect(() => { load(); }, []);

  useEffect(() => {
    const id = window.setInterval(() => setMinuteTick((n: number) => n + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);

  async function load() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const [rulesRes, walletRes, withdrawalsRes, methodsRes, profileRes] = await Promise.all([
      supabase.from("withdrawal_rules").select("*").single(),
      supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
      supabase.from("withdrawals").select("*").eq("user_id", user.id).order("created_at", { ascending: false }),
      // "*" rather than naming country_iso, so a database without 0010 still loads (as on the deposit page).
      supabase.from("payment_methods").select("*").eq("withdrawals_enabled", true).order("sort_order"),
      supabase.from("profiles").select("*").eq("id", user.id).single(),
    ]);

    const failed = rulesRes.error || withdrawalsRes.error;
    if (failed) setError(friendlyError(t, failed));
    setRules(rulesRes.data);
    setBalance(walletRes.data?.balance_cents || 0);
    setWithdrawals(withdrawalsRes.data || []);

    const profile = profileRes.data as { phone?: string | null; country_iso?: string | null } | null;
    const countryIso = profile?.country_iso || FALLBACK_COUNTRY_ISO;
    const home = COUNTRIES.find((c: Country) => c.iso === countryIso) ?? DEFAULT_COUNTRY;
    setCountry(home);

    // Only the methods of the customer's own country; the server refuses the others (0011).
    const list = ((methodsRes.data as PayoutMethod[] | null) || []).filter(
      (m: PayoutMethod) => (m.country_iso ?? FALLBACK_COUNTRY_ISO) === countryIso
    );
    setMethods(list);
    setPayoutMethod((prev: string) => (list.some((m) => m.code === prev) ? prev : list[0]?.code ?? prev));
    setMethodsLoaded(true);
    setDataLoaded(true);

    // Prefill the payout number with the user's own phone, once, so a later
    // reload (after a successful request) never overwrites what they typed.
    // A phone of another country is not offered: payouts stay in the account's country.
    if (!prefilled) {
      setPayoutNumber(nationalPart(profile?.phone || user.user_metadata?.phone || null, home));
      setPrefilled(true);
    }
  }

  /** Why the typed payout number cannot be used in the account's country. */
  function payoutNumberError(check: Extract<CountryPhoneCheck, { ok: false }>): string {
    if (check.reason === "foreign") return t("invest.withdrawCountry.numberForeign", { dial: country.dial });
    if (check.lengths) {
      return t("invest.withdrawCountry.numberLength", { dial: country.dial, digits: check.lengths.join(" / ") });
    }
    return t("app.withdraw.errorNumber");
  }

  // Inputs are whole francs; cents hold francs × 100.
  const cents = Math.max(Math.floor(parseFloat(amount)) || 0, 0) * 100;
  const feeCents = rules ? Math.max(Math.floor(cents * rules.fee_bps / 10000) + rules.flat_fee_cents, 0) : 0;
  const netCents = Math.max(cents - feeCents, 0);
  const payoutCheck = checkCountryPhone(country, payoutNumber);
  const selectedMethod = methods.find((m) => m.code === payoutMethod);

  // When withdrawals are open (Cameroon time), as request_withdrawal checks it.
  const schedule: ScheduleState = rules ? scheduleState(rules) : { open: true };
  const openDays = rules ? scheduleDays(rules) : [];
  const openHours = rules ? scheduleHours(rules) : null;
  const scheduleInfo = !rules
    ? ""
    : openDays.length === 0
      ? t("invest.withdrawSchedule.noDays")
      : t(openHours ? "invest.withdrawSchedule.infoHours" : "invest.withdrawSchedule.info", {
          days: openDays.length === 7 ? t("invest.withdrawSchedule.everyDay") : weekdayList(openDays, locale),
          from: openHours ? minutesToTime(openHours.open) : "",
          to: openHours ? minutesToTime(openHours.close) : "",
        });
  let closedNotice = "";
  if (!schedule.open) {
    const why = t(schedule.reason === "day" ? "invest.withdrawSchedule.closedDay" : "invest.withdrawSchedule.closedHours");
    const next = schedule.next;
    closedNotice = next
      ? `${why} ${t("invest.withdrawSchedule.nextOpening", {
          day:
            next.inDays === 0
              ? t("invest.withdrawSchedule.today")
              : next.inDays === 1
                ? t("invest.withdrawSchedule.tomorrow")
                : weekdayName(next.isodow, locale),
          time: minutesToTime(next.minutes),
        })}`
      : t("invest.withdrawSchedule.noDays");
  }

  /** Step 1: validates the inputs, same checks the server re-applies, then moves to the review screen. No RPC yet. */
  function handleReview(e: React.FormEvent) {
    e.preventDefault();
    if (!rules) return;
    setError("");
    setSuccess(null);

    if (!schedule.open) { setError(closedNotice); return; }

    if (cents < rules.min_cents) { setError(t("app.withdraw.errorMin", { amount: formatMoney(rules.min_cents) })); return; }
    if (cents > rules.max_cents) { setError(t("app.withdraw.errorMax", { amount: formatMoney(rules.max_cents) })); return; }
    if (cents > balance) { setError(t("app.withdraw.errorBalance")); return; }
    if (!accepted && rules.conditions_text) { setError(t("app.withdraw.errorConditions")); return; }
    if (!selectedMethod) { setError(t("app.withdraw.errorMethod")); return; }
    if (!payoutCheck.ok) { setError(payoutNumberError(payoutCheck)); return; }

    setStep("confirm");
  }

  /** Step 2: the customer has reviewed the breakdown; only now does the RPC run. */
  async function handleConfirm() {
    if (!payoutCheck.ok) { setError(payoutNumberError(payoutCheck)); setStep("form"); return; }
    const payoutAccount = payoutCheck.e164;

    setLoading(true);
    setError("");
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }

    const { error: rpcError } = await supabase.rpc("request_withdrawal", {
      p_user_id: user.id,
      p_amount_cents: cents,
      p_fee_cents: feeCents,
      p_promo_code: promoCode.toUpperCase() || null,
      p_payout_method: payoutMethod,
      p_payout_account: payoutAccount,
    });

    // Stay on the review screen on failure: the breakdown is still valid and retrying needs no retyping.
    if (rpcError) { setError(withdrawRefusal(t, rpcError) ?? friendlyError(t, rpcError)); setLoading(false); return; }

    // The fee is settled server-side (a promo code may waive it), so only the request itself is echoed back.
    setSuccess({ amountCents: cents, method: payoutMethod, account: payoutAccount });
    setAmount("");
    setPromoCode("");
    setAccepted(false);
    setLoading(false);
    setStep("form");
    load();
  }

  function handleEdit() {
    setError("");
    setStep("form");
  }

  return (
    <div>
      <div className="page-header">
        <h1>{t("app.withdraw.title")}</h1>
        <p>{t("app.withdraw.subtitle")}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
        <div className="lg:col-span-2">
          <div className="card">
            <div className="mb-6 rounded-xl bg-metal-50 border border-metal-100 px-4 py-3.5 flex items-center justify-between gap-4">
              <span className="text-sm text-metal-500">{t("app.withdraw.availableBalance")}</span>
              {dataLoaded ? (
                <span className="text-lg font-semibold text-metal-900 tabular-nums animate-nx-fade">{formatMoney(balance)}</span>
              ) : (
                <span role="status" className="flex items-center">
                  <span className="sr-only">{t("common.status.loading")}</span>
                  <Bone className="h-5 w-28 rounded-lg bg-metal-200/70" />
                </span>
              )}
            </div>

            {success && (
              <div role="status" className="relative mb-6 overflow-hidden rounded-xl border border-emerald-200 bg-emerald-50 p-4 animate-nx-rise">
                <div className="flex gap-3">
                  <span className="relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center">
                    {/* One soft ring, then still: a calm confirmation, not a celebration. */}
                    <span aria-hidden="true" className="absolute inset-0 rounded-full bg-emerald-500/30 opacity-0 animate-nx-pulse-ring" style={{ animationIterationCount: 1, animationDelay: "150ms" }} />
                    <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-emerald-700 text-white animate-nx-fade">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4} aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                      </svg>
                    </span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-emerald-900">{t("app.withdraw.successTitle")}</p>
                    <p className="mt-0.5 text-sm leading-relaxed text-emerald-800">{t("app.withdraw.success")}</p>
                    <dl className="mt-3 space-y-1.5 border-t border-emerald-200/70 pt-3 text-sm">
                      <div className="flex justify-between gap-4">
                        <dt className="text-emerald-800/80">{t("app.withdraw.feeAmount")}</dt>
                        <dd className="font-semibold tabular-nums text-emerald-900">{formatMoney(success.amountCents)}</dd>
                      </div>
                      <div className="flex justify-between gap-4">
                        <dt className="text-emerald-800/80">{t("app.withdraw.colPaidTo")}</dt>
                        <dd className="text-right text-emerald-900">
                          {methodLabel(success.method, methods, t)} · <span className="tabular-nums">{formatPhone(success.account)}</span>
                        </dd>
                      </div>
                    </dl>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSuccess(null)}
                    aria-label={t("common.action.close")}
                    className="-m-1 h-8 w-8 shrink-0 rounded-lg text-emerald-800/70 transition-colors hover:bg-emerald-100 hover:text-emerald-900 flex items-center justify-center"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </div>
            )}
            {error && step === "form" && (
              <div role="alert" className="mb-6 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
            )}
            {rules && !schedule.open && error !== closedNotice ? (
              <p role="status" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-800">
                {closedNotice}
              </p>
            ) : null}
            {scheduleInfo && (
              <p className="mb-5 flex items-start gap-2 text-xs text-metal-500">
                <svg className="mt-0.5 h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6l4 2m6-2a10 10 0 11-20 0 10 10 0 0120 0z" />
                </svg>
                <span>{scheduleInfo}</span>
              </p>
            )}

            <form onSubmit={handleReview} className="space-y-5">
              {step === "form" && (
              <>
              <div>
                <label htmlFor="withdraw-amount" className="label">{t("app.withdraw.amountLabel")}</label>
                <div className="relative">
                  <input
                    id="withdraw-amount"
                    type="number"
                    min="100"
                    step="100"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="input-field pr-16 tabular-nums"
                    placeholder="0"
                    inputMode="numeric"
                    aria-describedby="withdraw-amount-help"
                    required
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-metal-500 text-sm font-medium">FCFA</span>
                </div>
                <p id="withdraw-amount-help" className="mt-1.5 text-xs text-metal-500">
                  {rules
                    ? t("app.withdraw.amountHelpRange", { min: formatMoney(rules.min_cents), max: formatMoney(rules.max_cents) })
                    : t("app.withdraw.amountHelpFallback")}
                </p>
              </div>

              <fieldset>
                <legend className="label">{t("app.withdraw.receiveOn")}</legend>
                {!methodsLoaded ? (
                  <div className="grid grid-cols-2 gap-3" aria-hidden="true">
                    <Bone className="h-[84px] rounded-xl" />
                    <Bone className="h-[84px] rounded-xl" />
                  </div>
                ) : methods.length === 0 ? (
                  <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-800">
                    {t("invest.withdrawCountry.none", { country: countryName(t, country) })}
                  </p>
                ) : (
                  <>
                  <div className={`grid gap-3 ${methods.length >= 3 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2"}`}>
                    {methods.map((m) => {
                      const checked = payoutMethod === m.code;
                      return (
                        <label
                          key={m.code}
                          className={`relative flex flex-col items-center justify-center gap-2 rounded-xl border bg-white px-3 py-4 text-center cursor-pointer transition-colors focus-within:ring-4 focus-within:ring-emerald-600/15 ${
                            checked ? "border-emerald-600 bg-emerald-50/40 ring-1 ring-emerald-600" : "border-metal-200 hover:border-metal-300 hover:bg-metal-50"
                          }`}
                        >
                          <input
                            type="radio"
                            name="payout-method"
                            value={m.code}
                            checked={checked}
                            onChange={() => setPayoutMethod(m.code)}
                            className="sr-only"
                          />
                          {checked && (
                            <span aria-hidden="true" className="absolute right-2 top-2 w-4 h-4 rounded-full bg-emerald-700 text-white flex items-center justify-center">
                              <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                              </svg>
                            </span>
                          )}
                          <PaymentLogo method={m.code as PaymentMethodCode} operator={m.operator} className="h-8 w-auto" />
                          <span className={`text-sm font-medium ${checked ? "text-emerald-800" : "text-metal-700"}`}>
                            {methodLabel(m.code, methods, t)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-xs text-metal-500">
                    {t("invest.withdrawCountry.availableIn", { country: countryName(t, country) })}
                  </p>
                  </>
                )}
              </fieldset>

              <div>
                <label htmlFor="withdraw-number" className="label">{t("app.withdraw.numberLabel")}</label>
                <div className="flex rounded-xl border border-metal-200 bg-white shadow-sm shadow-metal-900/5 focus-within:border-emerald-600 focus-within:ring-4 focus-within:ring-emerald-600/15 transition">
                  <span className="flex items-center px-3.5 border-r border-metal-200 text-sm font-medium text-metal-600 tabular-nums select-none">
                    +{country.dial}
                  </span>
                  <input
                    id="withdraw-number"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    value={payoutNumber}
                    onChange={(e) => setPayoutNumber(e.target.value)}
                    className="min-w-0 flex-1 rounded-r-xl bg-transparent px-4 py-3 text-metal-900 placeholder:text-metal-400 tabular-nums focus:outline-none"
                    placeholder={country.iso === "CM" ? "6 90 12 34 56" : t("app.withdraw.numberPlaceholder")}
                    aria-describedby="withdraw-number-help"
                    required
                  />
                </div>
                <p id="withdraw-number-help" className="mt-1.5 text-xs text-metal-500">
                  {t("app.withdraw.numberHelp", { method: methodLabel(payoutMethod, methods, t) })}
                </p>
              </div>

              <div>
                <label htmlFor="withdraw-promo" className="label">
                  {t("common.field.promoCode")} <span className="font-normal text-metal-500">({t("common.field.optional")})</span>
                </label>
                <input
                  id="withdraw-promo"
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  className="input-field uppercase"
                  placeholder={t("app.withdraw.promoPlaceholder")}
                  autoComplete="off"
                  aria-describedby="withdraw-promo-help"
                />
                <p id="withdraw-promo-help" className="mt-1.5 text-xs text-metal-500">{t("app.withdraw.promoHelp")}</p>
              </div>

              {/* Fee breakdown */}
              {cents > 0 && rules && (
                <div className="bg-metal-50 border border-metal-100 rounded-xl p-4 space-y-2.5 text-sm">
                  <div className="flex justify-between gap-4">
                    <span className="text-metal-500">{t("app.withdraw.feeAmount")}</span>
                    <span className="text-metal-900 tabular-nums">{formatMoney(cents)}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-metal-500">{t("app.withdraw.feeLine", { rate: bpsToPercent(rules.fee_bps), flat: formatMoney(rules.flat_fee_cents) })}</span>
                    <span className="text-red-700 tabular-nums whitespace-nowrap">-{formatMoney(feeCents)}</span>
                  </div>
                  <div className="flex justify-between gap-4 pt-2.5 border-t border-metal-200">
                    <span className="text-metal-800 font-medium">{t("common.money.youReceive")}</span>
                    <span className="text-emerald-700 font-semibold tabular-nums">{formatMoney(netCents)}</span>
                  </div>
                </div>
              )}

              {rules?.conditions_text && (
                <label className="flex items-start gap-3 cursor-pointer rounded-xl border border-metal-100 p-3.5 hover:bg-metal-50 transition-colors">
                  <input
                    type="checkbox"
                    checked={accepted}
                    onChange={(e) => setAccepted(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-emerald-700"
                  />
                  <span className="text-xs text-metal-600 leading-relaxed">{rules.conditions_text}</span>
                </label>
              )}

              <button type="submit" disabled={methods.length === 0 || !schedule.open} className="btn-primary w-full">
                {t("app.withdraw.submit")}
              </button>
              </>
              )}

              {step === "confirm" && (
                <div className="animate-nx-rise">
                  <h2 className="text-base font-semibold text-metal-900">{t("invest.withdrawConfirm.title")}</h2>
                  <div className="mt-4 divide-y divide-metal-100 rounded-xl border border-metal-100 bg-metal-50 px-4">
                    <div className="flex justify-between gap-4 py-3 text-sm">
                      <span className="text-metal-500">{t("app.withdraw.feeAmount")}</span>
                      <span className="font-semibold tabular-nums text-metal-900">{formatMoney(cents)}</span>
                    </div>
                    <div className="flex justify-between gap-4 py-3 text-sm">
                      <span className="text-metal-500">{t("app.withdraw.feeLine", { rate: bpsToPercent(rules?.fee_bps ?? 0), flat: formatMoney(rules?.flat_fee_cents ?? 0) })}</span>
                      <span className="whitespace-nowrap tabular-nums text-red-700">-{formatMoney(feeCents)}</span>
                    </div>
                    <div className="flex justify-between gap-4 py-3 text-sm">
                      <span className="font-medium text-metal-800">{t("common.money.youReceive")}</span>
                      <span className="font-semibold tabular-nums text-emerald-700">{formatMoney(netCents)}</span>
                    </div>
                    <div className="flex justify-between gap-4 py-3 text-sm">
                      <span className="text-metal-500">{t("app.withdraw.colPaidTo")}</span>
                      <span className="inline-flex items-center gap-2 text-right">
                        <PaymentLogo method={payoutMethod as PaymentMethodCode} operator={selectedMethod?.operator} className="h-5 w-auto" />
                        <span className="text-metal-800">
                          {methodLabel(payoutMethod, methods, t)} ·{" "}
                          <span className="tabular-nums">
                            {payoutCheck.ok ? formatPhone(payoutCheck.e164) : `+${country.dial} ${payoutNumber}`}
                          </span>
                        </span>
                      </span>
                    </div>
                    {promoCode.trim() !== "" && (
                      <div className="flex justify-between gap-4 py-3 text-sm">
                        <span className="text-metal-500">{t("common.field.promoCode")}</span>
                        <span className="font-mono text-metal-800 uppercase">{promoCode}</span>
                      </div>
                    )}
                  </div>

                  {error && (
                    <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">{error}</div>
                  )}

                  <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row">
                    <button type="button" onClick={handleEdit} disabled={loading} className="btn-secondary w-full sm:flex-1">
                      {t("invest.withdrawConfirm.edit")}
                    </button>
                    <button type="button" onClick={handleConfirm} disabled={loading || !schedule.open} className="btn-primary w-full sm:flex-1">
                      {loading ? t("app.withdraw.submitting") : t("invest.withdrawConfirm.confirm")}
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>

        <div className="lg:col-span-3">
          <h2 className="text-sm font-semibold text-metal-900 mb-4">{t("app.withdraw.historyTitle")}</h2>
          {!dataLoaded ? (
            <HistorySkeleton />
          ) : withdrawals.length === 0 ? (
            <div className="card text-center py-12 animate-nx-rise">
              <div className="mx-auto mb-4 w-12 h-12 rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/10 flex items-center justify-center">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
                </svg>
              </div>
              <p className="text-sm font-semibold text-metal-900">{t("app.withdraw.historyEmptyTitle")}</p>
              <p className="text-sm text-metal-500 mt-1 max-w-sm mx-auto">{t("app.withdraw.historyEmptyBody")}</p>
            </div>
          ) : (
            <div className="card !p-0 table-container">
              <table>
                <thead>
                  <tr>
                    <th>{t("app.withdraw.colDate")}</th>
                    <th>{t("app.withdraw.colAmount")}</th>
                    <th>{t("app.withdraw.colFee")}</th>
                    <th>{t("app.withdraw.colNet")}</th>
                    <th>{t("app.withdraw.colPaidTo")}</th>
                    <th>{t("app.withdraw.colStatus")}</th>
                  </tr>
                </thead>
                <tbody>
                  {withdrawals.map((w, i: number) => (
                    <tr key={w.id} className="nx-stagger-fade" style={rowStyle(i)}>
                      <td className="whitespace-nowrap">{formatDateTime(w.created_at)}</td>
                      <td className="font-semibold text-metal-900 whitespace-nowrap tabular-nums">{formatMoney(w.amount_cents)}</td>
                      <td className="text-red-700 whitespace-nowrap tabular-nums">{formatMoney(w.fee_cents)}</td>
                      <td className="text-emerald-700 font-semibold whitespace-nowrap tabular-nums">{formatMoney(w.net_cents)}</td>
                      <td className="whitespace-nowrap">
                        {w.payout_method ? (
                          <span className="inline-flex items-center gap-2">
                            <PaymentLogo method={w.payout_method as PaymentMethodCode} className="h-5 w-auto" />
                            <span>
                              <span className="block text-metal-800">{methodLabel(String(w.payout_method), methods, t)}</span>
                              {w.payout_account && (
                                <span className="block text-xs text-metal-500 tabular-nums">{formatPhone(w.payout_account)}</span>
                              )}
                            </span>
                          </span>
                        ) : (
                          <span className="text-metal-500">—</span>
                        )}
                      </td>
                      <td><span className={statusColor(w.status)}>{statusLabel(t, String(w.status || ""))}</span></td>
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
