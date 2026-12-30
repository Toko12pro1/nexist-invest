"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useT } from "@/i18n/LanguageProvider";
import { createClient } from "@/lib/supabase/client";
import { DEFAULT_COUNTRY, phoneAuthEmail, toE164, type Country } from "@/lib/phone";
import { useEnabledCountries } from "@/lib/countries";
import AuthShell from "../_components/AuthShell";
import { FieldError, FormAlert, PasswordField, PhoneField, Spinner } from "../_components/fields";
import { PasswordStrength, ProgressLamps } from "../_components/Lamps";
import motion from "../_components/authMotion.module.css";

type FieldKey = "fullName" | "phone" | "password" | "risk";
type FieldErrors = Partial<Record<FieldKey, string>>;
type Notice = { tone: "error" | "warning"; text: string; ref?: string } | null;

/** Minimum password length enforced on this form. */
const MIN_PASSWORD = 8;

/** Where an invitation code from ?ref= is kept for the visit (e.g. after a detour to /login). */
const REF_STORAGE_KEY = "nx-ref";

/**
 * An invitation code as the database stores it: letters and digits, upper case, at
 * most 16 characters (anything else is dropped). The server ignores codes it doesn't
 * know, so nothing here ever blocks sign-up.
 */
function cleanInviteCode(value: string | null | undefined): string {
  return (value ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 16).toUpperCase();
}

