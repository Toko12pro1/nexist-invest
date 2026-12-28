import { createClient } from "@/lib/supabase/server";
import { formatPhone } from "@/lib/phone";
import { resolveOperator } from "@/components/brand/PaymentLogo";
import { getCountrySmsConfig } from "@/lib/sms/parsers";
import { accountNumbers } from "@/lib/sms/merchants";
import { merchantMsisdns } from "@/lib/sms/signature";
import { FEATURE_FLAG_ORDER, featureFlagInfo } from "./feature-flags";

/**
 * SERVER-ONLY. The launch checklist on Admin > Overview.
 *
 * Reads with the signed-in admin's own session (RLS: every table used here is
 * readable by is_admin(), see 0001 / 0004 / 0008 / 0010), never with the
 * service-role key. Server secrets are reported as set / not set only; their
 * values never leave this file.
 */

export type CheckStatus = "ok" | "warn" | "fail";

export type CheckLink = { href: string; label: string; external?: boolean };

export type CheckItem = {
  label: string;
  /** Short pill text, e.g. "On", "Missing", "+237 6 90 00 00 01". */
  state: string;
  tone: CheckStatus | "neutral";
  note?: string;
};

export type LaunchCheck = {
  id: string;
  title: string;
  status: CheckStatus;
  /** What the check found, one line. */
  found: string;
  /** What to do about it, one line. Null when there is nothing to do. */
  fix: string | null;
  items?: CheckItem[];
  link: CheckLink | null;
};

/** The phone pings every 15 minutes; two missed pings = stale (same rule as Admin > Payments). */
const HEARTBEAT_STALE_MINUTES = 30;

/** Accounts created by supabase/seed_demo.sql (the demo admin and the demo investor). */
const SEED_DEMO_PHONES = ["+237690000001", "+237690000002"];

/**
 * full_name patterns (ilike) of demo and UI-test accounts. "Nexis Admin" is
 * deliberately absent: seed_admin.sql gives the owner's real admin that name.
 */
const DEMO_NAME_PATTERNS = ["ui test%", "demo investor"];

/** Methods created before 0010 have no country_iso; they are Cameroon's. */
const LEGACY_COUNTRY = "CM";

const VERCEL_ENV_LINK: CheckLink = { href: "https://vercel.com/dashboard", label: "Open Vercel", external: true };

const SETTINGS_METHODS = "/admin/settings#payment-methods-title";

type MethodRow = {
  code: string;
  label: string | null;
  operator: string | null;
  country_iso?: string | null;
  account_number: string | null;
  deposits_enabled: boolean | null;
  ussd_template?: string | null;
};

type CountryRow = { iso2: string; name: string; enabled: boolean };

type DemoProfile = { id: string; full_name: string | null; phone: string | null; role: string | null };

function envIsSet(value: string | undefined): boolean {
  return typeof value === "string" && value.trim() !== "";
}

/** https://<ref>.supabase.co -> a page of that project's dashboard, or null. */
function supabaseDashboard(path: string): string | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return null;
  try {
    const match = /^([a-z0-9]+)\.supabase\.co$/.exec(new URL(url).hostname);
    return match ? `https://supabase.com/dashboard/project/${match[1]}/${path}` : null;
  } catch {
    return null;
  }
}

