"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);

    const supabase = createClient();
    const { error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          promo_code: promoCode.toUpperCase() || undefined,
        },
      },
    });

    if (authError) {
      setError(authError.message);
      setLoading(false);
      return;
    }

    router.push("/dashboard");
    router.refresh();
  }

  return (
    <div className="min-h-screen flex">
      {/* Left panel — branding */}
      <div className="hidden lg:flex lg:w-1/2 relative bg-navy-900 items-center justify-center p-12 overflow-hidden">
        <div className="absolute inset-0">
          <div className="absolute bottom-20 right-10 w-96 h-96 bg-emerald-500/8 rounded-full blur-3xl" />
          <div className="absolute top-20 left-10 w-72 h-72 bg-gold-500/6 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-md">
          <div className="flex items-center gap-3 mb-10">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-600 flex items-center justify-center">
              <span className="text-navy-950 font-heading font-extrabold text-base">N</span>
            </div>
            <span className="font-heading font-bold text-xl text-white">Nexis<span className="text-emerald-400">Invest</span></span>
          </div>
          <h2 className="text-3xl font-heading font-extrabold text-white leading-tight mb-4">
            Start building<br />your portfolio today.
          </h2>
          <p className="text-navy-300 leading-relaxed mb-10">
            Join thousands of investors using Nexis machines to grow their capital.
            Set up takes less than two minutes.
          </p>
          <div className="grid grid-cols-2 gap-4">
            {[
              { label: "Earning channels", value: "4+" },
              { label: "Payout frequency", value: "Per period" },
              { label: "Withdrawal", value: "Flexible" },
              { label: "Casino", value: "Provably fair" },
            ].map((stat) => (
              <div key={stat.label} className="bg-navy-800/60 border border-navy-700/40 rounded-xl p-4">
                <div className="text-lg font-heading font-bold text-white">{stat.value}</div>
                <div className="text-xs text-navy-400 mt-0.5">{stat.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right panel — form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12 bg-navy-950">
        <div className="w-full max-w-md">
          <div className="lg:hidden flex items-center gap-2.5 mb-10">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-emerald-600 flex items-center justify-center">
              <span className="text-navy-950 font-heading font-extrabold text-sm">N</span>
            </div>
            <span className="font-heading font-bold text-lg text-white">Nexis<span className="text-emerald-400">Invest</span></span>
          </div>

          <h1 className="text-2xl font-heading font-bold text-white mb-1">Create your account</h1>
          <p className="text-navy-400 mb-8">Start investing in under two minutes</p>

          {error && (
            <div className="mb-6 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-sm text-red-400">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="fullName" className="label">Full Name</label>
              <input
                id="fullName"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="input-field"
                placeholder="John Doe"
                required
                autoComplete="name"
              />
            </div>
            <div>
              <label htmlFor="email" className="label">Email</label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field"
                placeholder="you@example.com"
                required
                autoComplete="email"
              />
            </div>
            <div>
              <label htmlFor="password" className="label">Password</label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-field"
                placeholder="Minimum 8 characters"
                required
                minLength={8}
                autoComplete="new-password"
              />
            </div>
            <div>
              <label htmlFor="promoCode" className="label">
                Promo Code <span className="text-navy-500">(optional)</span>
              </label>
              <input
                id="promoCode"
                type="text"
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value)}
                className="input-field uppercase"
                placeholder="e.g. NEXIS2024"
                autoComplete="off"
              />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full mt-2">
              {loading ? "Creating account..." : "Create Account"}
            </button>
          </form>

          <p className="mt-6 text-xs text-navy-500 text-center leading-relaxed">
            By creating an account, you agree to our Terms of Service and acknowledge that investment involves risk.
          </p>

          <p className="mt-6 text-center text-sm text-navy-400">
            Already have an account?{" "}
            <Link href="/login" className="text-emerald-400 hover:text-emerald-300 font-medium transition-colors">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
