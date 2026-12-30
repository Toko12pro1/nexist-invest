"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatPhone } from "@/lib/phone";
import { FieldHint } from "../_components/ui";

const MIN_PASSWORD = 8;

/** The admin's own account: who is signed in, and a password change. */
export default function AdminAccountPage() {
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data }) => {
      const user = data.user;
      if (!user) return;
      const { data: profile } = await supabase.from("profiles").select("phone").eq("id", user.id).maybeSingle();
      setPhone(profile?.phone ? formatPhone(profile.phone) : "");
    });
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    if (password.length < MIN_PASSWORD) {
      setMessage({ ok: false, text: `Use at least ${MIN_PASSWORD} characters.` });
      return;
    }
    if (password !== confirm) {
      setMessage({ ok: false, text: "The two passwords are different." });
      return;
    }
    setSaving(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) {
      setMessage({ ok: false, text: `Password NOT changed: ${error.message}` });
      return;
    }
    setPassword("");
    setConfirm("");
    setMessage({ ok: true, text: "Password changed. Use the new one next time you sign in." });
  }

  return (
    <div>
      <div className="page-header">
        <h1>My account</h1>
        <p>The admin account you are signed in with.</p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="card">
          <h2 className="mb-1 text-sm font-semibold text-metal-900">Signed in as</h2>
          <p className="text-lg font-semibold tabular-nums text-metal-900">{phone || "—"}</p>
          <p className="mt-1 text-sm text-metal-500">Admin accounts manage the platform only: they do not invest, deposit or play.</p>
        </div>

        <form onSubmit={save} className="card space-y-4" noValidate>
          <h2 className="text-sm font-semibold text-metal-900">Change password</h2>
          <div>
            <label htmlFor="new-password" className="label">New password</label>
            <input
              id="new-password"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-field"
              aria-describedby="new-password-hint"
            />
            <FieldHint id="new-password-hint">At least {MIN_PASSWORD} characters. A long phrase is easier to remember and harder to guess.</FieldHint>
          </div>
          <div>
            <label htmlFor="confirm-password" className="label">Repeat the new password</label>
            <input
              id="confirm-password"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="input-field"
            />
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-metal-700">
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="h-4 w-4 accent-emerald-700" />
            Show passwords
          </label>
          {message && (
            <p role="status" className={`rounded-lg px-3 py-2 text-sm ${message.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
              {message.text}
            </p>
          )}
          <button type="submit" disabled={saving} className="btn-primary w-full">
            {saving ? "Saving..." : "Change password"}
          </button>
        </form>
      </div>
    </div>
  );
}
