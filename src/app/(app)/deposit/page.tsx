"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { formatDateTime, formatMoney } from "@/lib/utils";
import { COUNTRIES, DEFAULT_COUNTRY, formatPhone, toE164, type Country } from "@/lib/phone";
import { fillUssdTemplate, isValidUssdTemplate, nationalDigits, ussdTelHref } from "@/lib/ussd";
import PaymentLogo, { paymentMethodName, resolveOperator } from "@/components/brand/PaymentLogo";
import { useT } from "@/i18n/LanguageProvider";
import ClaimPayment from "@/components/payments/ClaimPayment";
import { PhoneField } from "@/app/(auth)/_components/fields";

/*
 * Deposits, without a payment company in the loop.
 *
 *   1. The customer picks an operator and an amount and presses Continue. That
 *      opens a deposit request (sms_open_deposit_request).
 *   2. They send Mobile Money to the merchant number, ideally with one tap on a
 *      prefilled USSD code, FROM THE PHONE NUMBER ON THEIR ACCOUNT (or from a
 *      payer number they entered in step 1, which only matches an exact amount).
 *   3. The operator's SMS reaches the owner's phone, is forwarded to /api/sms,
 *      and the server credits the open request automatically. This page polls
 *      the request row and shows the result.
 *
 * Paid from another number, or no phone on the account: the customer enters
 * the transaction ID from their SMS (ClaimPayment). The amount credited always
 * comes from the operator's SMS, never from this page.
 *
 * There is deliberately no "submit a deposit request for admin approval" form
 * any more: with automatic crediting, a manual request plus an admin approval
 * could credit the same payment twice.
 */

/** Smallest deposit, in whole francs. */
const MIN_DEPOSIT_FRANCS = 500;
const POLL_INTERVAL_MS = 5000;
/** Stop watching after this long. The request itself stays open for 24 h on the server. */
const POLL_WINDOW_MS = 10 * 60 * 1000;
/** After this long without a payment, point to the transaction-ID check. */
const SLOW_HINT_AFTER_MS = 60 * 1000;
/** Reopen a request on page load if it was created this recently (e.g. the tab was killed while paying). */
const RESUME_WINDOW_MS = 30 * 60 * 1000;
/** Country whose methods are shown when the profile has none (accounts made without a phone). */
const FALLBACK_COUNTRY_ISO = "CM";
/** Ledger entry type written by approve_deposit (0002) and the SMS credit path (0004). */
const DEPOSIT_ENTRY_TYPES: string[] = ["deposit"];
const HISTORY_LIMIT = 20;

interface PaymentMethod {
  code: string;
  label: string | null;
  account_number: string | null;
  account_name: string | null;
  instructions: string | null;
  // Added by migration 0006; undefined until it has run.
  ussd_template?: string | null;
  // Network and country of the method (0001 / 0010).
  operator?: string | null;
  country_iso?: string | null;
}

/**
 * Methods this customer can pay with: deposits on (filtered in the query), a
 * merchant number set, a mobile-money operator (only those are credited from
 * the operator SMS, 0004), and the customer's own country.
 */
function depositMethodsFor(rows: PaymentMethod[], countryIso: string): PaymentMethod[] {
  return rows.filter((m: PaymentMethod) => {
    const operator = resolveOperator(m.code, m.operator);
    return (
      operator !== null &&
      operator !== "bank" &&
      (m.account_number ?? "").trim() !== "" &&
      (m.country_iso ?? FALLBACK_COUNTRY_ISO) === countryIso
    );
  });
}

interface OpenRequest {
  id: string;
  expiresAt: string | null;
}

interface OpenRequestRow {
  id: string;
  provider: string;
  amount_cents: number | string;
  created_at: string;
  expires_at: string | null;
  payer_msisdn?: string | null;
}

interface LedgerRow {
  id: number;
  amount_cents: number | string;
  created_at: string;
  ref_type: string | null;
  ref_id: string | null;
}

interface DepositCredit {
  id: number;
  amountCents: number;
  createdAt: string;
  method: string | null;
}

/** Why the customer has to use the transaction ID instead of automatic matching. */
type ManualReason = "no_phone" | "unavailable" | "payer_claim";

type Phase =
  | { kind: "form" }
  | {
      kind: "pay";
      methodCode: string;
      amountFrancs: number;
      /** null = no request could be opened; the transaction ID is the main path. */
      request: OpenRequest | null;
      manualReason: ManualReason | null;
      /** E.164 number the customer said they will pay from, when it is not their registered one. */
      payerMsisdn: string | null;
    };

type Watch =
  | { kind: "off" }
  | { kind: "watching"; startedAt: number }
  | { kind: "slow" }
  | { kind: "received"; amountCents: number | null }
  | { kind: "closed" };

