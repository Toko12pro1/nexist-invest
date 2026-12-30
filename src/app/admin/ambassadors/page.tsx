"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatDate, formatMoney } from "@/lib/utils";
import { DEFAULT_COUNTRY, checkCountryPhone, formatPhone, type Country } from "@/lib/phone";
import { useEnabledCountries } from "@/lib/countries";
import { AdminIcon, EmptyState, FieldHint, SectionTitle, Spinner, Switch, rowBtn } from "../_components/ui";
import { AdminDialog, WithdrawalLimitsDialog, francsOrBlank } from "../_components/admin-dialogs";

/*
 * Referral programme (migration 0019): the reward settings for customers and
 * ambassadors, appointing ambassadors, their codes and the members they brought.
 * Every write goes through an admin RPC (is_admin() checked server-side); amounts
 * are typed in whole francs and saved × 100.
 */

interface ProgramSettings {
  customer_enabled: boolean;
  customer_block_size: number;
  customer_reward_cents: number;
  customer_repeat: boolean;
  ambassador_enabled: boolean;
  ambassador_block_size: number;
  ambassador_reward_cents: number;
  ambassador_repeat: boolean;
  qualifying_deposit_min_cents: number;
}

type SettingsForm = {
  customerEnabled: boolean;
  customerBlock: string;
  customerReward: string;
  customerRepeat: boolean;
  ambassadorEnabled: boolean;
  ambassadorBlock: string;
  ambassadorReward: string;
  ambassadorRepeat: boolean;
  minDeposit: string;
};

interface AmbassadorRow {
  user_id: string;
  full_name: string | null;
  phone: string | null;
  referral_code: string | null;
  invited_count: number;
  qualified_count: number;
  rewards_total_cents: number;
  balance_cents: number;
  became_ambassador_at: string | null;
  /** Own earnings terms; null = the programme default (0019). */
  custom_block_size?: number | null;
  custom_reward_cents?: number | null;
}

interface MemberRow {
  user_id: string;
  full_name: string | null;
  phone: string | null;
  joined_at: string | null;
  qualified_at: string | null;
  first_deposit_cents: number | null;
}

type Notice = { tone: "ok" | "error"; text: string } | null;

const n = (value: unknown): number => {
  const x = typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN;
  return Number.isFinite(x) ? x : 0;
};

function toForm(s: ProgramSettings): SettingsForm {
  return {
    customerEnabled: Boolean(s.customer_enabled),
    customerBlock: String(n(s.customer_block_size)),
    customerReward: String(Math.round(n(s.customer_reward_cents) / 100)),
    customerRepeat: Boolean(s.customer_repeat),
    ambassadorEnabled: Boolean(s.ambassador_enabled),
    ambassadorBlock: String(n(s.ambassador_block_size)),
    ambassadorReward: String(Math.round(n(s.ambassador_reward_cents) / 100)),
    ambassadorRepeat: Boolean(s.ambassador_repeat),
    minDeposit: String(Math.round(n(s.qualifying_deposit_min_cents) / 100)),
  };
}

/** A whole number ≥ min typed in a field, or null. */
function wholeNumber(value: string, min: number): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const x = Number(trimmed);
  return Number.isSafeInteger(x) && x >= min ? x : null;
}

/** "Customers earn 1 500 FCFA when 10 invited friends have each made a first deposit of at least 5 000 FCFA, once." */
function ruleSentence(who: string, members: string, block: string, reward: string, repeat: boolean, min: string): string {
  const b = wholeNumber(block, 1);
  const rw = wholeNumber(reward, 0);
  const m = wholeNumber(min, 0);
  if (b === null || rw === null || m === null) return "Fill in whole numbers to see the rule.";
  return `${who} earn ${formatMoney(rw * 100)} when ${b} ${members} have each made a first deposit of at least ${formatMoney(m * 100)}${
    repeat ? ", again for every further " + b + "." : ", once."
  }`;
}

/** True when the error means the referral functions or table aren't on the database yet. */
function isMissing(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST202" ||
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    error.code === "42883" ||
    /could not find the (function|table)|does not exist|schema cache/i.test(error.message || "")
  );
}

