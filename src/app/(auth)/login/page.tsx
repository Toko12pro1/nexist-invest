"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useT } from "@/i18n/LanguageProvider";
import { createClient } from "@/lib/supabase/client";
import { DEFAULT_COUNTRY, phoneAuthEmail, toE164, type Country } from "@/lib/phone";
import AuthShell from "../_components/AuthShell";
import { FormAlert, PasswordField, PhoneField, Spinner } from "../_components/fields";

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
    if (errors.phone || errors.password || !e164) return;

    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({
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
        // Supabase errors are untranslated English technical text; show our own wording.
        setFormError(t("common.error.generic"));
      }
      setLoading(false);
      return;
    }

    router.push("/dashboard");
    router.refresh();
  }

  return (
    <AuthShell visualHeadline={t("auth.login.visualHeadline")}>
      <h1 className="text-[1.85rem] font-semibold leading-tight tracking-tight text-metal-900">{t("auth.login.title")}</h1>
      <p className="mt-2 text-metal-500">{t("auth.login.subtitle")}</p>

      <div className="mt-8">
        {formError && <FormAlert>{formError}</FormAlert>}

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <PhoneField
            id="phone"
            label={t("common.field.phone")}
            country={country}
            onCountryChange={setCountry}
            value={phone}
            onChange={(v: string) => {
              setPhone(v);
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
