"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDateTime, statusColor, bpsToPercent } from "@/lib/utils";

interface Rules {
  min_cents: number;
  max_cents: number;
  fee_bps: number;
  flat_fee_cents: number;
  conditions_text: string;
}

export default function WithdrawPage() {
  const [amount, setAmount] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [rules, setRules] = useState<Rules | null>(null);
  const [balance, setBalance] = useState(0);
  const [accepted, setAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [withdrawals, setWithdrawals] = useState<any[]>([]);

  useEffect(() => { load(); }, []);

  async function load() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const [rulesRes, walletRes, withdrawalsRes] = await Promise.all([
      supabase.from("withdrawal_rules").select("*").single(),
      supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
      supabase.from("withdrawals").select("*").eq("user_id", user.id).order("created_at", { ascending: false }),
    ]);

    setRules(rulesRes.data);
    setBalance(walletRes.data?.balance_cents || 0);
    setWithdrawals(withdrawalsRes.data || []);
  }

  const cents = Math.round(parseFloat(amount) * 100) || 0;
  const feeCents = rules ? Math.max(Math.floor(cents * rules.fee_bps / 10000) + rules.flat_fee_cents, 0) : 0;
  const netCents = Math.max(cents - feeCents, 0);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!rules) return;
    setError("");
    setSuccess(false);

    if (cents < rules.min_cents) { setError(`Minimum withdrawal is ${formatMoney(rules.min_cents)}.`); return; }
    if (cents > rules.max_cents) { setError(`Maximum withdrawal is ${formatMoney(rules.max_cents)}.`); return; }
    if (cents > balance) { setError("Insufficient balance."); return; }
    if (!accepted && rules.conditions_text) { setError("You must accept the conditions."); return; }

    setLoading(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }

    const { error: rpcError } = await supabase.rpc("request_withdrawal", {
      p_user_id: user.id,
      p_amount_cents: cents,
      p_fee_cents: feeCents,
      p_promo_code: promoCode.toUpperCase() || null,
    });

    if (rpcError) { setError(rpcError.message); setLoading(false); return; }

    setSuccess(true);
    setAmount("");
    setPromoCode("");
    setAccepted(false);
    setLoading(false);
    load();
  }

  return (
    <div>
      <div className="page-header">
        <h1>Withdraw Funds</h1>
        <p>Request a withdrawal from your Nexis wallet. All withdrawals require admin approval.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
        <div className="lg:col-span-2">
          <div className="card">
            <div className="mb-6 text-sm text-navy-400">
              Available balance: <span className="text-white font-semibold">{formatMoney(balance)}</span>
            </div>

            {success && (
              <div className="mb-6 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-sm text-emerald-400">
                Withdrawal request submitted. You will receive funds once approved.
              </div>
            )}
            {error && (
              <div className="mb-6 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-sm text-red-400">{error}</div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="label">Amount (FCFA)</label>
                <div className="relative">
                  <input
                    type="number"
                    min="100"
                    step="100"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="input-field pr-16"
                    placeholder="0"
                    required
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-navy-400 text-sm font-medium">FCFA</span>
                </div>
              </div>

              <div>
                <label className="label">Promo Code <span className="text-navy-500">(optional — may waive fees)</span></label>
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  className="input-field uppercase"
                  placeholder="e.g. NOFEE"
                  autoComplete="off"
                />
              </div>

              {/* Fee breakdown */}
              {cents > 0 && rules && (
                <div className="bg-navy-800/50 rounded-xl p-4 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-navy-400">Amount</span>
                    <span className="text-white">{formatMoney(cents)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-navy-400">Fee ({bpsToPercent(rules.fee_bps)} + {formatMoney(rules.flat_fee_cents)})</span>
                    <span className="text-red-400">-{formatMoney(feeCents)}</span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-navy-700">
                    <span className="text-navy-200 font-medium">You receive</span>
                    <span className="text-emerald-400 font-semibold">{formatMoney(netCents)}</span>
                  </div>
                </div>
              )}

              {rules?.conditions_text && (
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accepted}
                    onChange={(e) => setAccepted(e.target.checked)}
                    className="mt-1 accent-emerald-500"
                  />
                  <span className="text-xs text-navy-300 leading-relaxed">{rules.conditions_text}</span>
                </label>
              )}

              <button type="submit" disabled={loading} className="btn-primary w-full">
                {loading ? "Submitting..." : "Request Withdrawal"}
              </button>
            </form>
          </div>
        </div>

        <div className="lg:col-span-3">
          <h2 className="text-sm font-semibold text-white mb-4">Withdrawal History</h2>
          {withdrawals.length === 0 ? (
            <div className="card"><p className="text-sm text-navy-400">No withdrawals yet.</p></div>
          ) : (
            <div className="card !p-0 table-container">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Amount</th>
                    <th>Fee</th>
                    <th>Net</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {withdrawals.map((w) => (
                    <tr key={w.id}>
                      <td className="whitespace-nowrap">{formatDateTime(w.created_at)}</td>
                      <td className="font-semibold text-white">{formatMoney(w.amount_cents)}</td>
                      <td className="text-red-400">{formatMoney(w.fee_cents)}</td>
                      <td className="text-emerald-400 font-semibold">{formatMoney(w.net_cents)}</td>
                      <td><span className={statusColor(w.status)}>{w.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
