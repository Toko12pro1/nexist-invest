"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatDateTime, formatMoney } from "@/lib/utils";
import {
  fillUssdTemplate,
  isValidUssdTemplate,
  nationalDigits,
  normalizeUssdTemplate,
  USSD_TEMPLATE_MAX_LENGTH,
} from "@/lib/ussd";
import { OPERATOR_LABELS, PAYMENT_OPERATORS, resolveOperator, type PaymentOperator } from "@/components/brand/PaymentLogo";
import { FieldHint, Switch, rowBtn } from "../_components/ui";
import { PaymentMethodTag } from "../_components/PaymentMethodTag";
import { FEATURE_FLAG_ORDER, featureFlagInfo } from "../_components/feature-flags";

/** Amount used in the tap-to-pay preview, in whole francs. */
const PREVIEW_AMOUNT_FRANCS = 5000;

/** A format example only: each operator's real send-money code must be checked by the owner. */
const USSD_FORMAT_EXAMPLE = "*126*1*1*{number}*{amount}#";

/** Same bounds as admin_set_sms_auto_credit_max() (0012), in whole francs. */
const AUTO_CREDIT_MAX_FCFA = 10_000_000;

/** "200 000" or "200000" -> 200000; null when it is not a whole number in range. */
function parseCapFcfa(raw: string): number | null {
  const digits = raw.replace(/[\s\u00a0\u202f.,]/g, "");
  if (!/^\d{1,8}$/.test(digits)) return null;
  const value = Number(digits);
  return value <= AUTO_CREDIT_MAX_FCFA ? value : null;
}

/** Same bounds as admin_set_sms_daily_caps() (0017), in whole francs. */
const DAILY_ACCOUNT_CAP_MAX_FCFA = 10_000_000;
const DAILY_SITE_CAP_MAX_FCFA = 1_000_000_000;

/** Whole francs between 0 and `max`, or null. */
function parseFcfa(raw: string, max: number): number | null {
  const digits = raw.replace(/[\s  .,]/g, "");
  if (!/^\d{1,10}$/.test(digits)) return null;
  const value = Number(digits);
  return value <= max ? value : null;
}

/** Same rule as the payment_methods code check (0001). */
const METHOD_CODE_PATTERN = /^[a-z0-9_]{2,40}$/;

/** Methods created before 0010 have no country_iso yet; they are Cameroon's. */
const LEGACY_COUNTRY = "CM";

/** First part of a suggested code; the country is appended: orange_money_ci. */
const CODE_STEMS: Record<PaymentOperator, string> = {
  mtn: "mtn_momo",
  orange: "orange_money",
  moov: "moov_money",
  wave: "wave",
  free: "free_money",
  airtel: "airtel_money",
  bank: "bank_transfer",
};

type CountryRow = {
  iso2: string;
  name: string;
  dial_code: string;
  currency: string;
  enabled: boolean;
  sort_order: number;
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
  // Added by 0001 / 0010 (multi-country).
  operator?: string | null;
  country_iso?: string | null;
};

type MethodDraft = {
  label: string;
  account_number: string;
  account_name: string;
  instructions: string;
  ussd_template: string;
  deposits_enabled: boolean;
  withdrawals_enabled: boolean;
};

type NewMethod = {
  country_iso: string;
  operator: PaymentOperator;
  code: string;
  label: string;
  account_number: string;
  account_name: string;
  ussd_template: string;
  deposits_enabled: boolean;
  withdrawals_enabled: boolean;
};

type Feedback = { kind: "success" | "error"; message: string };

type MethodGroup = { iso: string; country: CountryRow | null; methods: PaymentMethodRow[] };

function toDraft(m: PaymentMethodRow): MethodDraft {
  return {
    label: m.label ?? "",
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
    base.label !== d.label ||
    base.account_number !== d.account_number ||
    base.account_name !== d.account_name ||
    base.instructions !== d.instructions ||
    base.ussd_template !== d.ussd_template ||
    base.deposits_enabled !== d.deposits_enabled ||
    base.withdrawals_enabled !== d.withdrawals_enabled
  );
}

function methodCountry(m: PaymentMethodRow): string {
  return m.country_iso || LEGACY_COUNTRY;
}

function methodOperator(m: PaymentMethodRow): PaymentOperator | null {
  return resolveOperator(m.code, m.operator);
}

/** Mobile-money methods are the ones credited from the operator SMS, so the only ones on Deposit. */
function isSmsMethod(m: PaymentMethodRow): boolean {
  const operator = methodOperator(m);
  return operator !== null && operator !== "bank";
}

/** A method a customer of that country can deposit with right now. */
function isDepositReady(m: PaymentMethodRow): boolean {
  return isSmsMethod(m) && Boolean(m.deposits_enabled) && (m.account_number ?? "").trim() !== "";
}

/** Same rule as the database check in 0006. Empty means "no quick-pay code". Returns an error or null. */
function ussdTemplateError(raw: string): string | null {
  const value = normalizeUssdTemplate(raw);
  if (value === "") return null;
  if (value.length > USSD_TEMPLATE_MAX_LENGTH) return `At most ${USSD_TEMPLATE_MAX_LENGTH} characters.`;
  if (!isValidUssdTemplate(value)) return "Use only digits, *, # and the placeholders {number} and {amount}.";
  return null;
}

/**
 * Same convention as providerCode() in src/lib/sms/parsers: Cameroon keeps the
 * bare stem (mtn_momo), other countries add the ISO code (orange + CI ->
 * orange_money_ci). Adds _2, _3... if that code is taken.
 */
