"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { statusColor } from "@/lib/utils";

export default function ProfilePage() {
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
      setProfile({ ...data, email: user.email });
    }
    load();
  }, []);

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      setPasswordMsg({ type: "error", text: "New password must be at least 8 characters." });
      return;
    }
    setLoading(true);
    setPasswordMsg({ type: "", text: "" });

    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });

    if (error) {
      setPasswordMsg({ type: "error", text: error.message });
    } else {
      setPasswordMsg({ type: "success", text: "Password updated successfully." });
      setCurrentPassword("");
      setNewPassword("");
    }
    setLoading(false);
  }

  if (!profile) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <h1>Profile</h1>
        <p>Your account details and security settings.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 max-w-4xl">
        {/* Account info */}
        <div className="card">
          <h2 className="text-sm font-semibold text-white mb-6">Account Information</h2>
          <div className="space-y-4">
            <div>
              <div className="text-xs text-navy-400 mb-1">Full Name</div>
              <div className="text-white font-medium">{profile.full_name || "Not set"}</div>
            </div>
            <div>
              <div className="text-xs text-navy-400 mb-1">Email</div>
              <div className="text-white font-medium">{profile.email}</div>
            </div>
            <div>
              <div className="text-xs text-navy-400 mb-1">KYC Status</div>
              <span className={statusColor(profile.kyc_status)}>{profile.kyc_status}</span>
            </div>
            <div>
              <div className="text-xs text-navy-400 mb-1">Member Since</div>
              <div className="text-navy-200">{new Date(profile.created_at).toLocaleDateString()}</div>
            </div>
          </div>
        </div>

        {/* Change password */}
        <div className="card">
          <h2 className="text-sm font-semibold text-white mb-6">Change Password</h2>

          {passwordMsg.text && (
            <div className={`mb-4 p-3 rounded-lg text-sm ${passwordMsg.type === "error" ? "bg-red-500/10 border border-red-500/20 text-red-400" : "bg-emerald-500/10 border border-emerald-500/20 text-emerald-400"}`}>
              {passwordMsg.text}
            </div>
          )}

          <form onSubmit={changePassword} className="space-y-4">
            <div>
              <label className="label">Current Password</label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="input-field"
                required
                autoComplete="current-password"
              />
            </div>
            <div>
              <label className="label">New Password</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input-field"
                placeholder="Minimum 8 characters"
                required
                minLength={8}
                autoComplete="new-password"
              />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? "Updating..." : "Update Password"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