type FormError =
  | "method"
  | "amount"
  | "payer_invalid"
  | "frozen"
  | "rate_limited"
  | "forbidden"
  | "sign_in"
  | "generic"
  | "network";

type OpenResult =
  /** creditedCents is set when the payment had already arrived and the request was fulfilled at once. */
  | { kind: "opened"; request: OpenRequest; fulfilled: boolean; creditedCents: number | null }
  | { kind: "manual"; reason: ManualReason }
  | { kind: "error"; code: FormError };

function methodLabel(code: string, methods: PaymentMethod[]): string {
  const found = methods.find((m: PaymentMethod) => m.code === code);
  if (found?.label) return found.label;
  return paymentMethodName(code, found?.operator);
}

/** The method's operator, from the loaded row when there is one. */
function methodOperator(code: string, methods: PaymentMethod[]): string | null {
  return methods.find((m: PaymentMethod) => m.code === code)?.operator ?? null;
}

/** Whole francs typed by the user, or null if it is not a plain whole number. */
function parseFrancs(value: string): number | null {
  if (!/^\d{1,9}$/.test(value)) return null;
  return parseInt(value, 10);
}

/** Maps an error raised by sms_open_deposit_request to what the page should do. */
function classifyOpenError(error: { message?: string; code?: string }): OpenResult {
  const message = (error.message || "").toLowerCase();
  if (message.includes("invalid payer number")) return { kind: "error", code: "payer_invalid" };
  if (message.includes("need the transaction id")) return { kind: "manual", reason: "payer_claim" };
  if (message.includes("phone number")) return { kind: "manual", reason: "no_phone" };
  // The function is not deployed yet: keep deposits possible through the transaction ID.
  if (error.code === "PGRST202" || error.code === "42883" || message.includes("could not find the function")) {
    return { kind: "manual", reason: "unavailable" };
  }
  if (message.includes("frozen")) return { kind: "error", code: "frozen" };
  if (message.includes("too many")) return { kind: "error", code: "rate_limited" };
  if (message.includes("not authorized")) return { kind: "error", code: "forbidden" };
  return { kind: "error", code: "generic" };
}

/** Scrolls to the transaction-ID field and focuses it (opens the keyboard on phones). */
function focusClaimInput() {
  const input = document.getElementById("claim-transaction-id");
  if (!(input instanceof HTMLInputElement)) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  input.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
  input.focus({ preventScroll: true });
}

function StepBadge({ n }: { n: number }) {
  return (
    <span
      aria-hidden="true"
      className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-sm font-semibold text-white"
    >
      {n}
    </span>
  );
}

function Notice({ tone, children }: { tone: "info" | "warn" | "ok"; children: ReactNode }) {
  const styles = {
    info: "border-metal-200 bg-metal-50 text-metal-700",
    warn: "border-amber-200 bg-amber-50 text-amber-900",
    ok: "border-emerald-200 bg-emerald-50 text-emerald-900",
  }[tone];
  return <p className={`rounded-xl border px-3.5 py-3 text-sm leading-relaxed ${styles}`}>{children}</p>;
}

