"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, formatDateTime, statusColor } from "@/lib/utils";

export default function DepositPage() {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("mobile_money");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");
  const [deposits, setDeposits] = useState<any[]>([]);

  useEffect(() => { loadDeposits(); }, []);

  async function loadDeposits() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase
      .from("deposits")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    setDeposits(data || []);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess(false);
    const cents = Math.round(parseFloat(amount) * 100);
    if (isNaN(cents) || cents <= 0) { setError("Enter a valid amount."); return; }

    setLoading(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setError("Not authenticated."); setLoading(false); return; }

    const reference = `DEP-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

    const { error: insertError } = await supabase.from("deposits").insert({
      user_id: user.id,
      amount_cents: cents,
      method,
      reference,
    });

    if (insertError) { setError(insertError.message); setLoading(false); return; }

    setSuccess(true);
    setAmount("");
    setLoading(false);
    loadDeposits();
  }

  return (
    <div>
      <div className="page-header">
        <h1>Deposit Funds</h1>
        <p>Add money to your Nexis wallet. Deposits require admin approval before they appear in your balance.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
        {/* Form */}
        <div className="lg:col-span-2">
          <div className="card">
            {success && (
              <div className="mb-6 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-sm text-emerald-400">
                Deposit submitted. It will appear in your balance once approved by an administrator.
              </div>
            )}
            {error && (
              <div className="mb-6 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-sm text-red-400">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="label">Amount (FCFA)</label>
                <div className="relative">
                  <input
                    type="number"
                    min="500"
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
                <label className="label">Payment Method</label>
                <select value={method} onChange={(e) => setMethod(e.target.value)} className="input-field">
                  <option value="mobile_money">Mobile Money</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="crypto">Cryptocurrency</option>
                </select>
              </div>
              <div className="bg-navy-800/50 rounded-lg p-4 text-xs text-navy-300 space-y-1">
                <p>After submitting, complete the payment using the reference code shown.</p>
                <p>An admin will verify and approve your deposit within 24 hours.</p>
              </div>
              <button type="submit" disabled={loading} className="btn-primary w-full">
                {loading ? "Submitting..." : "Submit Deposit"}
              </button>
            </form>
          </div>
        </div>

        {/* History */}
        <div className="lg:col-span-3">
          <h2 className="text-sm font-semibold text-white mb-4">Deposit History</h2>
          {deposits.length === 0 ? (
            <div className="card"><p className="text-sm text-navy-400">No deposits yet.</p></div>
          ) : (
            <div className="card !p-0 table-container">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Amount</th>
                    <th>Method</th>
                    <th>Reference</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {deposits.map((d) => (
                    <tr key={d.id}>
                      <td className="whitespace-nowrap">{formatDateTime(d.created_at)}</td>
                      <td className="font-semibold text-white">{formatMoney(d.amount_cents)}</td>
                      <td className="capitalize">{d.method.replace(/_/g, " ")}</td>
                      <td className="font-mono text-xs">{d.reference}</td>
                      <td><span className={statusColor(d.status)}>{d.status}</span></td>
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