function suggestCode(operator: PaymentOperator, iso: string, taken: string[]): string {
  const base = iso === "CM" ? CODE_STEMS[operator] : `${CODE_STEMS[operator]}_${iso.toLowerCase()}`;
  if (!taken.includes(base)) return base;
  for (let i = 2; i < 100; i++) {
    const candidate = `${base}_${i}`;
    if (!taken.includes(candidate)) return candidate;
  }
  return base;
}

function emptyNewMethod(iso: string, operator: PaymentOperator, taken: string[]): NewMethod {
  return {
    country_iso: iso,
    operator,
    code: suggestCode(operator, iso, taken),
    label: OPERATOR_LABELS[operator],
    account_number: "",
    account_name: "",
    ussd_template: "",
    deposits_enabled: true,
    withdrawals_enabled: operator !== "bank",
  };
}

/** Explains the tap-to-pay placeholders and shows what a customer would dial. */
function UssdHelp({ id, template, accountNumber }: { id: string; template: string; accountNumber: string }) {
  const value = normalizeUssdTemplate(template);
  const digits = nationalDigits(accountNumber);
  const preview = value !== "" && isValidUssdTemplate(value) ? fillUssdTemplate(value, digits || "{number}", PREVIEW_AMOUNT_FRANCS) : null;
  return (
    <div id={id} className="mt-1.5 space-y-1.5 text-xs text-metal-500">
      <p>
        Optional. Gives customers a &quot;Tap to pay&quot; button that opens the payment on their phone; they only
        confirm with their PIN. Type your operator&apos;s send-money code and write:
      </p>
      <ul className="list-disc space-y-0.5 pl-5">
        <li>
          <code className="rounded bg-metal-100 px-1 py-0.5 font-mono text-metal-800">{"{number}"}</code> where the
          merchant number goes: the site puts in the number above, without the country code.
        </li>
        <li>
          <code className="rounded bg-metal-100 px-1 py-0.5 font-mono text-metal-800">{"{amount}"}</code> where the
          amount goes: the site puts in the amount the customer chose, in whole francs.
        </li>
      </ul>
      <p>
        Format example:{" "}
        <code className="rounded bg-metal-100 px-1 py-0.5 font-mono text-metal-800">{USSD_FORMAT_EXAMPLE}</code>. It is
        only an example: check the real code with your operator and dial it on your own phone before saving.
      </p>
      {preview && (
        <p className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-emerald-900 ring-1 ring-emerald-600/15">
          For a {formatMoney(PREVIEW_AMOUNT_FRANCS * 100)} deposit, customers would dial
          {digits === "" && " (enter the merchant number to see it filled in)"}:
          <code className="mt-0.5 block font-mono text-sm font-semibold break-all">{preview}</code>
        </p>
      )}
    </div>
  );
}

function FeedbackText({ feedback }: { feedback: Feedback }) {
  return (
    <span
      role={feedback.kind === "error" ? "alert" : "status"}
      className={`text-sm font-medium ${feedback.kind === "error" ? "text-red-700" : "text-emerald-700"}`}
    >
      {feedback.message}
    </span>
  );
}

