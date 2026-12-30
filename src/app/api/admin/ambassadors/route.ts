import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkCountryPhone, phoneAuthEmail } from "@/lib/phone";
import { countryForPhone, loadEnabledCountries } from "@/lib/countries-shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Admin > Ambassadors: accounts that only an admin creates (ambassadors never sign
 * up themselves) and their password resets.
 *
 *   POST { action: "create", full_name, phone, password, code? }
 *     1. the caller must be signed in with profiles.role = 'admin' (read through
 *        their own cookie-backed client), else 401 / 403;
 *     2. every field is checked here (name 2-80 characters, E.164 phone of an
 *        enabled country, password 8-72 characters, code 4-16 of A-Z 0-9);
 *     3. the auth user is created with the service-role client, its email being
 *        the phone alias (phoneAuthEmail) — handle_new_user then makes the profile
 *        and the wallet; a number that already has an account is a 409;
 *     4. admin_set_ambassador runs AS THE ADMIN (auth.uid() = the admin, so its
 *        is_admin() check and audit log apply) and its result is returned.
 *   POST { action: "reset_password", user_id, password }
 *     sets a new password, only for an account whose role is 'ambassador'.
 *
 * Plain Next.js route handler (no host-specific APIs). The password and the
 * service key are never logged nor sent back.
 */

type Body = {
  action?: unknown;
  full_name?: unknown;
  phone?: unknown;
  password?: unknown;
  code?: unknown;
  user_id?: unknown;
};

const MIN_PASSWORD = 8;
/** bcrypt, which Supabase Auth uses, ignores anything past 72 bytes. */
const MAX_PASSWORD = 72;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(status: number, error: string, message: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ ok: false, error, message, ...(extra ?? {}) }, { status });
}

/** The register page's rule (at least 8 characters), plus bcrypt's 72-byte ceiling. */
function checkPassword(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (value.length < MIN_PASSWORD || new TextEncoder().encode(value).length > MAX_PASSWORD) return null;
  return value;
}

/** Same forgiveness as the database (spaces removed, upper case), then A-Z 0-9, 4 to 16. */
function cleanCode(value: unknown): { ok: true; code: string | null } | { ok: false } {
  if (value === undefined || value === null) return { ok: true, code: null };
  if (typeof value !== "string") return { ok: false };
  const code = value.replace(/\s/g, "").toUpperCase();
  if (code === "") return { ok: true, code: null };
  return /^[A-Z0-9]{4,16}$/.test(code) ? { ok: true, code } : { ok: false };
}

/** Supabase Auth: the email (here the phone alias) is already registered. */
function isExistingUser(error: { code?: string; status?: number; message?: string }): boolean {
  const msg = (error.message || "").toLowerCase();
  return (
    error.code === "email_exists" ||
    error.code === "user_already_exists" ||
    error.code === "phone_exists" ||
    msg.includes("already been registered") ||
    msg.includes("already registered") ||
    msg.includes("already exists")
  );
}

async function audit(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  adminId: string,
  action: string,
  targetId: string,
  reason: string
): Promise<void> {
  try {
    await admin.from("audit_logs").insert({ admin_id: adminId, action, target_table: "profiles", target_id: targetId, reason });
  } catch {
    /* the audit row is a courtesy; the change itself already happened */
  }
}

export async function POST(request: Request) {
  // 1. The caller, through their own session.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail(401, "sign_in", "Sign in again.");

  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!me || me.role !== "admin") return fail(403, "forbidden", "Admins only.");

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return fail(400, "bad_request", "The request could not be read.");
  }

  const admin = createAdminClient();
  if (!admin) {
    return fail(503, "not_configured", "The server is missing its Supabase service key, so accounts can't be created here yet.");
  }

  if (body.action === "reset_password") {
    const userId = typeof body.user_id === "string" ? body.user_id : "";
    if (!UUID.test(userId)) return fail(400, "bad_user", "Unknown account.");
    const password = checkPassword(body.password);
    if (!password) {
      return fail(400, "bad_password", `The password must be ${MIN_PASSWORD} to ${MAX_PASSWORD} characters.`);
    }

    const { data: target, error: targetError } = await admin.from("profiles").select("role").eq("id", userId).maybeSingle();
    if (targetError) return fail(500, "read_failed", "The account could not be checked. Try again.");
    if (!target) return fail(404, "not_found", "No account found.");
    if (target.role !== "ambassador") return fail(403, "not_ambassador", "Passwords can only be reset here for ambassador accounts.");

    const { error } = await admin.auth.admin.updateUserById(userId, { password });
    if (error) return fail(400, "reset_failed", `Password NOT changed: ${error.message}`);
    await audit(admin, user.id, "reset_ambassador_password", userId, "Ambassador password reset by an admin");
    return NextResponse.json({ ok: true, user_id: userId });
  }

  if (body.action !== "create") return fail(400, "bad_action", "Unknown action.");

  // 2. Validate everything before creating anything.
  const fullName = typeof body.full_name === "string" ? body.full_name.trim().replace(/\s+/g, " ") : "";
  if (fullName.length < 2 || fullName.length > 80) return fail(400, "bad_name", "Enter the full name (2 to 80 characters).");

  const rawPhone = typeof body.phone === "string" ? body.phone.trim() : "";
  if (!/^\+\d{8,15}$/.test(rawPhone)) return fail(400, "bad_phone", "Enter a valid phone number with its country code.");
  const { countries } = await loadEnabledCountries(supabase);
  const country = countryForPhone(rawPhone, countries);
  if (!country) return fail(400, "country_disabled", "This number's country is not enabled (Admin > Settings > Countries).");
  const phoneCheck = checkCountryPhone(country, rawPhone);
  if (!phoneCheck.ok) return fail(400, "bad_phone", `This is not a valid ${country.name} number.`);
  const phone = phoneCheck.e164;

  const password = checkPassword(body.password);
  if (!password) {
    return fail(400, "bad_password", `The password must be ${MIN_PASSWORD} to ${MAX_PASSWORD} characters.`);
  }

  const code = cleanCode(body.code);
  if (!code.ok) return fail(400, "bad_code", "A code is 4 to 16 letters (A-Z) or digits.");

  // 3. The account itself (service role). handle_new_user adds the profile and wallet.
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: phoneAuthEmail(phone),
    password,
    email_confirm: true,
    user_metadata: { phone, full_name: fullName },
  });
  if (createError || !created?.user) {
    if (createError && isExistingUser(createError)) {
      return fail(409, "exists", "This number already has an account — promote it instead.");
    }
    return fail(400, "create_failed", `Account NOT created: ${createError?.message || "unknown error"}`);
  }
  const userId = created.user.id;
  await audit(admin, user.id, "create_ambassador_account", userId, "Ambassador account created by an admin");

  // 4. The ambassador role, as the admin (is_admin() and the audit log apply).
  const { data: result, error: roleError } = await supabase.rpc("admin_set_ambassador", {
    p_phone: phone,
    p_enabled: true,
    p_code: code.code,
  });
  if (roleError) {
    return fail(
      500,
      "promote_failed",
      `The account for ${phone} was created, but it could not be made an ambassador (${roleError.message}). Promote it with "Promote an existing account".`,
      { account_created: true, user_id: userId }
    );
  }

  const r = (result && typeof result === "object" ? result : {}) as { user_id?: string; role?: string; referral_code?: string };
  return NextResponse.json({
    ok: true,
    user_id: r.user_id ?? userId,
    role: r.role ?? "ambassador",
    referral_code: r.referral_code ?? null,
    phone,
  });
}