/** Copy-to-clipboard button with a 44 px touch target. */
function CopyButton({ value, label }: { value: string; label: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable (e.g. insecure context): the value stays selectable.
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/20 ${
        copied
          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
          : "border-metal-200 bg-white text-metal-700 hover:border-metal-300 hover:text-metal-900"
      }`}
      aria-label={copied ? t("payments.pay.copiedAria", { label }) : t("payments.pay.copyAria", { label })}
    >
      {copied ? (
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
        </svg>
      ) : (
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 01-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 011.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 00-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 01-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 00-3.375-3.375h-1.5a1.125 1.125 0 01-1.125-1.125v-1.5a3.375 3.375 0 00-3.375-3.375H9.75" />
        </svg>
      )}
      {copied ? t("common.action.copied") : t("common.action.copy")}
    </button>
  );
}

/** Step 2: where to send the money, with a one-tap USSD link when the owner has set one. */
function PayCard({
  method,
  methods,
  amountFrancs,
  phone,
  payerMsisdn,
  manualReason,
  onTapToPay,
  onChange,
}: {
  method: PaymentMethod;
  methods: PaymentMethod[];
  amountFrancs: number;
  phone: string | null;
  payerMsisdn: string | null;
  /** null = a deposit request is open and the payment will be matched automatically. */
  manualReason: ManualReason | null;
  onTapToPay: () => void;
  onChange: () => void;
}) {
  const t = useT();
  const name = methodLabel(method.code, methods);
  const amountText = formatMoney(amountFrancs * 100);
  const accountNumber = (method.account_number ?? "").trim();
  const merchantDigits = nationalDigits(accountNumber);
  const template = (method.ussd_template ?? "").trim();
  const ussdCode =
    template !== "" && isValidUssdTemplate(template) && merchantDigits !== ""
      ? fillUssdTemplate(template, merchantDigits, amountFrancs)
      : null;
  const instructions = (method.instructions ?? "").trim();

  return (
    <section aria-labelledby="pay-title" className="l-card p-5 sm:p-6 animate-nx-rise">
      <div className="flex items-start gap-3">
        <StepBadge n={2} />
        <div className="min-w-0 flex-1">
          <h2 id="pay-title" className="text-lg font-semibold text-metal-900">
            <span className="sr-only">{t("payments.pay.stepLabel", { n: 2 })} </span>
            {t("payments.pay.sendTitle")}
          </h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-metal-600">
            <PaymentLogo method={method.code} operator={method.operator} className="h-6 w-auto" />
            <span className="font-medium tabular-nums text-metal-800">{amountText}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onChange}
          className="-mr-2 -mt-1.5 inline-flex min-h-11 shrink-0 items-center rounded-xl px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/20"
        >
          {t("payments.pay.change")}
        </button>
      </div>

      <div className="mt-5 rounded-xl border border-metal-100 bg-metal-50 p-4">
        <div className="text-xs font-medium text-metal-500">{t("payments.pay.merchantNumber")}</div>
        <div className="mt-1 flex items-center justify-between gap-3">
          <span className="min-w-0 select-all break-all text-2xl font-semibold tracking-tight text-metal-900 tabular-nums">
            {accountNumber}
          </span>
          <CopyButton value={merchantDigits || accountNumber} label={t("payments.pay.copyNumberLabel")} />
        </div>
        {method.account_name && (
          <div className="mt-1 text-sm text-metal-600">{t("payments.pay.accountName", { name: method.account_name })}</div>
        )}
        <div className="mt-4 border-t border-metal-200/70 pt-4">
          <div className="text-xs font-medium text-metal-500">{t("payments.pay.amount")}</div>
          <div className="mt-1 text-2xl font-semibold tracking-tight text-metal-900 tabular-nums">{amountText}</div>
        </div>
      </div>

      {ussdCode ? (
        <div className="mt-5">
          <a href={ussdTelHref(ussdCode)} onClick={onTapToPay} className="l-btn-primary min-h-12 w-full text-base">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" />
            </svg>
            {t("payments.pay.tapToPay")}
          </a>
          <p className="mt-2 text-xs leading-relaxed text-metal-500">{t("payments.pay.tapToPayHelp")}</p>

          <div className="mt-4 rounded-xl border border-metal-200 bg-white p-3.5">
            <div className="text-xs font-medium text-metal-500">{t("payments.pay.codeLabel")}</div>
            <div className="mt-1 flex items-center justify-between gap-3">
              <span className="min-w-0 select-all break-all font-mono text-sm font-semibold text-metal-900">{ussdCode}</span>
              <CopyButton value={ussdCode} label={t("payments.pay.copyCodeLabel")} />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-metal-500">{t("payments.pay.iphoneHint")}</p>
          </div>
        </div>
      ) : (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-metal-900">{t("payments.pay.stepsTitle")}</h3>
          <ol className="mt-2 space-y-2.5 text-sm text-metal-700">
            {[
              t("payments.pay.howStep1", { method: name }),
              t("payments.pay.howStep2"),
              t("payments.pay.howStep3", { amount: amountText }),
            ].map((text: string, index: number) => (
              <li key={index} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-metal-100 text-xs font-semibold text-metal-700"
                >
                  {index + 1}
                </span>
                <span className="pt-0.5">{text}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="mt-5 space-y-3">
        {manualReason === null && payerMsisdn ? (
          // Another number only matches an exact amount, so this one note says both.
          <Notice tone="warn">
            {t("payments.pay.payerNote", { amount: amountText, number: formatPhone(payerMsisdn) })}
          </Notice>
        ) : (
          <Notice tone="warn">{t("payments.pay.exactAmount", { amount: amountText })}</Notice>
        )}
        {manualReason === null ? (
          !payerMsisdn && (
            <Notice tone="ok">
              {phone ? t("payments.pay.autoMatch", { phone: formatPhone(phone) }) : t("payments.pay.autoMatchNoNumber")}
            </Notice>
          )
        ) : (
          <Notice tone="info">
            {manualReason === "no_phone"
              ? t("payments.pay.manualNoPhone")
              : manualReason === "payer_claim"
                ? t("payments.pay.manualPayerClaim")
                : t("payments.pay.manualUnavailable")}
          </Notice>
        )}
        {instructions !== "" && (
          <p className="whitespace-pre-line text-xs leading-relaxed text-metal-600">{instructions}</p>
        )}
      </div>

      {manualReason !== null && (
        <button type="button" onClick={focusClaimInput} className="l-btn-ghost mt-5 min-h-12 w-full">
          {t("payments.pay.paidManual")}
        </button>
      )}
    </section>
  );
}

/** Live status of the open deposit request. */
function WatchCard({
  watch,
  slowHint,
  onCheckAgain,
  onRestart,
}: {
  watch: Watch;
  slowHint: boolean;
  onCheckAgain: () => void;
  onRestart: () => void;
}) {
  const t = useT();

  if (watch.kind === "watching") {
    return (
      <div role="status" className="l-card p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="relative mt-1.5 flex h-3 w-3 shrink-0" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-500 animate-nx-pulse-ring motion-reduce:hidden" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-600" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-metal-900">{t("payments.pay.waitingTitle")}</h2>
            <p className="mt-1 text-sm leading-relaxed text-metal-600">{t("payments.pay.waitingBody")}</p>
          </div>
        </div>
        {slowHint && (
          <div className="mt-4 rounded-xl border border-metal-200 bg-metal-50 px-3.5 py-3 text-sm text-metal-700 animate-nx-fade">
            <p className="leading-relaxed">{t("payments.pay.slowHint")}</p>
            <button
              type="button"
              onClick={focusClaimInput}
              className="mt-1 inline-flex min-h-11 items-center font-semibold text-emerald-800 underline underline-offset-2 hover:text-emerald-900"
            >
              {t("payments.pay.useTransactionId")}
            </button>
          </div>
        )}
      </div>
    );
  }

  if (watch.kind === "slow") {
    return (
      <div role="status" className="l-card p-5 sm:p-6">
        <h2 className="text-base font-semibold text-metal-900">{t("payments.pay.slowTitle")}</h2>
        <p className="mt-1 text-sm leading-relaxed text-metal-600">{t("payments.pay.slowBody")}</p>
        <button type="button" onClick={onCheckAgain} className="l-btn-ghost mt-4 min-h-12 w-full">
          {t("payments.pay.checkAgain")}
        </button>
      </div>
    );
  }

  if (watch.kind === "closed") {
    return (
      <div role="status" className="l-card p-5 sm:p-6">
        <h2 className="text-base font-semibold text-metal-900">{t("payments.pay.closedTitle")}</h2>
        <p className="mt-1 text-sm leading-relaxed text-metal-600">{t("payments.pay.closedBody")}</p>
        <button type="button" onClick={onRestart} className="l-btn-ghost mt-4 min-h-12 w-full">
          {t("payments.pay.startAgain")}
        </button>
      </div>
    );
  }

  if (watch.kind === "received") {
    return (
      <div role="status" className="l-card p-6 text-center animate-nx-rise">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 ring-8 ring-emerald-50/60">
          <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M4.5 12.75l6 6 9-13.5"
              pathLength={1}
              strokeDasharray={1}
              strokeDashoffset={1}
              style={{ animation: "nx-draw 0.7s cubic-bezier(0.22, 1, 0.36, 1) 0.2s forwards" }}
            />
          </svg>
        </span>
        <h2 className="mt-4 text-lg font-semibold text-metal-900 tabular-nums">
          {watch.amountCents !== null
            ? t("payments.pay.receivedTitle", { amount: formatMoney(watch.amountCents) })
            : t("payments.pay.receivedNoAmount")}
        </h2>
        <p className="mt-1 text-sm text-metal-600">{t("payments.pay.receivedBody")}</p>
        <button type="button" onClick={onRestart} className="l-btn-ghost mt-5 min-h-12 w-full">
          {t("payments.pay.another")}
        </button>
      </div>
    );
  }

  return null;
}

export default function DepositPage() {
  const t = useT();
  const router = useRouter();

  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [methodsLoaded, setMethodsLoaded] = useState(false);
  const [method, setMethod] = useState("");
  const [amount, setAmount] = useState("");
  const [phone, setPhone] = useState<string | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  // "Paying from another number?" (always shown when the account has no phone).
  const [otherNumber, setOtherNumber] = useState(false);
  const [payerCountry, setPayerCountry] = useState<Country>(DEFAULT_COUNTRY);
  const [payerNumber, setPayerNumber] = useState("");
  const noProfilePhone = profileLoaded && !phone;
  const payerFieldShown = otherNumber || noProfilePhone;

  const [phase, setPhase] = useState<Phase>({ kind: "form" });
  const [watch, setWatch] = useState<Watch>({ kind: "off" });
  const [slowHint, setSlowHint] = useState(false);
  const [opening, setOpening] = useState(false);
  const [formError, setFormError] = useState<FormError | null>(null);

  const [history, setHistory] = useState<DepositCredit[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  const userIdRef = useRef<string | null>(null);
  const phaseRef = useRef<Phase>(phase);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  async function loadHistory(userId: string): Promise<void> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("ledger_entries")
      .select("id, amount_cents, created_at, ref_type, ref_id")
      .eq("user_id", userId)
      .in("entry_type", DEPOSIT_ENTRY_TYPES)
      .order("created_at", { ascending: false })
      .limit(HISTORY_LIMIT);
    if (error) {
      setHistoryLoaded(true);
      return;
    }
    const rows: LedgerRow[] = (data as LedgerRow[] | null) ?? [];

    // The operator for each credit lives on the deposits row the ledger entry points to.
    const depositIds = rows
      .filter((r: LedgerRow) => r.ref_type === "deposits" && !!r.ref_id)
      .map((r: LedgerRow) => r.ref_id as string);
    const methodById: Record<string, string> = {};
    if (depositIds.length > 0) {
      const { data: deposits } = await supabase.from("deposits").select("id, method").in("id", depositIds);
      for (const d of (deposits as { id: string; method: string }[] | null) ?? []) methodById[d.id] = d.method;
    }

    setHistory(
      rows.map((r: LedgerRow) => ({
        id: r.id,
        amountCents: Number(r.amount_cents),
        createdAt: r.created_at,
        method: r.ref_type === "deposits" && r.ref_id ? methodById[r.ref_id] ?? null : null,
      }))
    );
    setHistoryLoaded(true);
  }

  // Initial load: methods, profile phone, history, and a request left open by a reload.
  useEffect(() => {
    let active = true;

    async function init() {
      const supabase = createClient();
      const [methodsRes, userRes] = await Promise.all([
        supabase.from("payment_methods").select("*").eq("deposits_enabled", true).order("sort_order"),
        supabase.auth.getUser(),
      ]);
      if (!active) return;

      const allMethods: PaymentMethod[] = (methodsRes.data as PaymentMethod[] | null) ?? [];
      // Only the customer's country's methods, so the country must be known first.
      const showMethods = (countryIso: string): PaymentMethod[] => {
        const list = depositMethodsFor(allMethods, countryIso);
        setMethods(list);
        setMethod((prev: string) => (list.some((m: PaymentMethod) => m.code === prev) ? prev : list[0]?.code ?? ""));
        setMethodsLoaded(true);
        return list;
      };

      const user = userRes.data.user;
      if (!user) {
        showMethods(FALLBACK_COUNTRY_ISO);
        setProfileLoaded(true);
        setHistoryLoaded(true);
        return;
      }
      userIdRef.current = user.id;

      const [profileRes, requestRes] = await Promise.all([
        // "*" rather than naming country_iso, so a database without 0010 still loads the phone.
        supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
        supabase
          .from("sms_deposit_requests")
          .select("*")
          .eq("user_id", user.id)
          .eq("status", "open")
          .order("created_at", { ascending: false })
          .limit(1),
        loadHistory(user.id),
      ]);
      if (!active) return;

      const profile = profileRes.data as { phone?: string | null; country_iso?: string | null } | null;
      const profilePhone = profile?.phone ?? null;
      const countryIso = profile?.country_iso || FALLBACK_COUNTRY_ISO;
      const list = showMethods(countryIso);
      // A payer number most likely comes from the same country.
      const homeCountry = COUNTRIES.find((c: Country) => c.iso === countryIso);
      if (homeCountry) setPayerCountry(homeCountry);
      setPhone(profilePhone && profilePhone.trim() !== "" ? profilePhone : null);
      setProfileLoaded(true);

      // Phones often kill the tab while the customer is in the dialler: pick the request back up.
      const open = requestRes.error ? undefined : ((requestRes.data as OpenRequestRow[] | null) ?? [])[0];
      if (!open || !list.some((m: PaymentMethod) => m.code === open.provider)) return;
      const now = Date.now();
      const recent = now - Date.parse(open.created_at) < RESUME_WINDOW_MS;
      const notExpired = !open.expires_at || Date.parse(open.expires_at) > now;
      if (!recent || !notExpired) return;

      // Never override a choice the customer already made while this was loading.
      if (phaseRef.current.kind !== "form") return;
      const francs = Math.round(Number(open.amount_cents) / 100);
      setMethod(open.provider);
      setAmount(String(francs));
      setPhase({
        kind: "pay",
        methodCode: open.provider,
        amountFrancs: francs,
        request: { id: open.id, expiresAt: open.expires_at },
        manualReason: null,
        payerMsisdn: open.payer_msisdn ?? null,
      });
      setSlowHint(false);
      setWatch({ kind: "watching", startedAt: Date.now() });
    }

    void init();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll the open request every 5 s (and right away when the customer comes back
  // from the dialler) until it is fulfilled, closed, or the 10-minute window ends.
  useEffect(() => {
    if (phase.kind !== "pay" || !phase.request || watch.kind !== "watching") return;
    const requestId = phase.request.id;
    const startedAt = watch.startedAt;
    let cancelled = false;
    let busy = false;

    async function check() {
      if (cancelled || busy) return;
      busy = true;
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from("sms_deposit_requests")
          .select("status, credited_amount_cents")
          .eq("id", requestId)
          .maybeSingle();
        if (cancelled) return;

        if (!error && data) {
          const row = data as { status: string; credited_amount_cents: number | string | null };
          if (row.status === "fulfilled") {
            const credited =
              row.credited_amount_cents === null || row.credited_amount_cents === undefined
                ? null
                : Number(row.credited_amount_cents);
            setWatch({ kind: "received", amountCents: credited });
            router.refresh();
            if (userIdRef.current) void loadHistory(userIdRef.current);
            return;
          }
          if (row.status === "expired") {
            setWatch({ kind: "closed" });
            return;
          }
        }

        const elapsed = Date.now() - startedAt;
        if (elapsed >= POLL_WINDOW_MS) setWatch({ kind: "slow" });
        else if (elapsed >= SLOW_HINT_AFTER_MS) setSlowHint(true);
      } finally {
        busy = false;
      }
    }

    const timer = window.setInterval(() => {
      void check();
    }, POLL_INTERVAL_MS);
    function onVisible() {
      if (document.visibilityState === "visible") void check();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, watch, router]);

  function startWatching() {
    setSlowHint(false);
    setWatch({ kind: "watching", startedAt: Date.now() });
  }

  async function openRequest(provider: string, amountCents: number, payerMsisdn: string | null): Promise<OpenResult> {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { kind: "error", code: "sign_in" };
    userIdRef.current = user.id;

    const args: Record<string, string | number> = {
      p_user_id: user.id,
      p_provider: provider,
      p_amount_cents: amountCents,
    };
    // Only sent when used: the parameter defaults to null on the server.
    if (payerMsisdn) args.p_payer_msisdn = payerMsisdn;

    const { data, error } = await supabase.rpc("sms_open_deposit_request", args);
    if (error) return classifyOpenError(error);

    const result = (data ?? {}) as {
      request_id?: string;
      status?: string;
      expires_at?: string | null;
      credited_amount_cents?: number | string | null;
    };
    if (!result.request_id) return { kind: "error", code: "generic" };
    const credited =
      result.credited_amount_cents === null || result.credited_amount_cents === undefined
        ? null
        : Number(result.credited_amount_cents);
    return {
      kind: "opened",
      request: { id: result.request_id, expiresAt: result.expires_at ?? null },
      fulfilled: result.status === "fulfilled",
      creditedCents: credited,
    };
  }

  async function handleContinue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const selected = methods.find((m: PaymentMethod) => m.code === method);
    if (!selected) {
      setFormError("method");
      return;
    }
    const francs = parseFrancs(amount);
    if (francs === null || francs < MIN_DEPOSIT_FRANCS) {
      setFormError("amount");
      return;
    }

    // Optional payer number. With a phone on the account it is opt-in and, once
    // opened, required; without one it is optional (empty = transaction ID path).
    let payerMsisdn: string | null = null;
    if (payerFieldShown) {
      if (payerNumber.trim() !== "") {
        payerMsisdn = toE164(payerCountry.dial, payerNumber);
        if (!payerMsisdn) {
          setFormError("payer_invalid");
          return;
        }
      } else if (otherNumber && phone) {
        setFormError("payer_invalid");
        return;
      }
    }
    if (payerMsisdn && phone && payerMsisdn === phone) payerMsisdn = null;

    const toManual = (reason: ManualReason) => {
      setWatch({ kind: "off" });
      setPhase({
        kind: "pay",
        methodCode: selected.code,
        amountFrancs: francs,
        request: null,
        manualReason: reason,
        payerMsisdn: null,
      });
    };

    // No phone on the account and no payer number: nothing to match automatically.
    if (profileLoaded && !phone && !payerMsisdn) {
      toManual("no_phone");
      return;
    }

    setOpening(true);
    let result: OpenResult;
    try {
      result = await openRequest(selected.code, francs * 100, payerMsisdn);
    } catch {
      result = { kind: "error", code: "network" };
    }
    setOpening(false);

    if (result.kind === "error") {
      setFormError(result.code);
      return;
    }
    if (result.kind === "manual") {
      if (result.reason === "no_phone") setPhone(null);
      toManual(result.reason);
      return;
    }

    setPhase({
      kind: "pay",
      methodCode: selected.code,
      amountFrancs: francs,
      request: result.request,
      manualReason: null,
      payerMsisdn,
    });
    if (result.fulfilled) {
      // They paid before opening the request: it was matched and credited at once.
      setSlowHint(false);
      setWatch({ kind: "received", amountCents: result.creditedCents });
      router.refresh();
      if (userIdRef.current) void loadHistory(userIdRef.current);
      return;
    }
    startWatching();
  }

  function backToForm() {
    setWatch({ kind: "off" });
    setSlowHint(false);
    setPhase({ kind: "form" });
  }

  function startOver() {
    setAmount("");
    backToForm();
  }

  function handleClaimCredited() {
    router.refresh();
    if (userIdRef.current) void loadHistory(userIdRef.current);
  }

  const minText = formatMoney(MIN_DEPOSIT_FRANCS * 100);
  const payMethod = phase.kind === "pay" ? methods.find((m: PaymentMethod) => m.code === phase.methodCode) ?? null : null;
  const autoMode = phase.kind === "pay" && phase.request !== null;
  const hidePayCard = watch.kind === "received" || watch.kind === "closed";
  // The transaction ID is the main path (numbered step 3) when nothing can be matched automatically.
  const claimIsMainPath = phase.kind === "pay" && phase.request === null;

  return (
    <div>
      <div className="page-header">
        <h1>{t("payments.pay.title")}</h1>
        <p>{t("payments.pay.subtitle")}</p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-2">
          {phase.kind === "form" && (
            <form onSubmit={handleContinue} noValidate className="l-card p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <StepBadge n={1} />
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-metal-900">
                    <span className="sr-only">{t("payments.pay.stepLabel", { n: 1 })} </span>
                    {t("payments.pay.chooseTitle")}
                  </h2>
                  <p className="mt-1 text-sm text-metal-600">{t("payments.pay.chooseIntro")}</p>
                </div>
              </div>

              {formError && formError !== "payer_invalid" && (
                <div role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  {t(`payments.pay.errors.${formError}`, { min: minText })}
                </div>
              )}

              <fieldset className="mt-5">
                <legend className="l-label">{t("payments.pay.operatorLegend")}</legend>
                {!methodsLoaded ? (
                  <div className="grid grid-cols-2 gap-3" aria-hidden="true">
                    <div className="h-21 animate-pulse rounded-xl border border-metal-100 bg-metal-50" />
                    <div className="h-21 animate-pulse rounded-xl border border-metal-100 bg-metal-50" />
                  </div>
                ) : methods.length === 0 ? (
                  <Notice tone="warn">{t("payments.pay.methodsNone")}</Notice>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    {methods.map((m: PaymentMethod) => {
                      const checked = method === m.code;
                      return (
                        <label
                          key={m.code}
                          className={`relative flex min-h-21 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border bg-white px-3 py-4 text-center transition-colors focus-within:ring-4 focus-within:ring-emerald-600/15 ${
                            checked
                              ? "border-emerald-600 bg-emerald-50/40 ring-1 ring-emerald-600"
                              : "border-metal-200 hover:border-metal-300 hover:bg-metal-50"
                          }`}
                        >
                          <input
                            type="radio"
                            name="deposit-method"
                            value={m.code}
                            checked={checked}
                            onChange={() => {
                              setMethod(m.code);
                              if (formError === "method") setFormError(null);
                            }}
                            className="sr-only"
                          />
                          {checked && (
                            <span
                              aria-hidden="true"
                              className="absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-700 text-white"
                            >
                              <svg className="h-2.5 w-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                              </svg>
                            </span>
                          )}
                          <PaymentLogo method={m.code} operator={m.operator} className="h-8 w-auto" />
                          <span className={`text-sm font-medium ${checked ? "text-emerald-800" : "text-metal-700"}`}>
                            {methodLabel(m.code, methods)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </fieldset>

              <div className="mt-5">
                <label htmlFor="deposit-amount" className="l-label">
                  {t("payments.pay.amountLabel")}
                </label>
                <div className="relative">
                  <input
                    id="deposit-amount"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="off"
                    maxLength={9}
                    value={amount}
                    onChange={(event: ChangeEvent<HTMLInputElement>) => {
                      setAmount(event.target.value.replace(/\D/g, ""));
                      if (formError === "amount") setFormError(null);
                    }}
                    className="l-input pr-16 text-lg tabular-nums"
                    placeholder="0"
                    aria-describedby="deposit-amount-help"
                    aria-invalid={formError === "amount" ? true : undefined}
                  />
                  <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-metal-500">
                    FCFA
                  </span>
                </div>
                <p id="deposit-amount-help" className="mt-1.5 text-xs text-metal-500">
                  {t("payments.pay.amountHelp", { min: minText })}
                </p>
              </div>

              <div className="mt-5">
                {!noProfilePhone && (
                  <button
                    type="button"
                    onClick={() => {
                      setOtherNumber((prev: boolean) => !prev);
                      if (formError === "payer_invalid") setFormError(null);
                    }}
                    aria-expanded={otherNumber}
                    aria-controls="payer-number-panel"
                    className="-ml-1 inline-flex min-h-11 items-center gap-2 rounded-xl px-1 text-sm font-semibold text-emerald-800 hover:text-emerald-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/20"
                  >
                    <svg
                      className={`h-4 w-4 transition-transform ${otherNumber ? "rotate-90" : ""}`}
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                      aria-hidden="true"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                    </svg>
                    {t("payments.pay.otherNumberToggle")}
                  </button>
                )}
                {payerFieldShown && (
                  <div id="payer-number-panel" className={noProfilePhone ? "" : "mt-2 animate-nx-fade"}>
                    <PhoneField
                      id="deposit-payer-number"
                      label={t("payments.pay.payerLabel")}
                      country={payerCountry}
                      onCountryChange={setPayerCountry}
                      value={payerNumber}
                      onChange={(value: string) => {
                        setPayerNumber(value);
                        if (formError === "payer_invalid") setFormError(null);
                      }}
                      error={formError === "payer_invalid" ? t("payments.pay.errors.payer_invalid") : undefined}
                      hint={noProfilePhone ? t("payments.pay.noPhonePayerHint") : t("payments.pay.payerHint")}
                    />
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={opening || !methodsLoaded || methods.length === 0}
                className="l-btn-primary mt-6 min-h-12 w-full"
              >
                {opening ? t("payments.pay.opening") : t("payments.pay.continue")}
              </button>
            </form>
          )}

          {phase.kind === "pay" && payMethod && !hidePayCard && (
            <PayCard
              method={payMethod}
              methods={methods}
              amountFrancs={phase.amountFrancs}
              phone={phone}
              payerMsisdn={phase.payerMsisdn}
              manualReason={phase.request ? null : phase.manualReason ?? "unavailable"}
              onTapToPay={() => {
                if (autoMode && watch.kind !== "watching") startWatching();
              }}
              onChange={backToForm}
            />
          )}

          {phase.kind === "pay" && !payMethod && !hidePayCard && (
            <div className="l-card p-5 sm:p-6">
              <Notice tone="warn">{t("payments.pay.methodsNone")}</Notice>
              <button type="button" onClick={backToForm} className="l-btn-ghost mt-4 min-h-12 w-full">
                {t("payments.pay.change")}
              </button>
            </div>
          )}

          {autoMode && (
            <WatchCard watch={watch} slowHint={slowHint} onCheckAgain={startWatching} onRestart={startOver} />
          )}

          <div id="claim-payment" className="scroll-mt-6">
            <ClaimPayment step={claimIsMainPath ? 3 : undefined} onCredited={handleClaimCredited} />
          </div>
        </div>

        {/* Recent credits, from the ledger (what actually reached the wallet). */}
        <div className="lg:col-span-3">
          <h2 className="mb-4 text-sm font-semibold text-metal-900">{t("payments.pay.historyTitle")}</h2>
          {!historyLoaded ? (
            <div className="l-card divide-y divide-metal-100" aria-hidden="true">
              {[0, 1, 2].map((i: number) => (
                <div key={i} className="flex items-center gap-3 px-5 py-4">
                  <div className="h-6 w-20 animate-pulse rounded-lg bg-metal-100" />
                  <div className="h-4 flex-1 animate-pulse rounded bg-metal-50" />
                </div>
              ))}
            </div>
          ) : history.length === 0 ? (
            <div className="l-card px-6 py-10 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-metal-50 text-metal-500">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v6m3-3H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <p className="text-sm font-medium text-metal-900">{t("payments.pay.historyEmptyTitle")}</p>
              <p className="mt-1 text-sm text-metal-500">{t("payments.pay.historyEmptyBody")}</p>
            </div>
          ) : (
            <ul className="l-card divide-y divide-metal-100">
              {history.map((credit: DepositCredit) => (
                <li key={credit.id} className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    {credit.method && resolveOperator(credit.method, methodOperator(credit.method, methods)) ? (
                      <PaymentLogo
                        method={credit.method}
                        operator={methodOperator(credit.method, methods)}
                        className="h-7 w-auto"
                      />
                    ) : (
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-metal-100 text-metal-600" aria-hidden="true">
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                        </svg>
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-metal-900">
                        {credit.method ? methodLabel(credit.method, methods) : t("payments.pay.historyDeposit")}
                      </div>
                      <div className="text-xs text-metal-500">{formatDateTime(credit.createdAt)}</div>
                    </div>
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-emerald-700 tabular-nums">
                    +{formatMoney(credit.amountCents)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