function NoticeBox({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return (
    <p
      role={notice.tone === "error" ? "alert" : "status"}
      className={`mt-3 rounded-xl px-3 py-2 text-sm font-medium ring-1 ${
        notice.tone === "error" ? "bg-red-50 text-red-700 ring-red-600/15" : "bg-emerald-50 text-emerald-800 ring-emerald-600/15"
      }`}
    >
      {notice.text}
    </p>
  );
}

function SettingsCard({ initial, onSaved }: { initial: ProgramSettings | null; onSaved: () => void }) {
  const [form, setForm] = useState<SettingsForm | null>(initial ? toForm(initial) : null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    setForm(initial ? toForm(initial) : null);
  }, [initial]);

  if (!form) {
    return (
      <div className="card">
        <h2 className="text-sm font-semibold text-metal-900">Programme settings</h2>
        <p className="mt-2 text-sm text-metal-500">Settings could not be read (referral_settings, migration 0019).</p>
      </div>
    );
  }

  const set = (patch: Partial<SettingsForm>) => setForm({ ...form, ...patch });

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    const customerBlock = wholeNumber(form.customerBlock, 1);
    const customerReward = wholeNumber(form.customerReward, 0);
    const ambassadorBlock = wholeNumber(form.ambassadorBlock, 1);
    const ambassadorReward = wholeNumber(form.ambassadorReward, 0);
    const minDeposit = wholeNumber(form.minDeposit, 0);
    if (customerBlock === null || ambassadorBlock === null) {
      setNotice({ tone: "error", text: "Block sizes must be whole numbers of at least 1. Nothing was saved." });
      return;
    }
    if (customerReward === null || ambassadorReward === null || minDeposit === null) {
      setNotice({ tone: "error", text: "Amounts must be whole francs, 0 or more. Nothing was saved." });
      return;
    }
    setSaving(true);
    setNotice(null);
    const supabase = createClient();
    const { error } = await supabase.rpc("admin_update_referral_settings", {
      p_customer_enabled: form.customerEnabled,
      p_customer_block_size: customerBlock,
      p_customer_reward_cents: customerReward * 100,
      p_customer_repeat: form.customerRepeat,
      p_ambassador_enabled: form.ambassadorEnabled,
      p_ambassador_block_size: ambassadorBlock,
      p_ambassador_reward_cents: ambassadorReward * 100,
      p_ambassador_repeat: form.ambassadorRepeat,
      p_qualifying_deposit_min_cents: minDeposit * 100,
    });
    setSaving(false);
    if (error) {
      setNotice({ tone: "error", text: `Settings NOT saved: ${error.message}` });
      return;
    }
    setNotice({ tone: "ok", text: "Settings saved. New rewards follow these numbers from now on." });
    onSaved();
  }

  return (
    <form onSubmit={save} className="card space-y-6" aria-labelledby="settings-title">
      <div>
        <h2 id="settings-title" className="text-sm font-semibold text-metal-900">Programme settings</h2>
        <p className="mt-1 text-sm text-metal-500">A member qualifies with a first deposit of at least the minimum below. Rewards are paid per block of qualified members.</p>
      </div>

      <div>
        <label htmlFor="rs-min" className="label">Qualifying first deposit (FCFA)</label>
        <input id="rs-min" type="number" inputMode="numeric" min="0" step="1" value={form.minDeposit} onChange={(e) => set({ minDeposit: e.target.value })} className="input-field tabular-nums" required aria-describedby="rs-min-hint" />
        <FieldHint id="rs-min-hint">Whole francs. Applies to customer and ambassador referrals.</FieldHint>
      </div>

      {(
        [
          {
            key: "customer",
            title: "Customer referrals",
            enabled: form.customerEnabled,
            block: form.customerBlock,
            reward: form.customerReward,
            repeat: form.customerRepeat,
            who: "Customers",
            members: "invited friends",
            patch: (p: { enabled?: boolean; block?: string; reward?: string; repeat?: boolean }): Partial<SettingsForm> => ({
              ...(p.enabled !== undefined ? { customerEnabled: p.enabled } : {}),
              ...(p.block !== undefined ? { customerBlock: p.block } : {}),
              ...(p.reward !== undefined ? { customerReward: p.reward } : {}),
              ...(p.repeat !== undefined ? { customerRepeat: p.repeat } : {}),
            }),
          },
          {
            key: "ambassador",
            title: "Ambassadors",
            enabled: form.ambassadorEnabled,
            block: form.ambassadorBlock,
            reward: form.ambassadorReward,
            repeat: form.ambassadorRepeat,
            who: "Ambassadors",
            members: "qualified members",
            patch: (p: { enabled?: boolean; block?: string; reward?: string; repeat?: boolean }): Partial<SettingsForm> => ({
              ...(p.enabled !== undefined ? { ambassadorEnabled: p.enabled } : {}),
              ...(p.block !== undefined ? { ambassadorBlock: p.block } : {}),
              ...(p.reward !== undefined ? { ambassadorReward: p.reward } : {}),
              ...(p.repeat !== undefined ? { ambassadorRepeat: p.repeat } : {}),
            }),
          },
        ] as const
      ).map((g) => (
        <fieldset key={g.key} className="space-y-4 border-t border-metal-100 pt-5">
          <legend className="sr-only">{g.title}</legend>
          <div className="flex items-center justify-between gap-3">
            <div className="text-sm font-semibold text-metal-900">{g.title}</div>
            <div className="flex items-center gap-2.5">
              <span className={`text-xs font-semibold ${g.enabled ? "text-emerald-700" : "text-metal-500"}`}>{g.enabled ? "On" : "Off"}</span>
              <Switch checked={g.enabled} onToggle={() => set(g.patch({ enabled: !g.enabled }))} label={`${g.title}: rewards on`} />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={`rs-${g.key}-block`} className="label">Block size (members)</label>
              <input id={`rs-${g.key}-block`} type="number" inputMode="numeric" min="1" step="1" value={g.block} onChange={(e) => set(g.patch({ block: e.target.value }))} className="input-field tabular-nums" required />
            </div>
            <div>
              <label htmlFor={`rs-${g.key}-reward`} className="label">Reward per block (FCFA)</label>
              <input id={`rs-${g.key}-reward`} type="number" inputMode="numeric" min="0" step="1" value={g.reward} onChange={(e) => set(g.patch({ reward: e.target.value }))} className="input-field tabular-nums" required />
            </div>
          </div>
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-metal-50 px-3 py-2.5 ring-1 ring-metal-100">
            <span className="text-sm text-metal-800">Repeat for every further block</span>
            <Switch checked={g.repeat} onToggle={() => set(g.patch({ repeat: !g.repeat }))} label={`${g.title}: repeat for every further block`} />
          </label>
          <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900 ring-1 ring-emerald-600/15">
            {g.enabled ? ruleSentence(g.who, g.members, g.block, g.reward, g.repeat, form.minDeposit) : `${g.who} earn no new rewards while this is off.`}
          </p>
        </fieldset>
      ))}

      <div className="border-t border-metal-100 pt-5">
        <button type="submit" disabled={saving} className="btn-primary w-full">
          {saving ? "Saving…" : "Save settings"}
        </button>
        <NoticeBox notice={notice} />
      </div>
    </form>
  );
}

