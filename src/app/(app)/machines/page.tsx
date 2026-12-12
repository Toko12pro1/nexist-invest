"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney, bpsToPercent, formatDate } from "@/lib/utils";

interface Machine {
  id: string;
  name: string;
  price_cents: number;
  rate_bps: number;
  period_days: number;
  max_per_user: number;
}

interface UserMachine {
  id: string;
  machine_id: string;
  price_paid_cents: number;
  rate_bps: number;
  period_days: number;
  status: string;
  started_at: string;
  next_payout_at: string;
  machines: { name: string } | null;
}

export default function MachinesPage() {
  const [machines, setMachines] = useState<Machine[]>([]);
  const [userMachines, setUserMachines] = useState<UserMachine[]>([]);
  const [balance, setBalance] = useState(0);
  const [buying, setBuying] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"browse" | "mine">("browse");

  useEffect(() => { load(); }, []);

  async function load() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const [machinesRes, userMachinesRes, walletRes] = await Promise.all([
      supabase.from("machines").select("*").eq("active", true).order("price_cents"),
      supabase.from("user_machines").select("*, machines(name)").eq("user_id", user.id).order("started_at", { ascending: false }),
      supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
    ]);

    setMachines(machinesRes.data || []);
    setUserMachines((userMachinesRes.data as any) || []);
    setBalance(walletRes.data?.balance_cents || 0);
  }

  async function buyMachine(machine: Machine) {
    setError("");
    if (balance < machine.price_cents) {
      setError("Insufficient balance. Please deposit funds first.");
      return;
    }
    setBuying(machine.id);

    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setBuying(null); return; }

    const ownedCount = userMachines.filter((um) => um.machine_id === machine.id && um.status === "active").length;
    if (ownedCount >= machine.max_per_user) {
      setError(`You already own the maximum (${machine.max_per_user}) of this machine.`);
      setBuying(null);
      return;
    }

    const nextPayout = new Date();
    nextPayout.setDate(nextPayout.getDate() + machine.period_days);

    const { error: rpcError } = await supabase.rpc("buy_machine", {
      p_user_id: user.id,
      p_machine_id: machine.id,
      p_price: machine.price_cents,
      p_rate_bps: machine.rate_bps,
      p_period_days: machine.period_days,
      p_next_payout_at: nextPayout.toISOString(),
    });

    if (rpcError) {
      setError(rpcError.message);
    }

    setBuying(null);
    load();
  }

  return (
    <div>
      <div className="page-header">
        <h1>Investment Machines</h1>
        <p>Deploy your capital into machines that generate returns over defined periods.</p>
      </div>

      <div className="flex items-center gap-1 bg-navy-900 border border-navy-700/50 rounded-lg p-1 w-fit mb-8">
        {(["browse", "mine"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
              tab === t ? "bg-emerald-500/15 text-emerald-400" : "text-navy-300 hover:text-white"
            }`}
          >
            {t === "browse" ? "Browse Machines" : `My Machines (${userMachines.length})`}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-6 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-sm text-red-400">
          {error}
        </div>
      )}

      {tab === "browse" ? (
        <div>
          <div className="mb-4 text-sm text-navy-400">
            Your balance: <span className="text-white font-semibold">{formatMoney(balance)}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {machines.map((m) => {
              const ownedCount = userMachines.filter((um) => um.machine_id === m.id && um.status === "active").length;
              const canBuy = ownedCount < m.max_per_user && balance >= m.price_cents;
              return (
                <div key={m.id} className="card-hover flex flex-col">
                  <div className="flex items-center gap-3 mb-5">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/20 to-emerald-600/10 border border-emerald-500/20 flex items-center justify-center">
                      <svg className="w-5 h-5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 3v1.5M4.5 8.25H3m18 0h-1.5M4.5 12H3m18 0h-1.5m-15 3.75H3m18 0h-1.5M8.25 19.5V21M12 3v1.5m0 15V21m3.75-18v1.5m0 15V21m-9-1.5h10.5a2.25 2.25 0 002.25-2.25V6.75a2.25 2.25 0 00-2.25-2.25H6.75A2.25 2.25 0 004.5 6.75v10.5a2.25 2.25 0 002.25 2.25z" />
                      </svg>
                    </div>
                    <h3 className="font-heading font-bold text-white">{m.name}</h3>
                  </div>
                  <div className="flex-1 space-y-3">
                    <div className="flex justify-between text-sm">
                      <span className="text-navy-400">Price</span>
                      <span className="text-white font-semibold">{formatMoney(m.price_cents)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-navy-400">Return Rate</span>
                      <span className="text-emerald-400 font-semibold">{bpsToPercent(m.rate_bps)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-navy-400">Period</span>
                      <span className="text-white font-semibold">{m.period_days} days</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-navy-400">Est. Return</span>
                      <span className="text-gold-400 font-semibold">
                        {formatMoney(Math.floor(m.price_cents * m.rate_bps / 10000))}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-navy-400">You own</span>
                      <span className="text-navy-200">{ownedCount} / {m.max_per_user}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => buyMachine(m)}
                    disabled={!canBuy || buying === m.id}
                    className="btn-primary w-full mt-5 text-sm"
                  >
                    {buying === m.id ? "Processing..." : !canBuy ? (balance < m.price_cents ? "Insufficient funds" : "Max owned") : "Buy Machine"}
                  </button>
                </div>
              );
            })}
            {machines.length === 0 && (
              <div className="card col-span-full"><p className="text-sm text-navy-400">No machines available at this time. Check back soon.</p></div>
            )}
          </div>
        </div>
      ) : (
        <div>
          {userMachines.length === 0 ? (
            <div className="card"><p className="text-sm text-navy-400">You don&apos;t own any machines yet. Browse the catalogue to get started.</p></div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {userMachines.map((um) => (
                <div key={um.id} className="card">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-heading font-bold text-white">{(um as any).machines?.name || "Machine"}</h3>
                    <span className={`badge ${um.status === "active" ? "badge-success" : "badge-neutral"}`}>{um.status}</span>
                  </div>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-navy-400">Invested</span>
                      <span className="text-white font-semibold">{formatMoney(um.price_paid_cents)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-navy-400">Rate</span>
                      <span className="text-emerald-400 font-semibold">{bpsToPercent(um.rate_bps)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-navy-400">Started</span>
                      <span className="text-navy-200">{formatDate(um.started_at)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-navy-400">Next Payout</span>
                      <span className="text-gold-400 font-semibold">{formatDate(um.next_payout_at)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
