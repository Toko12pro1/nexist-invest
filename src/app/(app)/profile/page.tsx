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

  if (!profile) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const initial = (profile.full_name || "").trim()[0]?.toUpperCase() || "?";

  return (
    <div>
      <div className="page-header">
        <h1>{t("app.profile.title")}</h1>
        <p>{t("app.profile.subtitle")}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 max-w-4xl">
        {/* Account info */}
        <div className="card">
          <div className="flex items-center gap-4 pb-5 mb-5 border-b border-metal-100">
            <div className="w-12 h-12 shrink-0 rounded-full bg-metal-100 ring-1 ring-metal-200 flex items-center justify-center text-lg font-semibold text-metal-700">
              {initial}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-metal-900 truncate">{profile.full_name || t("app.nav.investor")}</h2>
              <p className="text-sm text-metal-500 truncate tabular-nums">{formatPhone(profile.phone) || t("app.profile.noPhone")}</p>
            </div>
          </div>

          <h3 className="text-xs font-semibold uppercase tracking-wider text-metal-500 mb-4">{t("app.profile.accountInfo")}</h3>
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
        </div>

        {/* Change password */}
        <div className="card">
          <h2 className="text-base font-semibold text-metal-900">{t("app.profile.passwordTitle")}</h2>
          <p className="text-sm text-metal-500 mt-1 mb-6">{t("app.profile.passwordSubtitle")}</p>

          {passwordMsg.text && (
            <div
              role={passwordMsg.type === "error" ? "alert" : "status"}
              className={`mb-5 p-3.5 rounded-xl text-sm ${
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
        </div>
      </div>
    </div>
  );
}