/** Same rule as the register page; the server checks it again. */
const MIN_PASSWORD = 8;

/** Letters and digits that can't be mistaken for one another when read out or retyped. */
const PW_LOWER = "abcdefghjkmnpqrstuvwxyz";
const PW_UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const PW_DIGITS = "23456789";

function pick(chars: string, random: number): string {
  return chars.charAt(random % chars.length);
}

/** A readable 10-character password: unambiguous letters and digits, at least one of each kind. */
function generatePassword(): string {
  const bytes = new Uint32Array(19);
  crypto.getRandomValues(bytes);
  const all = PW_LOWER + PW_UPPER + PW_DIGITS;
  const chars = [pick(PW_UPPER, bytes[0]), pick(PW_LOWER, bytes[1]), pick(PW_DIGITS, bytes[2])];
  for (let i = 3; i < 10; i++) chars.push(pick(all, bytes[i]));
  // Fisher-Yates shuffle, so the guaranteed kinds aren't always first.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = bytes[10 + i - 1] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join("");
}

/** Spaces removed and upper-cased, like the database; "" when blank. */
function cleanCode(value: string): string {
  return value.replace(/\s/g, "").toUpperCase();
}

const CODE_RULE = /^[A-Z0-9]{4,16}$/;

/** Country (enabled ones) + national number, normalised with the register page's rules. */
function PhoneInputs({
  id,
  country,
  onCountry,
  value,
  onChange,
  countries,
}: {
  id: string;
  country: Country;
  onCountry: (c: Country) => void;
  value: string;
  onChange: (v: string) => void;
  countries: Country[];
}) {
  return (
    <div>
      <label htmlFor={id} className="label">Phone number</label>
      <div className="flex gap-2">
        <label htmlFor={`${id}-country`} className="sr-only">Country</label>
        <select
          id={`${id}-country`}
          value={country.iso}
          onChange={(e) => onCountry(countries.find((c: Country) => c.iso === e.target.value) ?? countries[0] ?? DEFAULT_COUNTRY)}
          className="input-field w-28! shrink-0 text-sm"
        >
          {countries.map((c: Country) => (
            <option key={c.iso} value={c.iso}>
              {c.iso} +{c.dial}
            </option>
          ))}
        </select>
        <input
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="input-field min-w-0 flex-1 tabular-nums"
          placeholder={country.iso === "CM" ? "6 90 12 34 56" : "Phone number"}
          required
        />
      </div>
    </div>
  );
}

function phoneError(country: Country, value: string): string | null {
  const check = checkCountryPhone(country, value);
  if (check.ok) return null;
  return check.reason === "foreign" ? `This number doesn't start with +${country.dial}. Pick its country first.` : `Enter a valid ${country.name} number.`;
}

/** Password with show / hide and a "Generate" button (a readable 10-character password). */
function PasswordInput({ id, value, onChange, label = "Password" }: { id: string; value: string; onChange: (v: string) => void; label?: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <input
            id={id}
            type={visible ? "text" : "password"}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            autoComplete="new-password"
            spellCheck={false}
            className="input-field pr-16 font-mono tabular-nums"
            aria-describedby={`${id}-hint`}
            required
            minLength={MIN_PASSWORD}
          />
          <button
            type="button"
            onClick={() => setVisible((shown: boolean) => !shown)}
            aria-pressed={visible}
            aria-label={visible ? "Hide password" : "Show password"}
            className="absolute inset-y-1 right-1 rounded-lg px-2.5 text-xs font-semibold text-metal-600 hover:bg-metal-50 hover:text-metal-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/40"
          >
            {visible ? "Hide" : "Show"}
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            onChange(generatePassword());
            setVisible(true);
          }}
          className={`${rowBtn("neutral")} min-h-11 shrink-0 px-3!`}
        >
          Generate
        </button>
      </div>
      <FieldHint id={`${id}-hint`}>At least {MIN_PASSWORD} characters. &quot;Generate&quot; makes a readable 10-character one.</FieldHint>
    </div>
  );
}

