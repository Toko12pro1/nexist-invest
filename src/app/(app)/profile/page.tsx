"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatDate, statusColor } from "@/lib/utils";
import { formatPhone } from "@/lib/phone";
import { friendlyError } from "@/lib/friendly-error";
import { useT } from "@/i18n/LanguageProvider";

/** Translated `profiles.kyc_status`; an unknown value falls back to its raw text. */
function kycLabel(t: (key: string) => string, status: string | null | undefined): string {
  const value = status || "";
  const key = `app.profile.kyc.${value}`;
  const label = t(key);
  return label === key ? value : label;
}

export default function ProfilePage() {
  const t = useT();
  const [profile, setProfile] = useState<any>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordMsg, setPasswordMsg] = useState({ type: "", text: "" });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase.from("profiles").select("*").eq("id", user.id).single();
      setProfile({ ...data, phone: data?.phone || user.user_metadata?.phone || null });
    }
    load();
  }, []);

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      setPasswordMsg({ type: "error", text: t("app.profile.tooShort") });
      return;
    }
    setLoading(true);
    setPasswordMsg({ type: "", text: "" });

    const supabase = createClient();

    // updateUser() alone would accept any session, so the "current password" field
    // would be decorative. Re-check it first by signing in again with the same account.
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.email) {
      setPasswordMsg({ type: "error", text: t("common.serverError.notAuthorized") });
      setLoading(false);
      return;
    }
    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });
    if (verifyError) {
      const wrong = /invalid login credentials/i.test(verifyError.message);
      setPasswordMsg({ type: "error", text: wrong ? t("auth.errors.currentPasswordWrong") : friendlyError(t, verifyError) });
      setLoading(false);
      return;
    }

    const { error } = await supabase.auth.updateUser({ password: newPassword });

    if (error) {
      setPasswordMsg({ type: "error", text: friendlyError(t, error) });
    } else {
      setPasswordMsg({ type: "success", text: t("app.profile.updated") });
      setCurrentPassword("");
      setNewPassword("");
    }
    setLoading(false);
  }

  const header = (
    <div className="page-header">
      <h1>{t("app.profile.title")}</h1>
      <p>{t("app.profile.subtitle")}</p>
    </div>
  );

  if (!profile) {
    return (
      <div>
        {header}
        {/* Same two-card shape as the loaded page, so nothing jumps. */}
        <div role="status" aria-busy="true" className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 max-w-4xl items-start">
          <span className="sr-only">{t("common.status.loading")}</span>
          {[0, 1].map((i: number) => (
            <div key={i} className="card" aria-hidden="true">
              <div className="flex items-center gap-4 pb-5 mb-5 border-b border-metal-100">
                <span className="nx-skeleton block w-12 h-12 shrink-0 rounded-full" />
                <div className="flex-1">
                  <span className="nx-skeleton block h-4 w-36 rounded-full" />
                  <span className="nx-skeleton block mt-2 h-3 w-24 rounded-full" />
                </div>
              </div>
              <div className="space-y-4">
                <span className="nx-skeleton block h-3.5 w-full rounded-full" />
                <span className="nx-skeleton block h-3.5 w-full rounded-full" />
                <span className="nx-skeleton block h-3.5 w-2/3 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const initial = (profile.full_name || "").trim()[0]?.toUpperCase() || "?";

  return (
    <div>
      {header}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 max-w-4xl items-start">
        {/* Account info */}
        <section className="card animate-nx-rise" aria-labelledby="profile-account-title">
          <div className="flex items-center gap-4 pb-5 mb-5 border-b border-metal-100">
            <div className="w-12 h-12 shrink-0 rounded-full bg-linear-to-br from-metal-100 to-metal-200 ring-1 ring-metal-200 flex items-center justify-center text-lg font-semibold text-metal-700">
              {initial}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-metal-900 truncate">{profile.full_name || t("app.nav.investor")}</h2>
              <p className="text-sm text-metal-500 truncate tabular-nums">{formatPhone(profile.phone) || t("app.profile.noPhone")}</p>
            </div>
          </div>

          <h3 id="profile-account-title" className="text-xs font-semibold uppercase tracking-wider text-metal-500 mb-3">{t("app.profile.accountInfo")}</h3>
          <dl className="divide-y divide-metal-100">
            <div className="flex items-center justify-between gap-4 py-3 first:pt-0">
              <dt className="text-sm text-metal-500">{t("common.field.fullName")}</dt>
              <dd className="text-sm font-medium text-metal-900 text-right">{profile.full_name || t("app.profile.notSet")}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-sm text-metal-500">{t("common.field.phone")}</dt>
              <dd className="text-sm font-medium text-metal-900 text-right tabular-nums">{formatPhone(profile.phone) || t("app.profile.notSet")}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-sm text-metal-500">{t("app.profile.kycStatus")}</dt>
              <dd>
                {profile.kyc_status ? (
                  <span className={statusColor(profile.kyc_status)}>{kycLabel(t, profile.kyc_status)}</span>
                ) : (
                  <span className="text-sm text-metal-500">—</span>
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3 last:pb-0">
              <dt className="text-sm text-metal-500">{t("app.profile.memberSince")}</dt>
              <dd className="text-sm text-metal-700 text-right">{profile.created_at ? formatDate(profile.created_at) : "—"}</dd>
            </div>
          </dl>
        </section>

        {/* Change password */}
        <section className="card animate-nx-rise" style={{ animationDelay: "80ms" }} aria-labelledby="profile-password-title">
          <div className="flex items-start gap-4 pb-5 mb-5 border-b border-metal-100">
            <span className="w-12 h-12 shrink-0 rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/10 flex items-center justify-center">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
              </svg>
            </span>
            <div className="min-w-0">
              <h2 id="profile-password-title" className="text-base font-semibold text-metal-900">{t("app.profile.passwordTitle")}</h2>
              <p className="text-sm text-metal-500 mt-0.5">{t("app.profile.passwordSubtitle")}</p>
            </div>
          </div>

          {passwordMsg.text && (
            <div
              role={passwordMsg.type === "error" ? "alert" : "status"}
              className={`mb-5 p-3.5 rounded-xl text-sm animate-nx-fade ${
                passwordMsg.type === "error"
                  ? "bg-red-50 border border-red-200 text-red-700"
                  : "bg-emerald-50 border border-emerald-200 text-emerald-800"
              }`}
            >
              {passwordMsg.text}
            </div>
          )}

          <form onSubmit={changePassword} className="space-y-4">
            <div>
              <label htmlFor="current-password" className="label">{t("app.profile.currentPassword")}</label>
              <input
                id="current-password"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="input-field"
                required
                autoComplete="current-password"
              />
            </div>
            <div>
              <label htmlFor="new-password" className="label">{t("app.profile.newPassword")}</label>
              <input
                id="new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input-field"
                placeholder={t("app.profile.newPasswordPlaceholder")}
                required
                minLength={8}
                autoComplete="new-password"
                aria-describedby="new-password-help"
              />
              <p id="new-password-help" className="mt-1.5 text-xs text-metal-500">{t("app.profile.newPasswordHelp")}</p>
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? t("app.profile.updating") : t("app.profile.updatePassword")}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