function describeAge(minutes: number): string {
  if (minutes < 1) return "just now";
  if (minutes === 1) return "1 minute ago";
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours === 1) return "1 hour ago";
  if (hours < 24) return `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

function listNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function couldNotCheck(id: string, title: string, what: string, message: string, link: CheckLink | null): LaunchCheck {
  return {
    id,
    title,
    status: "warn",
    found: `Could not read ${what}: ${message}`,
    fix: "Reload the page. If it keeps failing, check that every migration has been run in Supabase.",
    link,
  };
}

export async function getLaunchChecks(): Promise<LaunchCheck[] | null> {
  const supabase = await createClient();

  // Admin pages are already gated by the middleware; check again here because
  // this report describes the server's configuration.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  // The role check runs alongside the reads (RLS limits those anyway); nothing
  // is returned unless it says admin.
  const [meRes, heartbeatRes, methodsRes, countriesRes, flagsRes, activeMachinesRes, allMachinesRes, supportRes, demoByPhoneRes, demoByNameRes] =
    await Promise.all([
      supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
      supabase
        .from("sms_device_heartbeats")
        .select("device_id, last_seen_at, app_version, battery")
        .order("last_seen_at", { ascending: false })
        .limit(1),
      supabase.from("payment_methods").select("*").order("sort_order"),
      supabase.from("countries").select("iso2, name, enabled").order("sort_order"),
      supabase.from("feature_flags").select("key, enabled"),
      supabase.from("machines").select("id", { count: "exact", head: true }).eq("active", true),
      supabase.from("machines").select("id", { count: "exact", head: true }),
      supabase.from("site_settings").select("value").eq("key", "support_contact").maybeSingle(),
      supabase.from("profiles").select("id, full_name, phone, role").in("phone", SEED_DEMO_PHONES),
      supabase.from("profiles").select("id, full_name, phone, role").ilikeAnyOf("full_name", DEMO_NAME_PATTERNS),
    ]);
  if ((meRes.data as { role?: string } | null)?.role !== "admin") return null;

  const checks: LaunchCheck[] = [];

  // 1. Service-role key ------------------------------------------------------
  const serviceKeySet = envIsSet(process.env.SUPABASE_SERVICE_ROLE_KEY);
  checks.push({
    id: "service-role-key",
    title: "Server key for payment SMS (SUPABASE_SERVICE_ROLE_KEY)",
    status: serviceKeySet ? "ok" : "fail",
    found: serviceKeySet
      ? "Set on this server."
      : "Not set on this server: payment SMS and phone heartbeats cannot be saved, so no deposit is credited automatically.",
    fix: serviceKeySet
      ? null
      : "Vercel → Settings → Environment Variables: add SUPABASE_SERVICE_ROLE_KEY (from Supabase → Project Settings → API keys), then Redeploy.",
    link: serviceKeySet ? null : VERCEL_ENV_LINK,
  });

  // 2. Forwarder secret ------------------------------------------------------
  const secretSet = envIsSet(process.env.SMS_FORWARDER_SECRET);
  checks.push({
    id: "forwarder-secret",
    title: "Phone forwarder secret (SMS_FORWARDER_SECRET)",
    status: secretSet ? "ok" : "fail",
    found: secretSet
      ? "Set on this server. The phone app must use the same secret."
      : "Not set on this server: every SMS from the phone is refused and stays queued on the phone.",
    fix: secretSet
      ? null
      : "Vercel → Settings → Environment Variables: add SMS_FORWARDER_SECRET (the same secret as in the phone app), then Redeploy.",
    link: secretSet ? null : VERCEL_ENV_LINK,
  });

  // 3. SMS phone heartbeat ---------------------------------------------------
  const paymentsLink: CheckLink = { href: "/admin/payments", label: "Open Mobile Money" };
  if (heartbeatRes.error) {
    checks.push(couldNotCheck("sms-phone", "SMS phone connected", "the phone heartbeats", heartbeatRes.error.message, paymentsLink));
  } else {
    const beat = (heartbeatRes.data?.[0] ?? null) as
      | { device_id: string; last_seen_at: string; app_version: string | null; battery: number | null }
      | null;
    if (!beat) {
      checks.push({
        id: "sms-phone",
        title: "SMS phone connected",
        status: "fail",
        found: "Never: the forwarding phone has not checked in yet, so payment SMS cannot reach the site.",
        fix: "Install Nexis Forwarder on the phone with the merchant SIM, enter this site's address and the shared secret, then Save settings.",
        link: paymentsLink,
      });
    } else {
      const minutes = Math.max(0, Math.floor((Date.now() - new Date(beat.last_seen_at).getTime()) / 60000));
      const fresh = minutes < HEARTBEAT_STALE_MINUTES;
      const extras = [
        beat.app_version ? `app ${beat.app_version}` : null,
        typeof beat.battery === "number" ? `battery ${beat.battery}%` : null,
      ].filter((part: string | null): part is string => part !== null);
      checks.push({
        id: "sms-phone",
        title: "SMS phone connected",
        status: fresh ? "ok" : "warn",
        found: `Device ${beat.device_id} last checked in ${describeAge(minutes)}${extras.length ? ` (${extras.join(", ")})` : ""}.`,
        fix: fresh
          ? null
          : "Check the phone: switched on, with mobile data and battery, and Nexis Forwarder running (Status → Refresh status).",
        link: paymentsLink,
      });
    }
  }

  // 4 + 5. Payment methods ---------------------------------------------------
  const methods = (methodsRes.data ?? []) as MethodRow[];
  const countries = (countriesRes.data ?? []) as CountryRow[];
  const countryByIso = new Map<string, CountryRow>(countries.map((c: CountryRow) => [c.iso2, c]));
  const countryOf = (m: MethodRow): string => m.country_iso || LEGACY_COUNTRY;
  const countryName = (m: MethodRow): string => countryByIso.get(countryOf(m))?.name ?? countryOf(m);
  // A country the admin list cannot show (no countries table yet) counts as open.
  const countryOpen = (m: MethodRow): boolean => countryByIso.get(countryOf(m))?.enabled ?? countries.length === 0;
  const operatorOf = (m: MethodRow) => resolveOperator(m.code, m.operator);
  const hasNumber = (m: MethodRow): boolean => (m.account_number ?? "").trim() !== "";
  const methodName = (m: MethodRow): string => (m.label ?? "").trim() || m.code;

  // Mobile money only: those are the methods credited from the operator SMS.
  const depositMethods = methods.filter((m: MethodRow) => {
    const operator = operatorOf(m);
    return operator !== null && operator !== "bank" && Boolean(m.deposits_enabled);
  });
  const openMethods = depositMethods.filter(countryOpen);
  const missingOpen = openMethods.filter((m: MethodRow) => !hasNumber(m));

  if (methodsRes.error) {
    checks.push(couldNotCheck("merchant-numbers", "Merchant numbers", "the payment methods", methodsRes.error.message, {
      href: SETTINGS_METHODS,
      label: "Open Settings",
    }));
  } else {
    const items: CheckItem[] = depositMethods.map((m: MethodRow) => {
      if (!countryOpen(m)) {
        return {
          label: `${methodName(m)} · ${countryName(m)}`,
          state: hasNumber(m) ? (m.account_number ?? "").trim() : "Country off",
          tone: "neutral" as const,
          note: hasNumber(m) ? "Country off: hidden until you open sign-ups there." : "Not needed until you open sign-ups there.",
        };
      }
      return hasNumber(m)
        ? { label: `${methodName(m)} · ${countryName(m)}`, state: (m.account_number ?? "").trim(), tone: "ok" as const }
        : {
            label: `${methodName(m)} · ${countryName(m)}`,
            state: "Missing",
            tone: "fail" as const,
            note: "Hidden on the Deposit page until a number is entered.",
          };
    });

    // MERCHANT_MSISDNS is an optional extra allowlist: when set, an SMS that
    // prints the recipient (Orange does) must name a number from it as well.
    const envAllowlist = merchantMsisdns();
    const notAllowlisted: string[] = [];
    if (envAllowlist.length > 0) {
      for (const m of openMethods) {
        const config = getCountrySmsConfig(countryOf(m));
        if (!config || !hasNumber(m)) continue;
        for (const number of accountNumbers(m.account_number ?? "", config.toE164)) {
          if (envAllowlist.indexOf(number) < 0) notAllowlisted.push(`${formatPhone(number)} (${methodName(m)})`);
        }
      }
    }

    let status: CheckStatus;
    let found: string;
    let fix: string | null;
    let href = SETTINGS_METHODS;

    if (openMethods.length === 0) {
      status = "fail";
      found = "No mobile-money method takes deposits in a country that is open, so nobody can deposit.";
      fix = "Admin → Settings → Payment methods: switch on Accept deposits for MTN MoMo or Orange Money and enter its number.";
    } else if (missingOpen.length > 0) {
      status = "fail";
      found = `No merchant number for ${listNames(missingOpen.map((m: MethodRow) => `${methodName(m)} (${countryName(m)})`))}.`;
      fix = "Admin → Settings → Payment methods: type the number customers pay into Merchant / account number, then Save.";
      href = `/admin/settings#pm-${missingOpen[0].code}`;
    } else if (notAllowlisted.length > 0) {
      status = "warn";
      found = `MERCHANT_MSISDNS on the server does not list ${listNames(notAllowlisted)}: payments whose SMS shows that number are refused.`;
      fix = "Add the number to MERCHANT_MSISDNS in Vercel (or delete that optional variable), then Redeploy.";
    } else {
      status = "ok";
      found = `${openMethods.length} ${openMethods.length === 1 ? "method has its" : "methods have their"} merchant number.`;
      fix = null;
    }

    checks.push({
      id: "merchant-numbers",
      title: "Merchant numbers",
      status,
      found,
      fix,
      items,
      link: { href, label: "Open Settings" },
    });
  }

  // 5. Tap-to-pay codes (optional) -----------------------------------------
  if (!methodsRes.error) {
    const tapMethods = openMethods.filter((m: MethodRow) => {
      const operator = operatorOf(m);
      return operator === "mtn" || operator === "orange";
    });
    const columnExists = methods.length === 0 || methods.some((m: MethodRow) => "ussd_template" in m);
    const missingTap = tapMethods.filter((m: MethodRow) => (m.ussd_template ?? "").trim() === "");

    let status: CheckStatus = "ok";
    let found: string;
    let fix: string | null = null;
    let href = SETTINGS_METHODS;

    if (!columnExists) {
      status = "warn";
      found = "The tap-to-pay column does not exist yet in the database.";
      fix = "Run supabase/migrations/0006_ussd_quick_pay.sql in the Supabase SQL Editor.";
    } else if (tapMethods.length === 0) {
      found = "No MTN or Orange method takes deposits, so there is nothing to set.";
    } else if (missingTap.length > 0) {
      status = "warn";
      found = `Not set for ${listNames(missingTap.map(methodName))}. Optional: without it, customers open the payment menu and type the number themselves.`;
      fix = "Admin → Settings → the method → Tap-to-pay code, e.g. *126*1*1*{number}*{amount}# (your operator's real code). Dial it yourself first.";
      href = `/admin/settings#pm-${missingTap[0].code}`;
    } else {
      found = `Set for ${listNames(tapMethods.map(methodName))}. Test each code on a phone before launch.`;
    }

    checks.push({
      id: "tap-to-pay",
      title: "Tap-to-pay codes (optional)",
      status,
      found,
      fix,
      items: columnExists
        ? tapMethods.map((m: MethodRow) => {
            const template = (m.ussd_template ?? "").trim();
            return template
              ? { label: methodName(m), state: template, tone: "ok" as const }
              : { label: methodName(m), state: "Empty", tone: "warn" as const };
          })
        : undefined,
      link: { href, label: "Open Settings" },
    });
  }

  // 6. Feature flags ---------------------------------------------------------
  const flagsLink: CheckLink = { href: "/admin/settings#feature-flags-title", label: "Open Feature flags" };
  if (flagsRes.error) {
    checks.push(couldNotCheck("feature-flags", "Feature flags", "the feature flags", flagsRes.error.message, flagsLink));
  } else {
    const flags = (flagsRes.data ?? []) as { key: string; enabled: boolean }[];
    const byKey = new Map<string, boolean>(flags.map((f: { key: string; enabled: boolean }) => [f.key, f.enabled]));
    const keys = [
      ...FEATURE_FLAG_ORDER.filter((k: string) => byKey.has(k)),
      ...flags.map((f: { key: string }) => f.key).filter((k: string) => !FEATURE_FLAG_ORDER.includes(k)).sort(),
    ];
    const items: CheckItem[] = keys.map((key: string) => {
      const info = featureFlagInfo(key);
      const on = byKey.get(key) === true;
      let tone: CheckItem["tone"] = "neutral";
      if (info.enforced && on) tone = "ok";
      // Off is a choice for the casino, but users expect to withdraw; an unused flag left on misleads.
      if ((key === "withdrawals_enabled" && !on) || (!info.enforced && on)) tone = "warn";
      return { label: info.label, state: on ? "On" : "Off", tone, note: info.desc };
    });

    const withdrawalsOn = byKey.get("withdrawals_enabled") === true;
    const unusedOn = keys.filter((k: string) => byKey.get(k) === true && !featureFlagInfo(k).enforced);
    const problems: string[] = [];
    if (!withdrawalsOn) problems.push("Withdrawals is off, so users cannot request a withdrawal");
    if (unusedOn.length > 0) {
      problems.push(`${listNames(unusedOn.map((k: string) => featureFlagInfo(k).label))} ${unusedOn.length === 1 ? "is" : "are"} on but not used by the app yet`);
    }

    checks.push({
      id: "feature-flags",
      title: "Feature flags",
      status: problems.length > 0 ? "warn" : "ok",
      found: problems.length > 0 ? `${problems.join("; ")}.` : "Withdrawals are on. The other switches are as you set them.",
      fix: !withdrawalsOn ? "Switch Withdrawals on in Admin → Settings → Feature flags when you are ready to pay users out." : null,
      items,
      link: flagsLink,
    });
  }

  // 7. Machines --------------------------------------------------------------
  const machinesLink: CheckLink = { href: "/admin/machines", label: "Open Machines" };
  if (activeMachinesRes.error) {
    checks.push(couldNotCheck("machines", "Machines to invest in", "the machines", activeMachinesRes.error.message, machinesLink));
  } else {
    const active = activeMachinesRes.count ?? 0;
    const total = allMachinesRes.count ?? active;
    checks.push({
      id: "machines",
      title: "Machines to invest in",
      status: active > 0 ? "ok" : "fail",
      found:
        active > 0
          ? `${active} active ${active === 1 ? "machine" : "machines"} (${total} in total).`
          : `No active machine${total > 0 ? ` (${total} switched off)` : ""}: users have nothing to invest in.`,
      fix: active > 0 ? null : "Admin → Machines: add a machine, or switch an existing one to active.",
      link: machinesLink,
    });
  }

  // 8. Support contact -------------------------------------------------------
  const supportLink: CheckLink = { href: "/admin/settings#support-contact-title", label: "Open Settings" };
  if (supportRes.error) {
    checks.push(couldNotCheck("support-contact", "Support contact", "the support contact", supportRes.error.message, supportLink));
  } else {
    const contact = String((supportRes.data as { value?: unknown } | null)?.value ?? "").trim();
    const shown = contact.length > 90 ? `${contact.slice(0, 89)}…` : contact;
    checks.push({
      id: "support-contact",
      title: "Support contact",
      status: contact ? "ok" : "warn",
      found: contact
        ? `Shown to users: “${shown.replace(/\s+/g, " ")}”.`
        : "Empty: the landing page and the login “Forgot password?” help show no way to reach you.",
      fix: contact ? null : "Admin → Settings → Support contact: add a WhatsApp number or email, then Save contact.",
      link: supportLink,
    });
  }

  // 9. Demo / test accounts --------------------------------------------------
  const usersLink: CheckLink = supabaseDashboard("auth/users")
    ? { href: supabaseDashboard("auth/users") as string, label: "Open Supabase users", external: true }
    : { href: "/admin/users", label: "Open Users" };
  if (demoByPhoneRes.error || demoByNameRes.error) {
    const message = (demoByPhoneRes.error ?? demoByNameRes.error)?.message ?? "unknown error";
    checks.push(couldNotCheck("demo-accounts", "Demo and test accounts", "the accounts", message, usersLink));
  } else {
    const seen = new Set<string>();
    const demo: DemoProfile[] = [];
    for (const row of [...(demoByPhoneRes.data ?? []), ...(demoByNameRes.data ?? [])] as DemoProfile[]) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      demo.push(row);
    }
    const demoAdmins = demo.filter((p: DemoProfile) => p.role === "admin");
    checks.push({
      id: "demo-accounts",
      title: "Demo and test accounts",
      status: demo.length === 0 ? "ok" : demoAdmins.length > 0 ? "fail" : "warn",
      found:
        demo.length === 0
          ? "None found (seed_demo.sql phone numbers, “UI Test”, “Demo Investor”)."
          : `${demo.length} demo or test ${demo.length === 1 ? "account" : "accounts"} found${
              demoAdmins.length > 0 ? `, ${demoAdmins.length === 1 ? "one of them an admin" : `${demoAdmins.length} of them admins`} whose password is written in seed_demo.sql` : ""
            }.`,
      fix:
        demo.length === 0
          ? null
          : "Before real money, delete them in Supabase → Authentication → Users (search the phone number); if one has history, freeze it in Admin → Users.",
      items: demo.map((p: DemoProfile) => ({
        label: (p.full_name ?? "").trim() || "No name",
        state: p.phone ? formatPhone(p.phone) : "No phone",
        tone: p.role === "admin" ? ("fail" as const) : ("warn" as const),
        note: p.role === "admin" ? "Admin rights" : undefined,
      })),
      link: demo.length === 0 ? null : usersLink,
    });
  }

  return checks;
}