/** Login details to send the ambassador privately, copied in one tap. */
function CredentialsBox({ phone, password, title }: { phone: string; password: string; title: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    const text = `Nexis Invest\nNumber: ${formatPhone(phone)}\nPassword: ${password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div role="status" className="mt-3 rounded-xl bg-emerald-50 p-3.5 text-sm text-emerald-900 ring-1 ring-emerald-600/15">
      <p className="font-semibold">{title}</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-emerald-800">Number</dt>
        <dd className="font-mono tabular-nums">{formatPhone(phone)}</dd>
        <dt className="text-emerald-800">Password</dt>
        <dd className="break-all font-mono">{password}</dd>
      </dl>
      <p className="mt-2.5 text-xs leading-relaxed">
        Share these with the ambassador privately (a direct message or in person, never a group) and don&apos;t keep a copy. They sign in on the normal login page and can change the password in Profile.
      </p>
      <button type="button" onClick={copy} className={`${rowBtn("approve")} mt-2.5`}>
        {copied ? "Copied" : "Copy login details"}
      </button>
    </div>
  );
}

async function postAccounts(body: Record<string, unknown>): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  try {
    const res = await fetch("/api/admin/ambassadors", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    let data: Record<string, unknown> = {};
    try {
      data = (await res.json()) as Record<string, unknown>;
    } catch {
      data = { message: `The server answered ${res.status}. Try again.` };
    }
    return { ok: res.ok && data.ok === true, data };
  } catch {
    return { ok: false, data: { message: "Network error. Check the connection and try again." } };
  }
}

/** Main way in: the admin creates the ambassador's account (ambassadors never sign up themselves). */
function CreateAmbassadorCard({ onCreated }: { onCreated: () => void }) {
  const { countries } = useEnabledCountries();
  const [fullName, setFullName] = useState("");
  const [country, setCountry] = useState<Country>(DEFAULT_COUNTRY);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [done, setDone] = useState<{ phone: string; password: string; code: string | null } | null>(null);

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setDone(null);
    const name = fullName.trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 80) {
      setNotice({ tone: "error", text: "Enter the full name (2 to 80 characters)." });
      return;
    }
    const check = checkCountryPhone(country, phone);
    if (!check.ok) {
      setNotice({ tone: "error", text: phoneError(country, phone) ?? "Enter a valid phone number." });
      return;
    }
    if (password.length < MIN_PASSWORD) {
      setNotice({ tone: "error", text: `The password needs at least ${MIN_PASSWORD} characters.` });
      return;
    }
    const cleaned = cleanCode(code);
    if (cleaned && !CODE_RULE.test(cleaned)) {
      setNotice({ tone: "error", text: "A code is 4 to 16 letters (A-Z) or digits." });
      return;
    }
    setBusy(true);
    setNotice(null);
    const res = await postAccounts({ action: "create", full_name: name, phone: check.e164, password, code: cleaned || null });
    setBusy(false);
    if (!res.ok) {
      setNotice({ tone: "error", text: typeof res.data.message === "string" ? res.data.message : "Account NOT created. Try again." });
      if (res.data.account_created === true) onCreated();
      return;
    }
    const newCode = typeof res.data.referral_code === "string" ? res.data.referral_code : null;
    setNotice(null);
    setDone({ phone: check.e164, password, code: newCode });
    setFullName("");
    setPhone("");
    setPassword("");
    setCode("");
    onCreated();
  }

  return (
    <form onSubmit={create} className="card space-y-4" aria-labelledby="create-title" autoComplete="off">
      <div>
        <h2 id="create-title" className="text-sm font-semibold text-metal-900">Create ambassador account</h2>
        <p className="mt-1 text-sm text-metal-500">
          Ambassadors don&apos;t sign up themselves. Their app only tracks the members they bring and their rewards: no machines, casino or deposits.
        </p>
      </div>
      <div>
        <label htmlFor="ca-name" className="label">Full name</label>
        <input id="ca-name" type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} className="input-field" maxLength={80} autoCapitalize="words" required />
      </div>
      <PhoneInputs id="ca-phone" country={country} onCountry={setCountry} value={phone} onChange={setPhone} countries={countries} />
      <PasswordInput id="ca-password" value={password} onChange={setPassword} />
      <div>
        <label htmlFor="ca-code" className="label">Custom code (optional)</label>
        <input id="ca-code" type="text" value={code} onChange={(e) => setCode(e.target.value)} className="input-field font-mono uppercase placeholder:normal-case" placeholder="e.g. DOUALA1" maxLength={16} aria-describedby="ca-code-hint" spellCheck={false} autoCapitalize="characters" />
        <FieldHint id="ca-code-hint">4 to 16 letters or digits. Blank = a random code.</FieldHint>
      </div>
      <button type="submit" disabled={busy} className="btn-gold w-full text-sm py-2.5!">
        {busy ? "Creating…" : "Create ambassador account"}
      </button>
      <NoticeBox notice={notice} />
      {done && <CredentialsBox phone={done.phone} password={done.password} title={`Account created${done.code ? ` · code ${done.code}` : ""}.`} />}
    </form>
  );
}

/** Second, smaller way in: an existing customer account becomes an ambassador. */
function PromoteAmbassadorCard({ onAdded }: { onAdded: () => void }) {
  const { countries } = useEnabledCountries();
  const [country, setCountry] = useState<Country>(DEFAULT_COUNTRY);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const check = checkCountryPhone(country, phone);
    if (!check.ok) {
      setNotice({ tone: "error", text: phoneError(country, phone) ?? "Enter a valid phone number." });
      return;
    }
    const cleaned = cleanCode(code);
    if (cleaned && !CODE_RULE.test(cleaned)) {
      setNotice({ tone: "error", text: "A code is 4 to 16 letters (A-Z) or digits." });
      return;
    }
    setBusy(true);
    setNotice(null);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("admin_set_ambassador", {
      p_phone: check.e164,
      p_enabled: true,
      p_code: cleaned || null,
    });
    setBusy(false);
    if (error) {
      setNotice({ tone: "error", text: `Not promoted: ${error.message}` });
      return;
    }
    const result = (data && typeof data === "object" ? data : {}) as { referral_code?: string | null };
    setNotice({
      tone: "ok",
      text: `${formatPhone(check.e164)} is now an ambassador${result.referral_code ? ` with code ${result.referral_code}` : ""}. Their password is unchanged.`,
    });
    setPhone("");
    setCode("");
    onAdded();
  }

  return (
    <details className="card group py-4!">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-metal-800 [&::-webkit-details-marker]:hidden">
        Promote an existing account by phone
        <AdminIcon name="arrow-right" className="h-4 w-4 text-metal-400 transition-transform group-open:rotate-90" />
      </summary>
      <form onSubmit={add} className="mt-3 space-y-4">
        <p className="text-sm text-metal-500">For someone who already has a customer account. They keep their password and their wallet.</p>
        <PhoneInputs id="pa-phone" country={country} onCountry={setCountry} value={phone} onChange={setPhone} countries={countries} />
        <div>
          <label htmlFor="pa-code" className="label">Custom code (optional)</label>
          <input id="pa-code" type="text" value={code} onChange={(e) => setCode(e.target.value)} className="input-field font-mono uppercase placeholder:normal-case" placeholder="e.g. DOUALA1" maxLength={16} aria-describedby="pa-code-hint" spellCheck={false} autoCapitalize="characters" />
          <FieldHint id="pa-code-hint">Blank keeps their current code.</FieldHint>
        </div>
        <button type="submit" disabled={busy} className={`${rowBtn("neutral")} min-h-10 w-full`}>
          {busy ? "Promoting…" : "Make ambassador"}
        </button>
        <NoticeBox notice={notice} />
      </form>
    </details>
  );
}

/** Inline "Reset password" for one ambassador, under the list. */
function ResetPasswordPanel({ ambassador, onClose }: { ambassador: AmbassadorRow; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [done, setDone] = useState<string | null>(null);
  const name = ambassador.full_name || formatPhone(ambassador.phone) || "this ambassador";

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (password.length < MIN_PASSWORD) {
      setNotice({ tone: "error", text: `The password needs at least ${MIN_PASSWORD} characters.` });
      return;
    }
    setBusy(true);
    setNotice(null);
    const res = await postAccounts({ action: "reset_password", user_id: ambassador.user_id, password });
    setBusy(false);
    if (!res.ok) {
      setNotice({ tone: "error", text: typeof res.data.message === "string" ? res.data.message : "Password NOT changed. Try again." });
      return;
    }
    setDone(password);
    setPassword("");
  }

  return (
    <form onSubmit={save} className="card space-y-4" aria-labelledby="reset-title" autoComplete="off">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="reset-title" className="truncate text-sm font-semibold text-metal-900">Reset password: {name}</h2>
          <p className="mt-0.5 text-xs text-metal-500 tabular-nums">{formatPhone(ambassador.phone) || "—"}</p>
        </div>
        <button type="button" onClick={onClose} className={rowBtn("neutral")}>
          Close
        </button>
      </div>
      {!done && (
        <>
          <PasswordInput id={`rp-${ambassador.user_id}`} value={password} onChange={setPassword} label="New password" />
          <button type="submit" disabled={busy} className="btn-gold w-full text-sm py-2.5! sm:w-auto">
            {busy ? "Saving…" : "Set new password"}
          </button>
        </>
      )}
      <NoticeBox notice={notice} />
      {done && ambassador.phone && <CredentialsBox phone={ambassador.phone} password={done} title="Password changed." />}
    </form>
  );
}

function MembersPanel({ ambassador, onClose }: { ambassador: AmbassadorRow; onClose: () => void }) {
  const [rows, setRows] = useState<MemberRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setRows(null);
    setError(null);
    (async () => {
      const supabase = createClient();
      const { data, error: err } = await supabase.rpc("admin_list_referrals", { p_referrer_id: ambassador.user_id });
      if (cancelled) return;
      if (err) {
        setError(err.message);
        setRows([]);
        return;
      }
      setRows(Array.isArray(data) ? (data as MemberRow[]) : []);
    })();
    return () => {
      cancelled = true;
    };
  }, [ambassador.user_id]);

  const name = ambassador.full_name || formatPhone(ambassador.phone) || "Ambassador";

  return (
    <section className="card p-0! overflow-hidden" aria-labelledby="members-title">
      <div className="flex items-start justify-between gap-3 border-b border-metal-100 px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <h2 id="members-title" className="truncate text-sm font-semibold text-metal-900">Members brought by {name}</h2>
          <p className="mt-0.5 text-xs text-metal-500 tabular-nums">
            {n(ambassador.invited_count)} joined · {n(ambassador.qualified_count)} qualified
          </p>
        </div>
        <button type="button" onClick={onClose} className={rowBtn("neutral")}>
          Close
        </button>
      </div>
      {rows === null ? (
        <Spinner />
      ) : error ? (
        <p className="px-5 py-6 text-sm text-red-700">Could not load members: {error}</p>
      ) : rows.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-metal-500">No members yet.</p>
      ) : (
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Member</th>
                <th>Phone</th>
                <th>Joined</th>
                <th>First deposit</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m: MemberRow) => (
                <tr key={m.user_id}>
                  <td className="font-medium text-metal-900">{m.full_name || "—"}</td>
                  <td className="whitespace-nowrap tabular-nums">{formatPhone(m.phone) || "—"}</td>
                  <td className="whitespace-nowrap">{m.joined_at ? formatDate(m.joined_at) : "—"}</td>
                  <td className="whitespace-nowrap">
                    {m.qualified_at ? (
                      <span className="inline-flex flex-wrap items-center gap-2">
                        <span className="badge-success">Qualified</span>
                        <span className="tabular-nums text-metal-700">
                          {m.first_deposit_cents !== null ? formatMoney(n(m.first_deposit_cents)) : ""} · {formatDate(m.qualified_at)}
                        </span>
                      </span>
                    ) : m.first_deposit_cents !== null && n(m.first_deposit_cents) > 0 ? (
                      <span className="inline-flex items-center gap-2">
                        <span className="badge-warning">Below minimum</span>
                        <span className="tabular-nums text-metal-700">{formatMoney(n(m.first_deposit_cents))}</span>
                      </span>
                    ) : (
                      <span className="badge-neutral">Not yet</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Effective earnings terms of an ambassador: their own (custom) or the programme default. */
function effectiveTerms(a: AmbassadorRow, settings: ProgramSettings | null): { block: number | null; rewardCents: number | null; custom: boolean } {
  const customBlock = a.custom_block_size === null || a.custom_block_size === undefined ? null : n(a.custom_block_size);
  const customReward = a.custom_reward_cents === null || a.custom_reward_cents === undefined ? null : n(a.custom_reward_cents);
  return {
    block: customBlock ?? (settings ? n(settings.ambassador_block_size) : null),
    rewardCents: customReward ?? (settings ? n(settings.ambassador_reward_cents) : null),
    custom: customBlock !== null || customReward !== null,
  };
}

/** Per-ambassador earnings: block size and reward; a blank field follows the programme default. */
function TermsDialog({
  ambassador,
  settings,
  onClose,
  onSaved,
}: {
  ambassador: AmbassadorRow;
  settings: ProgramSettings | null;
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const [block, setBlock] = useState(
    ambassador.custom_block_size === null || ambassador.custom_block_size === undefined ? "" : String(n(ambassador.custom_block_size))
  );
  const [reward, setReward] = useState(
    ambassador.custom_reward_cents === null || ambassador.custom_reward_cents === undefined ? "" : String(Math.round(n(ambassador.custom_reward_cents) / 100))
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = ambassador.full_name || formatPhone(ambassador.phone) || "this ambassador";
  const defBlock = settings ? n(settings.ambassador_block_size) : null;
  const defReward = settings ? n(settings.ambassador_reward_cents) : null;

  const b = francsOrBlank(block, 1);
  const rw = francsOrBlank(reward, 0);
  const invalid = Number.isNaN(b) || Number.isNaN(rw) || (b !== null && b > 1000);
  const effBlock = b === null ? defBlock : b;
  const effReward = rw === null ? defReward : rw * 100;
  const rule = "Block size: a whole number from 1 to 1000. Reward: whole francs, 0 or more.";
  const preview = invalid
    ? rule
    : effBlock !== null && effReward !== null
      ? `${name} earns ${formatMoney(effReward)} for every ${effBlock} qualified members${
          settings && !settings.ambassador_repeat ? " (once: repeat is off in the programme settings)" : ""
        }.`
      : "Blank fields follow the programme default.";

  async function send(blockSize: number | null, rewardCents: number | null, done: string) {
    setBusy(true);
    setError("");
    const supabase = createClient();
    const { error: err } = await supabase.rpc("admin_set_ambassador_terms", {
      p_user_id: ambassador.user_id,
      p_block_size: blockSize,
      p_reward_cents: rewardCents,
    });
    setBusy(false);
    if (err) {
      setError(isMissing(err) ? "This needs the database update (migration 0019) first. Nothing was saved." : `Terms NOT saved: ${err.message}`);
      return;
    }
    onSaved(done);
    onClose();
  }

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (invalid) {
      setError(`${rule} Nothing was saved.`);
      return;
    }
    send(b, rw === null ? null : rw * 100, `Earnings for ${name} saved.`);
  }

  return (
    <AdminDialog
      title={`Earnings: ${name}`}
      description="Rewards already paid don't change. New qualified members count towards these terms."
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={save} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="tm-block" className="label">Block size (members)</label>
            <input
              id="tm-block"
              type="number"
              inputMode="numeric"
              min="1"
              max="1000"
              step="1"
              value={block}
              onChange={(e) => setBlock(e.target.value)}
              className="input-field tabular-nums"
              placeholder={defBlock !== null ? `Default: ${defBlock}` : "Default"}
              disabled={busy}
            />
            <FieldHint>Blank = programme default{defBlock !== null ? ` (${defBlock})` : ""}.</FieldHint>
          </div>
          <div>
            <label htmlFor="tm-reward" className="label">Reward per block (FCFA)</label>
            <input
              id="tm-reward"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={reward}
              onChange={(e) => setReward(e.target.value)}
              className="input-field tabular-nums"
              placeholder={defReward !== null ? `Default: ${Math.round(defReward / 100)}` : "Default"}
              disabled={busy}
            />
            <FieldHint>Blank = programme default{defReward !== null ? ` (${formatMoney(defReward)})` : ""}.</FieldHint>
          </div>
        </div>
        <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900 ring-1 ring-emerald-600/15">{preview}</p>
        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700 ring-1 ring-red-600/15">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-metal-100 pt-4">
          <button type="button" disabled={busy} onClick={() => send(null, null, `${name} now follows the programme default.`)} className={rowBtn("neutral")}>
            Use default
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} disabled={busy} className="btn-secondary text-sm py-2!">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="btn-gold text-sm py-2!">
              {busy ? "Saving…" : "Save terms"}
            </button>
          </div>
        </div>
      </form>
    </AdminDialog>
  );
}

/** Earnings cell: effective terms, a default / custom chip and Edit. */
function TermsCell({ ambassador, settings, onEdit }: { ambassador: AmbassadorRow; settings: ProgramSettings | null; onEdit: () => void }) {
  const tm = effectiveTerms(ambassador, settings);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="whitespace-nowrap tabular-nums text-metal-900">
        {tm.block !== null && tm.rewardCents !== null ? `${formatMoney(tm.rewardCents)} per ${tm.block} members` : "Programme default"}
      </span>
      <span className={tm.custom ? "badge-warning" : "badge-neutral"}>{tm.custom ? "custom" : "default"}</span>
      <button
        type="button"
        onClick={onEdit}
        className={rowBtn("neutral")}
        aria-label={`Edit earnings of ${ambassador.full_name || formatPhone(ambassador.phone) || "this ambassador"}`}
      >
        Edit
      </button>
    </div>
  );
}

export default function AdminAmbassadorsPage() {
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [settings, setSettings] = useState<ProgramSettings | null>(null);
  const [ambassadors, setAmbassadors] = useState<AmbassadorRow[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AmbassadorRow | null>(null);
  const [editing, setEditing] = useState<{ userId: string; value: string } | null>(null);
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [rowNotice, setRowNotice] = useState<Notice>(null);
  const [resetFor, setResetFor] = useState<AmbassadorRow | null>(null);
  const [termsFor, setTermsFor] = useState<AmbassadorRow | null>(null);
  const [limitsFor, setLimitsFor] = useState<AmbassadorRow | null>(null);

  useEffect(() => {
    load();
  }, []);

  async function loadSettings() {
    const supabase = createClient();
    const { data, error } = await supabase.from("referral_settings").select("*").eq("id", 1).maybeSingle();
    if (error && isMissing(error)) setMissing(true);
    setSettings(error || !data ? null : (data as ProgramSettings));
  }

  async function loadAmbassadors() {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("admin_list_ambassadors");
    if (error) {
      if (isMissing(error)) setMissing(true);
      setListError(error.message);
      setAmbassadors([]);
      return;
    }
    setListError(null);
    const rows = Array.isArray(data) ? (data as AmbassadorRow[]) : [];
    setAmbassadors(rows);
    // Keep the drill-down in step with the refreshed figures.
    setSelected((prev: AmbassadorRow | null) => (prev ? rows.find((a: AmbassadorRow) => a.user_id === prev.user_id) ?? null : null));
  }

  async function load() {
    await Promise.all([loadSettings(), loadAmbassadors()]);
    setLoading(false);
  }

  async function saveCode(a: AmbassadorRow) {
    if (!editing) return;
    // Blank = a new random code (admin_set_referral_code).
    const value = editing.value.replace(/s/g, "").toUpperCase();
    if (value && !/^[A-Z0-9]{4,16}$/.test(value)) {
      setRowNotice({ tone: "error", text: "A code is 4 to 16 letters (A-Z) or digits, or blank for a new random one." });
      return;
    }
    setRowBusy(a.user_id);
    setRowNotice(null);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("admin_set_referral_code", { p_user_id: a.user_id, p_code: value || null });
    setRowBusy(null);
    if (error) {
      setRowNotice({ tone: "error", text: `Code NOT changed: ${error.message}` });
      return;
    }
    setEditing(null);
    setRowNotice({ tone: "ok", text: `Code set to ${typeof data === "string" && data ? data : value}. Links with the old code no longer work.` });
    loadAmbassadors();
  }

  async function removeRole(a: AmbassadorRow) {
    const name = a.full_name || formatPhone(a.phone) || "this account";
    if (!a.phone) {
      setRowNotice({ tone: "error", text: "This ambassador has no phone number on file, so the role can't be removed here." });
      return;
    }
    if (!window.confirm(`Remove the ambassador role from ${name}? The account becomes a regular customer account again.`)) return;
    setRowBusy(a.user_id);
    setRowNotice(null);
    const supabase = createClient();
    const { error } = await supabase.rpc("admin_set_ambassador", { p_phone: a.phone, p_enabled: false, p_code: null });
    setRowBusy(null);
    if (error) {
      setRowNotice({ tone: "error", text: `Role NOT removed: ${error.message}` });
      return;
    }
    if (selected?.user_id === a.user_id) setSelected(null);
    if (resetFor?.user_id === a.user_id) setResetFor(null);
    setRowNotice({ tone: "ok", text: `${name} is no longer an ambassador.` });
    loadAmbassadors();
  }

  if (loading) return <Spinner />;

  return (
    <div>
      <div className="page-header">
        <h1>Ambassadors</h1>
        <p>Referral rewards, ambassadors and the members they bring.</p>
      </div>

      {missing && (
        <div role="status" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          The referral programme isn&apos;t on the database yet (migration <span className="font-mono">0019_referrals.sql</span>). This page works once it has been applied.
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section aria-labelledby="list-title">
            <div className="mb-3 flex items-center justify-between gap-3">
              <SectionTitle className="!mb-0">
                <span id="list-title">Ambassadors ({ambassadors.length})</span>
              </SectionTitle>
              <button type="button" onClick={() => loadAmbassadors()} className={rowBtn("neutral")}>
                Refresh
              </button>
            </div>
            {rowNotice && (
              <div className="mb-3">
                <NoticeBox notice={rowNotice} />
              </div>
            )}
            {listError && !missing ? (
              <EmptyState>Could not load ambassadors: {listError}</EmptyState>
            ) : ambassadors.length === 0 ? (
              <EmptyState>No ambassadors yet. Create the first account on the right.</EmptyState>
            ) : (
              <div className="card p-0! table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Ambassador</th>
                      <th>Code</th>
                      <th>Earnings</th>
                      <th className="text-right">Invited</th>
                      <th className="text-right">Qualified</th>
                      <th className="text-right">Rewards paid</th>
                      <th className="text-right">Balance</th>
                      <th className="text-right">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {ambassadors.map((a: AmbassadorRow) => {
                      const isSelected = selected?.user_id === a.user_id;
                      const isEditing = editing?.userId === a.user_id;
                      const busy = rowBusy === a.user_id;
                      return (
                        <tr key={a.user_id} className={isSelected ? "[&>td]:bg-amber-50" : ""}>
                          <td>
                            <div className="font-medium text-metal-900">{a.full_name || "—"}</div>
                            <div className="text-xs tabular-nums text-metal-500">
                              {formatPhone(a.phone) || "—"}
                              {a.became_ambassador_at ? ` · since ${formatDate(a.became_ambassador_at)}` : ""}
                            </div>
                          </td>
                          <td>
                            {isEditing ? (
                              <form
                                className="flex items-center gap-1.5"
                                onSubmit={(e: FormEvent<HTMLFormElement>) => {
                                  e.preventDefault();
                                  saveCode(a);
                                }}
                              >
                                <label htmlFor={`code-${a.user_id}`} className="sr-only">New code</label>
                                <input
                                  id={`code-${a.user_id}`}
                                  value={editing.value}
                                  onChange={(e) => setEditing({ userId: a.user_id, value: e.target.value })}
                                  className="input-field !min-h-9 w-32 !px-2.5 !py-1.5 font-mono text-sm uppercase"
                                  maxLength={16}
                                  placeholder="Blank = random"
                                  spellCheck={false}
                                  autoFocus
                                />
                                <button type="submit" disabled={busy} className={rowBtn("approve")}>
                                  Save
                                </button>
                                <button type="button" onClick={() => setEditing(null)} className={rowBtn("neutral")}>
                                  Cancel
                                </button>
                              </form>
                            ) : a.referral_code ? (
                              <span className="rounded bg-amber-50 px-2 py-0.5 font-mono font-semibold text-metal-900 ring-1 ring-amber-200">{a.referral_code}</span>
                            ) : (
                              <span className="text-metal-400">—</span>
                            )}
                          </td>
                          <td>
                            <TermsCell ambassador={a} settings={settings} onEdit={() => setTermsFor(a)} />
                          </td>
                          <td className="text-right tabular-nums">{n(a.invited_count)}</td>
                          <td className="text-right tabular-nums">{n(a.qualified_count)}</td>
                          <td className="whitespace-nowrap text-right tabular-nums font-medium text-metal-900">{formatMoney(n(a.rewards_total_cents))}</td>
                          <td className="whitespace-nowrap text-right tabular-nums">{formatMoney(n(a.balance_cents))}</td>
                          <td className="text-right">
                            <div className="flex flex-wrap justify-end gap-1.5">
                              <button type="button" onClick={() => setSelected(isSelected ? null : a)} aria-pressed={isSelected} className={rowBtn(isSelected ? "amber" : "neutral")}>
                                Members
                              </button>
                              {!isEditing && (
                                <button type="button" onClick={() => setEditing({ userId: a.user_id, value: a.referral_code ?? "" })} className={rowBtn("neutral")}>
                                  Set code
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setResetFor(resetFor?.user_id === a.user_id ? null : a)}
                                aria-pressed={resetFor?.user_id === a.user_id}
                                className={rowBtn(resetFor?.user_id === a.user_id ? "amber" : "neutral")}
                              >
                                Reset password
                              </button>
                              <button type="button" onClick={() => setLimitsFor(a)} className={rowBtn("neutral")}>
                                Limits
                              </button>
                              <button type="button" disabled={busy} onClick={() => removeRole(a)} className={rowBtn("danger")}>
                                Remove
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
          </section>

          {termsFor && (
            <TermsDialog
              key={termsFor.user_id}
              ambassador={termsFor}
              settings={settings}
              onClose={() => setTermsFor(null)}
              onSaved={(text: string) => {
                setRowNotice({ tone: "ok", text });
                loadAmbassadors();
              }}
            />
          )}
          {limitsFor && (
            <WithdrawalLimitsDialog
              key={limitsFor.user_id}
              userId={limitsFor.user_id}
              name={limitsFor.full_name || formatPhone(limitsFor.phone) || "this ambassador"}
              onClose={() => setLimitsFor(null)}
              onSaved={() => setRowNotice({ tone: "ok", text: "Withdrawal limits saved." })}
            />
          )}
          {resetFor && <ResetPasswordPanel key={resetFor.user_id} ambassador={resetFor} onClose={() => setResetFor(null)} />}
          {selected && <MembersPanel ambassador={selected} onClose={() => setSelected(null)} />}
        </div>

        <div className="space-y-6">
          <CreateAmbassadorCard onCreated={() => loadAmbassadors()} />
          <PromoteAmbassadorCard onAdded={() => loadAmbassadors()} />
          <SettingsCard initial={settings} onSaved={() => loadSettings()} />
        </div>
      </div>
    </div>
  );
}