export default function RegisterPage() {
  const t = useT();
  const router = useRouter();
  // Only countries the admin has switched on can sign up (the database enforces it too).
  const { countries: enabledCountries } = useEnabledCountries();
  const [fullName, setFullName] = useState("");
  const [country, setCountry] = useState<Country>(DEFAULT_COUNTRY);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoCode, setPromoCode] = useState("");
  // Invitation (referral) code: optional, prefilled and shown when the page opens with ?ref=.
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [inviteFromLink, setInviteFromLink] = useState(false);
  const inviteInputRef = useRef<HTMLInputElement | null>(null);
  const [acceptedRisk, setAcceptedRisk] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<Notice>(null);
  const [loading, setLoading] = useState(false);

  // Read ?ref= once on load (window, not useSearchParams, so the page needs no Suspense
  // boundary) and keep it for the visit; fall back to a code kept earlier in the visit.
  useEffect(() => {
    let code = "";
    try {
      code = cleanInviteCode(new URLSearchParams(window.location.search).get("ref"));
    } catch {
      code = "";
    }
    if (code) {
      try {
        window.sessionStorage.setItem(REF_STORAGE_KEY, code);
      } catch {
        /* storage blocked: the field still carries the code */
      }
    } else {
      try {
        code = cleanInviteCode(window.sessionStorage.getItem(REF_STORAGE_KEY));
      } catch {
        code = "";
      }
    }
    if (code) {
      setInviteCode(code);
      setInviteOpen(true);
      setInviteFromLink(true);
    }
  }, []);

  function openInvite() {
    setInviteOpen(true);
    // Focus only when the visitor asked for the field (never on load: no surprise keyboard).
    window.setTimeout(() => inviteInputRef.current?.focus(), 0);
  }

  function clearError(key: FieldKey) {
    if (!fieldErrors[key]) return;
    const next: FieldErrors = { ...fieldErrors };
    delete next[key];
    setFieldErrors(next);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setNotice(null);

    const name = fullName.trim().replace(/\s+/g, " ");
    const e164 = toE164(country.dial, phone);
    const errors: FieldErrors = {};
    if (name.length < 2) errors.fullName = t("auth.errors.nameRequired");
    if (!phone.trim()) errors.phone = t("auth.errors.phoneRequired");
    else if (!e164) errors.phone = t("auth.errors.phoneInvalid");
    if (password.length < MIN_PASSWORD) errors.password = t("auth.errors.passwordTooShort", { min: MIN_PASSWORD });
    if (!acceptedRisk) errors.risk = t("auth.errors.riskRequired");
    setFieldErrors(errors);
    if (Object.values(errors).some(Boolean) || !e164) return;

    setLoading(true);
    const supabase = createClient();
    const { data, error } = await supabase.auth.signUp({
      email: phoneAuthEmail(e164),
      password,
      options: {
        data: {
          full_name: name,
          phone: e164,
          promo_code: promoCode.trim().toUpperCase() || undefined,
          // Unknown codes are ignored by the server (handle_new_user), never an error here.
          ref: cleanInviteCode(inviteCode) || undefined,
        },
      },
    });

    if (error) {
      // Supabase returns English text, so the matching stays in English and only
      // the message shown to the user is translated.
      const msg = error.message.toLowerCase();
      const code = error.code ?? "";
      // Short Supabase code shown to the user so support can tell causes apart.
      const ref = code || (error.status ? String(error.status) : undefined);
      if (code === "user_already_exists" || code === "email_exists" || msg.includes("already registered") || msg.includes("already exists") || msg.includes("already been registered")) {
        setFieldErrors({ phone: t("auth.errors.phoneTaken") });
      } else if (code === "weak_password" || msg.includes("password")) {
        setFieldErrors({ password: t("auth.errors.passwordTooShort", { min: MIN_PASSWORD }) });
      } else if (msg.includes("failed to fetch") || msg.includes("network")) {
        setNotice({ tone: "error", text: t("common.error.network") });
      } else if (
        // "Confirm email" switched on in Supabase: it tries to email the phone alias and fails.
        code === "email_address_not_authorized" ||
        code === "over_email_send_rate_limit" ||
        code === "signup_disabled" ||
        msg.includes("confirmation email")
      ) {
        setNotice({ tone: "error", text: t("auth.errors.signUpServer"), ref });
      } else {
        setNotice({ tone: "error", text: t("common.error.generic"), ref });
      }
      setLoading(false);
      return;
    }

    if (data.session) {
      router.push("/dashboard");
      router.refresh();
      return;
    }

    // No session: either the number is already registered (Supabase hides this when
    // email confirmation is on and returns a user with no identities), or confirmation is on.
    const identities = data.user?.identities;
    if (identities && identities.length === 0) {
      setFieldErrors({ phone: t("auth.errors.phoneTaken") });
    } else {
      setNotice({ tone: "warning", text: t("auth.errors.signUpBlocked") });
    }
    setLoading(false);
  }

  // Progress lamps use the same rules as the submit check above.
  const lamps = [
    { key: "name", label: t("auth.lamps.name"), done: fullName.trim().replace(/\s+/g, " ").length >= 2 },
    { key: "phone", label: t("auth.lamps.phone"), done: toE164(country.dial, phone) !== null },
    { key: "password", label: t("auth.lamps.password"), done: password.length >= MIN_PASSWORD },
    { key: "risk", label: t("auth.lamps.risk"), done: acceptedRisk },
  ];
  const allLit = lamps.every((lamp: { done: boolean }) => lamp.done);

  return (
    <AuthShell variant="register" visualHeadline={t("auth.register.visualHeadline")}>
      <h1 className="text-[1.85rem] font-semibold leading-tight tracking-tight text-metal-900">{t("auth.register.title")}</h1>
      <p className="mt-2 text-metal-500">{t("auth.register.subtitle")}</p>
      <div className="mt-6">
        <ProgressLamps items={lamps} />
      </div>

      <div className="mt-8">
        {notice && (
          <FormAlert tone={notice.tone}>
            {notice.text}
            {notice.ref && <span className="mt-1 block font-mono text-xs opacity-70">ref: {notice.ref}</span>}
          </FormAlert>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div>
            <label htmlFor="fullName" className="l-label">{t("common.field.fullName")}</label>
            <input
              id="fullName"
              type="text"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                clearError("fullName");
              }}
              autoComplete="name"
              autoCapitalize="words"
              placeholder={t("auth.register.fullNamePlaceholder")}
              aria-invalid={fieldErrors.fullName ? true : undefined}
              aria-describedby={fieldErrors.fullName ? "fullName-error" : undefined}
              className={`l-input min-h-12 ${fieldErrors.fullName ? "border-red-400 focus:border-red-500 focus:ring-red-500/15" : ""}`}
            />
            <FieldError id="fullName-error">{fieldErrors.fullName}</FieldError>
          </div>

          <PhoneField
            id="phone"
            label={t("common.field.phone")}
            country={country}
            onCountryChange={setCountry}
            value={phone}
            onChange={(v: string) => {
              setPhone(v);
              clearError("phone");
            }}
            error={fieldErrors.phone}
            hint={t("auth.register.phoneHint")}
            countries={enabledCountries}
          />

          <PasswordField
            id="password"
            label={t("common.field.password")}
            value={password}
            onChange={(v: string) => {
              setPassword(v);
              clearError("password");
            }}
            autoComplete="new-password"
            meter={<PasswordStrength password={password} min={MIN_PASSWORD} />}
            placeholder={t("auth.register.passwordPlaceholder", { min: MIN_PASSWORD })}
            hint={t("auth.register.passwordHint", { min: MIN_PASSWORD })}
            error={fieldErrors.password}
          />

          {inviteOpen && (
            <div>
              <label htmlFor="inviteCode" className="l-label">
                {t("referral.register.label")}{" "}
                <span className="font-normal text-metal-400">({t("common.field.optional")})</span>
              </label>
              <input
                id="inviteCode"
                ref={inviteInputRef}
                type="text"
                value={inviteCode}
                onChange={(e) => {
                  setInviteCode(e.target.value);
                  setInviteFromLink(false);
                  try {
                    const kept = cleanInviteCode(e.target.value);
                    if (kept) window.sessionStorage.setItem(REF_STORAGE_KEY, kept);
                    else window.sessionStorage.removeItem(REF_STORAGE_KEY);
                  } catch {
                    /* storage blocked: nothing to keep */
                  }
                }}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={16}
                placeholder={t("referral.register.placeholder")}
                aria-describedby={inviteFromLink ? "inviteCode-hint" : undefined}
                className="l-input min-h-12 uppercase tracking-wide placeholder:normal-case placeholder:tracking-normal"
              />
              {inviteFromLink && (
                <p id="inviteCode-hint" className="mt-1.5 flex items-center gap-1.5 text-xs text-emerald-700">
                  <svg className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                  </svg>
                  {t("referral.register.fromLink")}
                </p>
              )}
            </div>
          )}

          {promoOpen && (
            <div>
              <label htmlFor="promoCode" className="l-label">
                {t("common.field.promoCode")}{" "}
                <span className="font-normal text-metal-400">({t("common.field.optional")})</span>
              </label>
              <input
                id="promoCode"
                type="text"
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value)}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder={t("auth.register.promoPlaceholder")}
                autoFocus
                className="l-input min-h-12 uppercase tracking-wide placeholder:normal-case placeholder:tracking-normal"
              />
            </div>
          )}

          {(!inviteOpen || !promoOpen) && (
            // Optional codes stay one small link each until asked for.
            <div className="flex flex-wrap items-center gap-x-5">
              {!inviteOpen && (
                <button
                  type="button"
                  onClick={openInvite}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded text-sm font-medium text-emerald-700 hover:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                  </svg>
                  {t("referral.register.toggle")}
                </button>
              )}
              {!promoOpen && (
                <button
                  type="button"
                  onClick={() => setPromoOpen(true)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded text-sm font-medium text-emerald-700 hover:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                  </svg>
                  {t("auth.register.promoToggle")}
                </button>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="acceptRisk"
              className={`flex cursor-pointer items-start gap-3 rounded-xl border bg-white p-3.5 transition-colors ${
                fieldErrors.risk ? "border-red-400" : "border-metal-200 hover:border-metal-300"
              }`}
            >
              <input
                id="acceptRisk"
                type="checkbox"
                checked={acceptedRisk}
                onChange={(e) => {
                  setAcceptedRisk(e.target.checked);
                  clearError("risk");
                }}
                aria-invalid={fieldErrors.risk ? true : undefined}
                aria-describedby={fieldErrors.risk ? "acceptRisk-error" : undefined}
                className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded accent-emerald-600 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/25"
              />
              <span className="text-sm leading-relaxed text-metal-700">
                {t("auth.register.riskAccept")}
              </span>
            </label>
            <FieldError id="acceptRisk-error">{fieldErrors.risk}</FieldError>
            {/* Outside the label, so following a link never ticks the box. */}
            <p className="mt-2 text-xs leading-relaxed text-metal-500">
              {t("auth.register.legalLead")}{" "}
              <Link
                href="/legal/risks"
                className="rounded-sm font-medium text-emerald-700 underline decoration-emerald-600/30 underline-offset-2 hover:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                {t("legal.common.risksLink")}
              </Link>
              {" · "}
              <Link
                href="/legal/privacy"
                className="rounded-sm font-medium text-emerald-700 underline decoration-emerald-600/30 underline-offset-2 hover:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                {t("legal.common.privacyLink")}
              </Link>
            </p>
          </div>

          <button
            type="submit"
            disabled={loading}
            className={`l-btn-primary min-h-12 w-full ${allLit && !loading ? motion.sheen : ""}`}
          >
            {loading ? (
              <>
                <Spinner />
                {t("auth.register.submitting")}
              </>
            ) : (
              t("auth.register.submit")
            )}
          </button>
        </form>

        <p className="mt-8 border-t border-metal-200 pt-6 text-center text-sm text-metal-600">
          {t("auth.register.haveAccount")}{" "}
          <Link
            href="/login"
            className="-my-3 inline-block rounded py-3 font-semibold text-emerald-700 hover:text-emerald-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            {t("common.action.signIn")}
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