export default function AdminSettingsPage() {
  const [flags, setFlags] = useState<{ key: string; enabled: boolean }[]>([]);
  const [saving, setSaving] = useState<string | null>(null);

  const [countries, setCountries] = useState<CountryRow[]>([]);
  const [countriesError, setCountriesError] = useState("");
  const [savingCountry, setSavingCountry] = useState<string | null>(null);
  const [countryFeedback, setCountryFeedback] = useState<Feedback | null>(null);

  const [methods, setMethods] = useState<PaymentMethodRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, MethodDraft>>({});
  const [savingMethod, setSavingMethod] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, Feedback>>({});
  const [methodsError, setMethodsError] = useState("");

  const [newMethod, setNewMethod] = useState<NewMethod>(() => emptyNewMethod(LEGACY_COUNTRY, "mtn", []));
  const [codeTouched, setCodeTouched] = useState(false);
  const [labelTouched, setLabelTouched] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addFeedback, setAddFeedback] = useState<Feedback | null>(null);

  // Codes already in use, for suggestions made before the methods state settles.
  const methodCodesRef = useRef<string[]>([]);

  const [pendingDelete, setPendingDelete] = useState<PaymentMethodRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const [supportContact, setSupportContact] = useState("");
  const [savedSupportContact, setSavedSupportContact] = useState("");
  const [savingSupport, setSavingSupport] = useState(false);
  const [supportFeedback, setSupportFeedback] = useState<Feedback | null>(null);

  // Automatic SMS credit limit (payment_settings, 0012). null = not loaded.
  const [capInput, setCapInput] = useState("");
  const [savedCapCents, setSavedCapCents] = useState<number | null>(null);
  const [capUpdatedAt, setCapUpdatedAt] = useState<string | null>(null);
  const [capLoadError, setCapLoadError] = useState("");
  const [savingCap, setSavingCap] = useState(false);
  const [capFeedback, setCapFeedback] = useState<Feedback | null>(null);

  // Daily automatic credit caps (payment_settings, 0017). null = not loaded.
  const [dailyAccountInput, setDailyAccountInput] = useState("");
  const [dailySiteInput, setDailySiteInput] = useState("");
  const [savedDaily, setSavedDaily] = useState<{ account: number; site: number } | null>(null);
  const [dailyLoadError, setDailyLoadError] = useState("");
  const [savingDaily, setSavingDaily] = useState(false);
  const [dailyFeedback, setDailyFeedback] = useState<Feedback | null>(null);

  useEffect(() => {
    load();
    loadCountries();
    loadMethods();
    loadSupportContact();
    loadCap();
    loadDailyCaps();
  }, []);

  async function loadDailyCaps() {
    const supabase = createClient();
    // "*" so a database without 0017 still loads (the columns are then missing).
    const { data, error } = await supabase.from("payment_settings").select("*").maybeSingle();
    const row = data as { sms_daily_account_cap_cents?: number; sms_daily_site_cap_cents?: number } | null;
    if (error || !row || typeof row.sms_daily_account_cap_cents !== "number" || typeof row.sms_daily_site_cap_cents !== "number") {
      setDailyLoadError(error?.message || "No daily limits found. Has migration 0017 been applied?");
      return;
    }
    setDailyLoadError("");
    setSavedDaily({ account: row.sms_daily_account_cap_cents, site: row.sms_daily_site_cap_cents });
    setDailyAccountInput(String(Math.floor(row.sms_daily_account_cap_cents / 100)));
    setDailySiteInput(String(Math.floor(row.sms_daily_site_cap_cents / 100)));
  }

  async function saveDailyCaps(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setDailyFeedback(null);
    const account = parseFcfa(dailyAccountInput, DAILY_ACCOUNT_CAP_MAX_FCFA);
    const site = parseFcfa(dailySiteInput, DAILY_SITE_CAP_MAX_FCFA);
    if (account === null || site === null) {
      setDailyFeedback({
        kind: "error",
        message: `Enter whole FCFA: per account 0 to ${formatMoney(DAILY_ACCOUNT_CAP_MAX_FCFA * 100)}, site-wide 0 to ${formatMoney(DAILY_SITE_CAP_MAX_FCFA * 100)}.`,
      });
      return;
    }
    setSavingDaily(true);
    const supabase = createClient();
    const { error } = await supabase.rpc("admin_set_sms_daily_caps", { p_account_fcfa: account, p_site_fcfa: site });
    setSavingDaily(false);
    if (error) {
      setDailyFeedback({ kind: "error", message: error.message });
      return;
    }
    setSavedDaily({ account: account * 100, site: site * 100 });
    setDailyFeedback({ kind: "success", message: "Saved. Automatic credits above these limits now wait for you in Payments." });
  }

  useEffect(() => {
    if (!pendingDelete) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !deleting) closeDelete();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pendingDelete, deleting]);

  // Methods grouped by country, in the admin's country order.
  const groups = useMemo<MethodGroup[]>(() => {
    const byIso: Record<string, PaymentMethodRow[]> = {};
    for (const m of methods) {
      const iso = methodCountry(m);
      (byIso[iso] ??= []).push(m);
    }
    const out: MethodGroup[] = [];
    for (const c of countries) {
      if (byIso[c.iso2]) out.push({ iso: c.iso2, country: c, methods: byIso[c.iso2] });
    }
    for (const iso of Object.keys(byIso)) {
      if (!countries.some((c: CountryRow) => c.iso2 === iso)) out.push({ iso, country: null, methods: byIso[iso] });
    }
    return out;
  }, [methods, countries]);

  const sortedFlags = useMemo(() => {
    const rank = (key: string) => {
      const i = FEATURE_FLAG_ORDER.indexOf(key);
      return i < 0 ? FEATURE_FLAG_ORDER.length : i;
    };
    return [...flags].sort(
      (a: { key: string }, b: { key: string }) => rank(a.key) - rank(b.key) || a.key.localeCompare(b.key)
    );
  }, [flags]);

  // Launch-checklist links land on a section (#payment-methods-title) or one method
  // (#pm-mtn_momo). The lists above it load after the first paint and push the
  // target down, so scroll to it once more when they are in.
  const scrolledToHash = useRef(false);
  useEffect(() => {
    if (scrolledToHash.current || methods.length === 0 || countries.length === 0) return;
    scrolledToHash.current = true;
    const target = decodeURIComponent(window.location.hash.slice(1));
    if (!target) return;
    requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView({ block: "start" }));
  }, [methods, countries]);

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

  async function loadCap() {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("payment_settings")
      .select("sms_auto_credit_max_cents, updated_at")
      .maybeSingle();
    if (error || !data) {
      setCapLoadError(error?.message || "No setting found. Has migration 0012 been applied?");
      return;
    }
    const row = data as { sms_auto_credit_max_cents: number; updated_at: string | null };
    setCapLoadError("");
    setSavedCapCents(row.sms_auto_credit_max_cents);
    setCapUpdatedAt(row.updated_at);
    setCapInput(String(Math.floor(row.sms_auto_credit_max_cents / 100)));
  }

  async function saveCap(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCapFeedback(null);
    const value = parseCapFcfa(capInput);
    if (value === null) {
      setCapFeedback({ kind: "error", message: `Enter a whole number of FCFA between 0 and ${formatMoney(AUTO_CREDIT_MAX_FCFA * 100)}.` });
      return;
    }
    setSavingCap(true);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("admin_set_sms_auto_credit_max", { p_max_fcfa: value });
    setSavingCap(false);
    if (error) {
      setCapFeedback({ kind: "error", message: error.message });
      return;
    }
    const cents = Number((data as { sms_auto_credit_max_cents?: number } | null)?.sms_auto_credit_max_cents ?? value * 100);
    setSavedCapCents(cents);
    setCapUpdatedAt(new Date().toISOString());
    setCapInput(String(Math.floor(cents / 100)));
    setCapFeedback({
      kind: "success",
      message:
        cents === 0
          ? "Saved. Every SMS payment now waits for you in Payments."
          : `Saved. Payments above ${formatMoney(cents)} now wait for you in Payments.`,
    });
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

  // ------------------------------------------------------------ countries ---

  async function loadCountries() {
    const supabase = createClient();
    const { data, error } = await supabase.from("countries").select("*").order("sort_order");
    if (error) {
      setCountriesError(error.message);
      return;
    }
    const rows = (data as CountryRow[] | null) ?? [];
    setCountriesError("");
    setCountries(rows);
    // New methods are mostly for a new country: preselect the first one after Cameroon.
    const pick = rows.find((r: CountryRow) => r.iso2 !== LEGACY_COUNTRY)?.iso2;
    if (pick) {
      setNewMethod((prev: NewMethod) =>
        prev.country_iso !== LEGACY_COUNTRY
          ? prev
          : { ...prev, country_iso: pick, code: suggestCode(prev.operator, pick, methodCodesRef.current) }
      );
    }
  }

  async function toggleCountry(c: CountryRow) {
    setSavingCountry(c.iso2);
    setCountryFeedback(null);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("countries")
      .update({ enabled: !c.enabled })
      .eq("iso2", c.iso2)
      .select();
    setSavingCountry(null);
    if (error || !data || data.length === 0) {
      setCountryFeedback({ kind: "error", message: error?.message || "Nothing was saved. Check that you are signed in as an admin." });
      return;
    }
    const saved = data[0] as CountryRow;
    setCountries((prev: CountryRow[]) => prev.map((x: CountryRow) => (x.iso2 === saved.iso2 ? saved : x)));
    setCountryFeedback({
      kind: "success",
      message: saved.enabled
        ? `${saved.name} is on: people with a +${saved.dial_code} number can now sign up.`
        : `${saved.name} is off: no new sign-ups from +${saved.dial_code} numbers. Existing accounts keep working.`,
    });
  }

  // ------------------------------------------------------ payment methods ---

  async function loadMethods() {
    const supabase = createClient();
    const { data, error } = await supabase.from("payment_methods").select("*").order("sort_order");
    if (error) {
      setMethodsError(error.message);
      return;
    }
    const rows: PaymentMethodRow[] = data || [];
    methodCodesRef.current = rows.map((r: PaymentMethodRow) => r.code);
    setMethodsError("");
    setMethods(rows);
    const next: Record<string, MethodDraft> = {};
    for (const row of rows) next[row.code] = toDraft(row);
    setDrafts(next);
    // Re-suggest a free code now that the existing ones are known.
    if (!codeTouched) {
      setNewMethod((prev: NewMethod) => ({
        ...prev,
        code: suggestCode(prev.operator, prev.country_iso, rows.map((r: PaymentMethodRow) => r.code)),
      }));
    }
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

    const fail = (message: string) =>
      setFeedback((prev: Record<string, Feedback>) => ({ ...prev, [code]: { kind: "error", message } }));

    if (draft.label.trim() === "") {
      fail("Enter a label.");
      return;
    }
    const templateError = ussdTemplateError(draft.ussd_template);
    if (templateError) {
      fail(`Tap-to-pay code: ${templateError}`);
      return;
    }

    setSavingMethod(code);

    const update: Record<string, string | boolean | null> = {
      label: draft.label.trim(),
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
    const { data, error } = await supabase.from("payment_methods").update(update).eq("code", code).select();

    setSavingMethod(null);

    if (error || !data || data.length === 0) {
      fail(error?.message || "Nothing was saved. Check that you are signed in as an admin.");
      return;
    }

    const saved = data[0] as PaymentMethodRow;
    setMethods((prev: PaymentMethodRow[]) => prev.map((m: PaymentMethodRow) => (m.code === code ? saved : m)));
    setDrafts((prev: Record<string, MethodDraft>) => ({ ...prev, [code]: toDraft(saved) }));
    setFeedback((prev: Record<string, Feedback>) => ({ ...prev, [code]: { kind: "success", message: "Changes saved." } }));
  }

  /** Country or operator changed: re-suggest the code and label unless the admin typed their own. */
  function changeNewMethod(patch: Partial<NewMethod>) {
    setAddFeedback(null);
    setNewMethod((prev: NewMethod) => {
      const next = { ...prev, ...patch };
      if ((patch.operator || patch.country_iso) && !codeTouched) {
        next.code = suggestCode(next.operator, next.country_iso, methods.map((m: PaymentMethodRow) => m.code));
      }
      if (patch.operator && !labelTouched) next.label = OPERATOR_LABELS[next.operator];
      if (patch.operator) next.withdrawals_enabled = next.operator !== "bank";
      return next;
    });
  }

  async function addMethod(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAddFeedback(null);
    const fail = (message: string) => setAddFeedback({ kind: "error", message });

    const code = newMethod.code.trim();
    const label = newMethod.label.trim();
    if (!countries.some((c: CountryRow) => c.iso2 === newMethod.country_iso)) return fail("Choose a country.");
    if (!METHOD_CODE_PATTERN.test(code)) return fail("Code: 2 to 40 characters, lower-case letters, digits and _ only.");
    if (methods.some((m: PaymentMethodRow) => m.code === code)) return fail("A method with this code already exists.");
    if (label === "") return fail("Enter a label.");
    const templateError = ussdTemplateError(newMethod.ussd_template);
    if (templateError) return fail(`Tap-to-pay code: ${templateError}`);

    const template = normalizeUssdTemplate(newMethod.ussd_template);
    const sortOrder =
      Math.max(
        0,
        ...methods
          .filter((m: PaymentMethodRow) => methodCountry(m) === newMethod.country_iso)
          .map((m: PaymentMethodRow) => m.sort_order ?? 0)
      ) + 1;

    setAdding(true);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("payment_methods")
      .insert({
        code,
        country_iso: newMethod.country_iso,
        operator: newMethod.operator,
        label,
        account_number: newMethod.account_number.trim(),
        account_name: newMethod.account_name.trim(),
        ussd_template: newMethod.operator === "bank" || template === "" ? null : template,
        deposits_enabled: newMethod.deposits_enabled,
        withdrawals_enabled: newMethod.withdrawals_enabled,
        sort_order: sortOrder,
      })
      .select();
    setAdding(false);

    if (error || !data || data.length === 0) {
      if (error?.code === "23505") return fail("A method with this code already exists.");
      return fail(error?.message || "Nothing was saved. Check that you are signed in as an admin.");
    }

    const saved = data[0] as PaymentMethodRow;
    const taken = [...methods.map((m: PaymentMethodRow) => m.code), saved.code];
    methodCodesRef.current = taken;
    setMethods((prev: PaymentMethodRow[]) => [...prev, saved]);
    setDrafts((prev: Record<string, MethodDraft>) => ({ ...prev, [saved.code]: toDraft(saved) }));
    setNewMethod(emptyNewMethod(newMethod.country_iso, newMethod.operator, taken));
    setCodeTouched(false);
    setLabelTouched(false);
    const countryName = countries.find((c: CountryRow) => c.iso2 === saved.country_iso)?.name ?? saved.country_iso;
    setAddFeedback({ kind: "success", message: `Added ${saved.label} (${saved.code}) for ${countryName}.` });
  }

  function askDelete(m: PaymentMethodRow) {
    setDeleteError("");
    setPendingDelete(m);
  }

  function closeDelete() {
    setPendingDelete(null);
    setDeleteError("");
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    const code = pendingDelete.code;
    setDeleting(true);
    setDeleteError("");
    const supabase = createClient();
    const { data, error } = await supabase.from("payment_methods").delete().eq("code", code).select();
    setDeleting(false);
    if (error) {
      setDeleteError(error.message);
      return;
    }
    if (!data || data.length === 0) {
      setDeleteError("Nothing was deleted. Check that you are signed in as an admin.");
      return;
    }
    methodCodesRef.current = methodCodesRef.current.filter((c: string) => c !== code);
    setMethods((prev: PaymentMethodRow[]) => prev.filter((m: PaymentMethodRow) => m.code !== code));
    setDrafts((prev: Record<string, MethodDraft>) => {
      const next = { ...prev };
      delete next[code];
      return next;
    });
    setPendingDelete(null);
  }

  function renderMethod(m: PaymentMethodRow, country: CountryRow | null) {
    const draft = drafts[m.code];
    if (!draft) return null;
    const dirty = isDirty(m, draft);
    const fb = feedback[m.code];
    const hidden = draft.account_number.trim() === "";
    const smsMethod = isSmsMethod(m);
    const bank = methodOperator(m) === "bank";
    const templateError = ussdTemplateError(draft.ussd_template);
    const id = (field: string) => `pm-${m.code}-${field}`;
    return (
      <form
        key={m.code}
        id={`pm-${m.code}`}
        className="card p-0! scroll-mt-20"
        onSubmit={(e) => {
          e.preventDefault();
          saveMethod(m.code);
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-metal-100">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <PaymentMethodTag code={m.code} operator={m.operator}>
              <span className="text-sm font-semibold text-metal-900">{m.label}</span>
            </PaymentMethodTag>
            <code className="rounded bg-metal-100 px-1.5 py-0.5 text-xs text-metal-600">{m.code}</code>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!smsMethod ? (
              <span className="badge-neutral">Not offered on Deposit</span>
            ) : hidden ? (
              <span className="badge-warning">Hidden: no number</span>
            ) : !draft.deposits_enabled ? (
              <span className="badge-neutral">Deposits off</span>
            ) : country && !country.enabled ? (
              <span className="badge-warning">Country off</span>
            ) : (
              <span className="badge-success">Visible on Deposit</span>
            )}
            {dirty && <span className="badge-neutral">Unsaved changes</span>}
          </div>
        </div>

        <div className="px-6 py-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={id("label")} className="label">Label</label>
              <input
                id={id("label")}
                type="text"
                maxLength={60}
                value={draft.label}
                onChange={(e) => updateDraft(m.code, { label: e.target.value })}
                className="input-field text-sm"
                aria-describedby={id("label-hint")}
              />
              <FieldHint id={id("label-hint")}>The name users see, e.g. &quot;Orange Money&quot;.</FieldHint>
            </div>
            <div>
              <label htmlFor={id("number")} className="label">Merchant / account number</label>
              <input
                id={id("number")}
                type="text"
                inputMode={bank ? "text" : "tel"}
                value={draft.account_number}
                onChange={(e) => updateDraft(m.code, { account_number: e.target.value })}
                className="input-field text-sm tabular-nums"
                placeholder={bank ? "IBAN / RIB" : country ? `e.g. +${country.dial_code} …` : "e.g. 6 90 00 00 01"}
                aria-describedby={id("number-hint")}
              />
              <FieldHint id={id("number-hint")}>
                {bank
                  ? "The account users pay into. Leave blank to hide this method."
                  : "The Mobile Money number customers send their deposit to. Its payment SMS must arrive on the phone running Nexis Forwarder. Leave blank to hide this method."}
              </FieldHint>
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
              <label htmlFor={id("ussd")} className="label">Tap-to-pay code (USSD, optional)</label>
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
              <UssdHelp id={id("ussd-hint")} template={draft.ussd_template} accountNumber={draft.account_number} />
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
              <FeedbackText feedback={fb} />
            ) : m.updated_at ? (
              <span className="text-xs text-metal-500">Last updated {formatDateTime(m.updated_at)}</span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => askDelete(m)} className={rowBtn("danger")} aria-label={`Delete ${m.label} (${m.code})`}>
              Delete
            </button>
            <button type="submit" disabled={savingMethod === m.code || !dirty} className="btn-primary text-sm py-2! px-5!">
              {savingMethod === m.code ? "Saving..." : "Save"}
            </button>
          </div>
        </div>
      </form>
    );
  }

  const newIsBank = newMethod.operator === "bank";
  const newTemplateError = newIsBank ? null : ussdTemplateError(newMethod.ussd_template);
  const newCountry = countries.find((c: CountryRow) => c.iso2 === newMethod.country_iso) ?? null;

  return (
    <div>
      <div className="page-header">
        <h1>Settings</h1>
        <p>Countries, payment methods and platform-wide feature flags.</p>
      </div>

      <div className="max-w-3xl space-y-10">
        <section aria-labelledby="support-contact-title">
          <h2 id="support-contact-title" className="scroll-mt-20 text-base font-semibold text-metal-900">Support contact</h2>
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
              {supportFeedback && <FeedbackText feedback={supportFeedback} />}
            </div>
          </div>
        </section>

        {/* Countries */}
        <section aria-labelledby="countries-title">
          <h2 id="countries-title" className="scroll-mt-20 text-base font-semibold text-metal-900">Countries</h2>
          <p className="mt-1 mb-4 text-sm text-metal-500">
            Switching a country on lets people with its phone numbers sign up; the sign-up page lists only the countries
            that are on. Add and test the country&apos;s payment methods below before you switch it on. Switching it off
            stops new sign-ups; existing accounts keep working. Each change is saved at once.
          </p>

          {countriesError && (
            <div role="alert" className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
              Could not load countries: {countriesError}
            </div>
          )}

          <div className="card p-0! divide-y divide-metal-100">
            {countries.map((c: CountryRow) => {
              const countryMethods = methods.filter((m: PaymentMethodRow) => methodCountry(m) === c.iso2);
              const ready = countryMethods.some(isDepositReady);
              return (
                <div key={c.iso2} className="flex items-center justify-between gap-4 px-6 py-3.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-8 w-10 shrink-0 items-center justify-center rounded-lg bg-metal-100 font-mono text-xs font-semibold text-metal-700">
                      {c.iso2}
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-metal-900">{c.name}</h3>
                      <p className="text-xs text-metal-500 tabular-nums">
                        +{c.dial_code} · {c.currency} · {countryMethods.length}{" "}
                        {countryMethods.length === 1 ? "payment method" : "payment methods"}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    {c.enabled ? (
                      ready ? (
                        <span className="badge-success hidden sm:inline-flex">Open</span>
                      ) : (
                        <span className="badge-warning hidden sm:inline-flex">Open, no deposit method</span>
                      )
                    ) : (
                      <span className="badge-neutral hidden sm:inline-flex">Off</span>
                    )}
                    <Switch
                      checked={c.enabled}
                      onToggle={() => toggleCountry(c)}
                      disabled={savingCountry === c.iso2}
                      label={`Sign-up open in ${c.name}`}
                    />
                  </div>
                </div>
              );
            })}
            {countries.length === 0 && !countriesError && (
              <p className="px-6 py-4 text-sm text-metal-500">Loading countries…</p>
            )}
          </div>
          <div className="mt-2 min-h-5" aria-live="polite">
            {countryFeedback && <FeedbackText feedback={countryFeedback} />}
          </div>
        </section>

        {/* Automatic SMS credit limit */}
        <section aria-labelledby="auto-credit-title">
          <h2 id="auto-credit-title" className="text-base font-semibold text-metal-900">Automatic SMS credit limit</h2>
          <p className="mt-1 mb-4 text-sm text-metal-500">
            A forwarded payment SMS above this amount is never credited automatically, not even by transaction ID.
            It waits in Payments (status &quot;review&quot;) until you check the money on the operator account and
            credit it to the right customer. An MTN SMS does not show which number received the money, and its
            sender name can be faked, so keep this limit modest. 0 = every payment waits for you.
          </p>
          <form onSubmit={saveCap} className="card space-y-3" noValidate>
            {capLoadError && (
              <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
                Could not load the limit: {capLoadError}
              </div>
            )}
            <label htmlFor="auto-credit-max" className="label">Limit (FCFA)</label>
            <input
              id="auto-credit-max"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={capInput}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                setCapInput(e.target.value);
                setCapFeedback(null);
              }}
              disabled={savedCapCents === null}
              className="input-field text-sm tabular-nums max-w-xs"
              aria-invalid={capInput.trim() !== "" && parseCapFcfa(capInput) === null ? true : undefined}
              aria-describedby="auto-credit-max-hint"
            />
            <FieldHint id="auto-credit-max-hint">
              Whole francs, 0 to {formatMoney(AUTO_CREDIT_MAX_FCFA * 100)}.
              {savedCapCents !== null && (
                <>
                  {" "}Current limit: {formatMoney(savedCapCents)}
                  {capUpdatedAt ? `, changed ${formatDateTime(capUpdatedAt)}` : ""}.
                </>
              )}
            </FieldHint>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={
                  savingCap ||
                  savedCapCents === null ||
                  parseCapFcfa(capInput) === null ||
                  (parseCapFcfa(capInput) ?? -1) * 100 === savedCapCents
                }
                className="btn-primary"
              >
                {savingCap ? "Saving…" : "Save limit"}
              </button>
              <div aria-live="polite">{capFeedback && <FeedbackText feedback={capFeedback} />}</div>
            </div>
          </form>

          <form onSubmit={saveDailyCaps} className="card mt-4 space-y-3" noValidate aria-labelledby="daily-caps-title">
            <h3 id="daily-caps-title" className="text-sm font-semibold text-metal-900">Daily automatic credit limits</h3>
            <p className="text-sm text-metal-500">
              Totals of automatic SMS credits (deposit requests and transaction-ID claims) over any 24 hours. Many small
              faked SMS could otherwise add up. A payment that would pass a limit is not credited: it waits in Payments
              for you. Payments you credit by hand do not count. Customers see nothing different.
            </p>
            {dailyLoadError && (
              <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
                Could not load the daily limits: {dailyLoadError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="daily-account-cap" className="label">Per account, 24 hours (FCFA)</label>
                <input
                  id="daily-account-cap"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={dailyAccountInput}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                    setDailyAccountInput(e.target.value);
                    setDailyFeedback(null);
                  }}
                  disabled={savedDaily === null}
                  className="input-field text-sm tabular-nums"
                  aria-describedby="daily-account-cap-hint"
                />
                <FieldHint id="daily-account-cap-hint">
                  0 to {formatMoney(DAILY_ACCOUNT_CAP_MAX_FCFA * 100)}.
                  {savedDaily && <> Current: {formatMoney(savedDaily.account)}.</>}
                </FieldHint>
              </div>
              <div>
                <label htmlFor="daily-site-cap" className="label">Whole site, 24 hours (FCFA)</label>
                <input
                  id="daily-site-cap"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={dailySiteInput}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                    setDailySiteInput(e.target.value);
                    setDailyFeedback(null);
                  }}
                  disabled={savedDaily === null}
                  className="input-field text-sm tabular-nums"
                  aria-describedby="daily-site-cap-hint"
                />
                <FieldHint id="daily-site-cap-hint">
                  0 to {formatMoney(DAILY_SITE_CAP_MAX_FCFA * 100)}.
                  {savedDaily && <> Current: {formatMoney(savedDaily.site)}.</>}
                </FieldHint>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={savingDaily || savedDaily === null} className="btn-primary">
                {savingDaily ? "Saving…" : "Save daily limits"}
              </button>
              <div aria-live="polite">{dailyFeedback && <FeedbackText feedback={dailyFeedback} />}</div>
            </div>
          </form>
        </section>

        {/* Payment methods */}
        <section aria-labelledby="payment-methods-title">
          <h2 id="payment-methods-title" className="scroll-mt-20 text-base font-semibold text-metal-900">Payment methods</h2>
          <p className="mt-1 mb-4 text-sm text-metal-500">
            Grouped by country. Users only see the methods of their own country (set from their phone number at sign-up)
            on the Deposit page, and a method&apos;s card stays hidden until its number is filled in. Only mobile-money
            methods are offered for deposits, because those are credited automatically from the payment SMS.
          </p>

          {methodsError && (
            <div role="alert" className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
              Could not load payment methods: {methodsError}
            </div>
          )}

          <div className="space-y-8">
            {groups.map((g: MethodGroup) => (
              <div key={g.iso} className="space-y-4" role="group" aria-labelledby={`pm-group-${g.iso}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 id={`pm-group-${g.iso}`} className="text-sm font-semibold text-metal-900">
                    {g.country?.name ?? g.iso}
                  </h3>
                  <span className="font-mono text-xs text-metal-500">{g.iso}</span>
                  {g.country && !g.country.enabled && <span className="badge-neutral">Country off</span>}
                </div>
                {g.methods.map((m: PaymentMethodRow) => renderMethod(m, g.country))}
              </div>
            ))}
          </div>

          {/* Add payment method */}
          <form onSubmit={addMethod} className="card mt-8 space-y-4" aria-labelledby="add-method-title" noValidate>
            <div>
              <h3 id="add-method-title" className="text-sm font-semibold text-metal-900">Add payment method</h3>
              <p className="mt-1 text-sm text-metal-500">
                A new merchant number for a country, e.g. Orange Money in Côte d&apos;Ivoire. The owner&apos;s phone must
                receive and forward that number&apos;s payment SMS for deposits to be credited automatically.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="new-country" className="label">Country</label>
                <select
                  id="new-country"
                  value={newMethod.country_iso}
                  onChange={(e) => changeNewMethod({ country_iso: e.target.value })}
                  className="input-field text-sm"
                >
                  {countries.map((c: CountryRow) => (
                    <option key={c.iso2} value={c.iso2}>
                      {c.name} (+{c.dial_code}){c.enabled ? "" : " · off"}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="new-operator" className="label">Operator</label>
                <select
                  id="new-operator"
                  value={newMethod.operator}
                  onChange={(e) => changeNewMethod({ operator: e.target.value as PaymentOperator })}
                  className="input-field text-sm"
                >
                  {PAYMENT_OPERATORS.map((op: PaymentOperator) => (
                    <option key={op} value={op}>
                      {OPERATOR_LABELS[op]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="new-code" className="label">Code</label>
                <input
                  id="new-code"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  maxLength={40}
                  value={newMethod.code}
                  onChange={(e) => {
                    setCodeTouched(true);
                    changeNewMethod({ code: e.target.value.toLowerCase() });
                  }}
                  className="input-field text-sm font-mono"
                  aria-describedby="new-code-hint"
                />
                <FieldHint id="new-code-hint">
                  Permanent id. Keep the suggestion: the SMS server credits payments under exactly this code
                  (operator, then the country, e.g. orange_money_ci). Lower-case letters, digits and _ only.
                </FieldHint>
              </div>
              <div>
                <label htmlFor="new-label" className="label">Label</label>
                <input
                  id="new-label"
                  type="text"
                  maxLength={60}
                  value={newMethod.label}
                  onChange={(e) => {
                    setLabelTouched(true);
                    changeNewMethod({ label: e.target.value });
                  }}
                  className="input-field text-sm"
                  aria-describedby="new-label-hint"
                />
                <FieldHint id="new-label-hint">The name users see on the Deposit page.</FieldHint>
              </div>
              <div>
                <label htmlFor="new-number" className="label">Merchant / account number</label>
                <input
                  id="new-number"
                  type="text"
                  inputMode={newIsBank ? "text" : "tel"}
                  value={newMethod.account_number}
                  onChange={(e) => changeNewMethod({ account_number: e.target.value })}
                  className="input-field text-sm tabular-nums"
                  placeholder={newIsBank ? "IBAN / RIB" : newCountry ? `e.g. +${newCountry.dial_code} …` : ""}
                  aria-describedby="new-number-hint"
                />
                <FieldHint id="new-number-hint">
                  {newIsBank
                    ? "Can stay blank for now; the method is hidden until it is set."
                    : "The Mobile Money number customers send their deposit to. Can stay blank for now; the method is hidden until it is set."}
                </FieldHint>
              </div>
              <div>
                <label htmlFor="new-name" className="label">Account name</label>
                <input
                  id="new-name"
                  type="text"
                  value={newMethod.account_name}
                  onChange={(e) => changeNewMethod({ account_name: e.target.value })}
                  className="input-field text-sm"
                  placeholder="e.g. NEXIS INVEST SARL"
                />
              </div>
            </div>

            {!newIsBank && (
              <div>
                <label htmlFor="new-ussd" className="label">Tap-to-pay code (USSD, optional)</label>
                <input
                  id="new-ussd"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  maxLength={USSD_TEMPLATE_MAX_LENGTH + 20}
                  value={newMethod.ussd_template}
                  onChange={(e) => changeNewMethod({ ussd_template: e.target.value })}
                  className="input-field text-sm font-mono"
                  placeholder="*…*{number}*{amount}#"
                  aria-invalid={newTemplateError ? true : undefined}
                  aria-describedby={newTemplateError ? "new-ussd-hint new-ussd-error" : "new-ussd-hint"}
                />
                <UssdHelp id="new-ussd-hint" template={newMethod.ussd_template} accountNumber={newMethod.account_number} />
                {newTemplateError && (
                  <p id="new-ussd-error" role="alert" className="mt-1.5 text-xs font-medium text-red-700">
                    {newTemplateError}
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center justify-between gap-4 rounded-xl border border-metal-100 bg-metal-50 px-4 py-3">
                <div>
                  <div className="text-sm font-medium text-metal-900">Accept deposits</div>
                  <div className="text-xs text-metal-500">
                    {newIsBank ? "Bank transfers are not offered on Deposit." : "Offer it on the Deposit page."}
                  </div>
                </div>
                <Switch
                  checked={newMethod.deposits_enabled}
                  onToggle={() => changeNewMethod({ deposits_enabled: !newMethod.deposits_enabled })}
                  label="Accept deposits via the new method"
                />
              </div>
              <div className="flex items-center justify-between gap-4 rounded-xl border border-metal-100 bg-metal-50 px-4 py-3">
                <div>
                  <div className="text-sm font-medium text-metal-900">Pay withdrawals</div>
                  <div className="text-xs text-metal-500">Let users choose it for payouts.</div>
                </div>
                <Switch
                  checked={newMethod.withdrawals_enabled}
                  onToggle={() => changeNewMethod({ withdrawals_enabled: !newMethod.withdrawals_enabled })}
                  label="Pay withdrawals via the new method"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={adding || countries.length === 0} className="btn-primary text-sm py-2! px-5!">
                {adding ? "Adding..." : "Add payment method"}
              </button>
              <div aria-live="polite">{addFeedback && <FeedbackText feedback={addFeedback} />}</div>
            </div>
          </form>
        </section>

        {/* Feature flags */}
        <section aria-labelledby="feature-flags-title">
          <h2 id="feature-flags-title" className="scroll-mt-20 text-base font-semibold text-metal-900">Feature flags</h2>
          <p className="mt-1 mb-4 text-sm text-metal-500">Platform-wide switches. Each change is saved as soon as you flip it.</p>
          <div className="card p-0! divide-y divide-metal-100">
            {sortedFlags.map((flag: { key: string; enabled: boolean }) => {
              const info = featureFlagInfo(flag.key);
              return (
                <div key={flag.key} className="flex items-center justify-between gap-6 px-6 py-4">
                  <div className="min-w-0">
                    <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-metal-900">
                      {info.label}
                      {!info.enforced && <span className="badge-neutral">Not used yet</span>}
                    </h3>
                    <p className="text-sm text-metal-500">{info.desc}</p>
                  </div>
                  <Switch
                    checked={flag.enabled}
                    onToggle={() => toggle(flag.key, flag.enabled)}
                    disabled={saving === flag.key}
                    label={info.label}
                  />
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {pendingDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-metal-900/40 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-method-title"
            aria-describedby="delete-method-body"
            className="card w-full max-w-md shadow-xl"
          >
            <h2 id="delete-method-title" className="text-base font-semibold text-metal-900">
              Delete “{pendingDelete.label}” ({pendingDelete.code})?
            </h2>
            <p id="delete-method-body" className="mt-2 text-sm text-metal-600">
              This permanently removes the method. A method that any deposit, withdrawal or payment SMS has used cannot be
              deleted; switch its deposits and withdrawals off instead.
            </p>
            {deleteError && (
              <div role="alert" className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{deleteError}</div>
            )}
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={confirmDelete} disabled={deleting} className="btn-danger flex-1 text-sm py-2.5!">
                {deleting ? "Deleting..." : "Delete method"}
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
