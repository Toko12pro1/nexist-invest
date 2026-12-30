"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useT } from "@/i18n/LanguageProvider";
import { createClient } from "@/lib/supabase/client";
import { AMBASSADOR_HOME, writeRoleHint } from "@/components/referral/roles";
import { DEFAULT_COUNTRY, phoneAuthEmail, toE164, type Country } from "@/lib/phone";
import AuthShell from "../_components/AuthShell";
import { FormAlert, PasswordField, PhoneField, Spinner } from "../_components/fields";
import { StatusLamp, type StatusLampState } from "../_components/Lamps";
import motion from "../_components/authMotion.module.css";

type FieldErrors = { phone?: string; password?: string };

export default function LoginPage() {
  const t = useT();
  const router = useRouter();
  const [country, setCountry] = useState<Country>(DEFAULT_COUNTRY);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [showResetHelp, setShowResetHelp] = useState(false);
  const [supportContact, setSupportContact] = useState("");
  const [loading, setLoading] = useState(false);
  // Status light: a flare per keystroke, amber after a failed attempt, one shake per failure.
  const [keyTick, setKeyTick] = useState(0);
  const [errorLit, setErrorLit] = useState(false);
  const [shaking, setShaking] = useState(false);
  const shakeTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(shakeTimer.current), []);

  function flagError() {
    setErrorLit(true);
    setShaking(false);
    // Re-apply on the next frame so a second failure shakes again.
    window.requestAnimationFrame(() => setShaking(true));
    window.clearTimeout(shakeTimer.current);
    shakeTimer.current = window.setTimeout(() => setShaking(false), 600);
  }

  function noteInput() {
    setKeyTick((n: number) => n + 1);
    if (errorLit) setErrorLit(false);
  }

  const phoneValid = toE164(country.dial, phone) !== null;
  const fillLevel = (phoneValid ? 0.5 : phone.trim() ? 0.2 : 0) + (password ? 0.5 : 0);
  const lampState: StatusLampState = loading
    ? "submitting"
    : errorLit
      ? "error"
      : phoneValid && password
        ? "ready"
        : phone || password
          ? "typing"
          : "idle";

  // The admin sets the support contact in Settings; fetch it only when the help opens.
  useEffect(() => {
    if (!showResetHelp || supportContact) return;
    createClient()
      .from("site_settings")
      .select("value")
      .eq("key", "support_contact")
      .maybeSingle()
      .then(({ data }: { data: { value?: unknown } | null }) => setSupportContact(String(data?.value ?? "").trim()));
  }, [showResetHelp, supportContact]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError("");

    const e164 = toE164(country.dial, phone);
    const errors: FieldErrors = {};
    if (!phone.trim()) errors.phone = t("auth.errors.phoneRequired");
    else if (!e164) errors.phone = t("auth.errors.phoneInvalid");
    if (!password) errors.password = t("auth.errors.passwordRequired");
    setFieldErrors(errors);
    if (errors.phone || errors.password || !e164) {
      flagError();
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const { data: signIn, error } = await supabase.auth.signInWithPassword({
      email: phoneAuthEmail(e164),
      password,
    });

    if (error) {
      // Supabase returns English text, so the matching stays in English and only
      // the message shown to the user is translated.
      const msg = error.message.toLowerCase();
      if (msg.includes("invalid login credentials")) {
        setFormError(t("auth.errors.invalidCredentials"));
      } else if (msg.includes("email not confirmed")) {
        setFormError(t("auth.errors.signInBlocked"));
      } else if (msg.includes("failed to fetch") || msg.includes("network")) {
        setFormError(t("common.error.network"));
      } else {
        // Our own wording, plus Supabase's short code so support can tell causes apart.
        const ref = error.code ?? (error.status ? String(error.status) : "");
        setFormError(ref ? `${t("common.error.generic")} (ref: ${ref})` : t("common.error.generic"));
      }
      setLoading(false);
      flagError();
      return;
    }

    // Ambassadors and admins have their own home; send them straight there (no dashboard flash).
    let home = "/dashboard";
    const uid = signIn.user?.id;
    if (uid) {
      const { data: profile } = await supabase.from("profiles").select("role").eq("id", uid).maybeSingle();
      writeRoleHint(uid, profile?.role);
      if (profile?.role === "ambassador") home = AMBASSADOR_HOME;
      else if (profile?.role === "admin") home = "/admin";
    }
    router.push(home);
    router.refresh();
  }

  return (
    <AuthShell variant="login" visualHeadline={t("auth.login.visualHeadline")}>
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="l-eyebrow">{t("auth.welcome.eyebrow")}</p>
          <h1 className="mt-2 text-[1.85rem] font-semibold leading-tight tracking-tight text-metal-900">{t("auth.login.title")}</h1>
        </div>
        <StatusLamp state={lampState} level={fillLevel} tick={keyTick} />
      </div>
      <p className="mt-2 text-metal-500">{t("auth.login.subtitle")}</p>

      <div className="mt-8">
        {formError && <FormAlert>{formError}</FormAlert>}

        <form onSubmit={handleSubmit} noValidate className={`space-y-5 ${shaking ? motion.shake : ""}`}>
          <PhoneField
            id="phone"
            label={t("common.field.phone")}
            country={country}
            onCountryChange={setCountry}
            value={phone}
            onChange={(v: string) => {
              setPhone(v);
              noteInput();
              if (fieldErrors.phone) setFieldErrors({ ...fieldErrors, phone: undefined });
            }}
            error={fieldErrors.phone}
            autoFocus
          />

          <PasswordField
            id="password"
            label={t("common.field.password")}
            value={password}
            onChange={(v: string) => {
              setPassword(v);
              noteInput();
              if (fieldErrors.password) setFieldErrors({ ...fieldErrors, password: undefined });
            }}
            autoComplete="current-password"
            placeholder={t("auth.login.passwordPlaceholder")}
            error={fieldErrors.password}
            labelAside={
              <button
                type="button"
                onClick={() => setShowResetHelp((v) => !v)}
                aria-expanded={showResetHelp}
                aria-controls="reset-help"
                className="-mb-1.5 -mt-3 rounded py-3 text-sm font-medium text-emerald-700 hover:text-emerald-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                {t("auth.login.forgot")}
              </button>
            }
          />

          {showResetHelp && (
            <div id="reset-help" className="rounded-xl border border-metal-200 bg-white p-4 text-sm leading-relaxed text-metal-700">
              <p className="font-medium text-metal-900">{t("auth.login.resetTitle")}</p>
              <p className="mt-1">{t("auth.login.resetBody")}</p>
              {supportContact && (
                <p className="mt-2 whitespace-pre-line font-medium text-metal-900">{supportContact}</p>
              )}
            </div>
          )}

          <button type="submit" disabled={loading} className="l-btn-primary min-h-12 w-full">
            {loading ? (
              <>
                <Spinner />
                {t("auth.login.submitting")}
              </>
            ) : (
              t("auth.login.submit")
            )}
          </button>
        </form>

        <p className="mt-8 border-t border-metal-200 pt-6 text-center text-sm text-metal-600">
          {t("auth.login.noAccount")}{" "}
          <Link
            href="/register"
            className="-my-3 inline-block rounded py-3 font-semibold text-emerald-700 hover:text-emerald-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            {t("common.action.signUp")}
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
