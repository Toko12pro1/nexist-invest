"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const FLAG_LABELS: Record<string, { label: string; desc: string }> = {
  real_money_enabled: { label: "Real Money", desc: "Enable real-money deposits and payouts." },
  casino_enabled: { label: "Casino", desc: "Allow users to access and play casino games." },
  withdrawals_enabled: { label: "Withdrawals", desc: "Allow users to request withdrawals." },
  maintenance_mode: { label: "Maintenance Mode", desc: "Show a maintenance banner and disable transactions." },
};

export default function AdminSettingsPage() {
  const [flags, setFlags] = useState<{ key: string; enabled: boolean }[]>([]);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => { load(); }, []);

  async function load() {
    const supabase = createClient();
    const { data } = await supabase.from("feature_flags").select("*").order("key");
    setFlags(data || []);
  }

  async function toggle(key: string, currentValue: boolean) {
    setSaving(key);
    const supabase = createClient();
    await supabase.from("feature_flags").update({ enabled: !currentValue, updated_at: new Date().toISOString() }).eq("key", key);
    setSaving(null);
    load();
  }

  return (
    <div>
      <div className="page-header">
        <h1>Settings</h1>
        <p>Platform-wide feature flags.</p>
      </div>

      <div className="max-w-2xl space-y-3">
        {flags.map((flag) => {
          const info = FLAG_LABELS[flag.key];
          return (
            <div key={flag.key} className="card flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-white">{info?.label || flag.key}</h3>
                <p className="text-sm text-navy-400">{info?.desc || ""}</p>
              </div>
              <button
                onClick={() => toggle(flag.key, flag.enabled)}
                disabled={saving === flag.key}
                className={`relative w-12 h-6 rounded-full transition-colors ${flag.enabled ? "bg-emerald-500" : "bg-navy-600"}`}
              >
                <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${flag.enabled ? "left-6.5" : "left-0.5"}`} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
