"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const adminNav = [
  { href: "/admin", label: "Overview", icon: "chart" },
  { href: "/admin/users", label: "Users", icon: "users" },
  { href: "/admin/deposits", label: "Deposits", icon: "deposits" },
  { href: "/admin/withdrawals", label: "Withdrawals", icon: "withdrawals" },
  { href: "/admin/payouts", label: "Payouts", icon: "payouts" },
  { href: "/admin/machines", label: "Machines", icon: "machines" },
  { href: "/admin/withdrawal-rules", label: "Rules", icon: "rules" },
  { href: "/admin/promo-codes", label: "Promo Codes", icon: "promo" },
  { href: "/admin/announcements", label: "Announcements", icon: "megaphone" },
  { href: "/admin/videos", label: "Videos", icon: "video" },
  { href: "/admin/tasks", label: "Tasks", icon: "tasks" },
  { href: "/admin/casino", label: "Casino", icon: "casino" },
  { href: "/admin/settings", label: "Settings", icon: "settings" },
  { href: "/admin/audit-log", label: "Audit Log", icon: "log" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
  }

  return (
    <div className="min-h-screen flex bg-navy-950">
      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/60 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      <aside className={cn(
        "fixed top-0 left-0 z-50 h-full w-60 bg-navy-900 border-r border-navy-800 flex flex-col transition-transform duration-200 lg:translate-x-0 lg:static",
        sidebarOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className="h-16 flex items-center gap-2 px-4 border-b border-navy-800 shrink-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-gold-500 to-gold-600 flex items-center justify-center">
            <span className="text-navy-950 font-heading font-extrabold text-xs">N</span>
          </div>
          <span className="font-heading font-bold text-sm text-white">Admin Panel</span>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
          {adminNav.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  "flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors",
                  active
                    ? "bg-gold-500/10 text-gold-400 font-medium"
                    : "text-navy-300 hover:text-white hover:bg-navy-800/60"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-navy-800 p-3 space-y-2">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-navy-300 hover:text-white hover:bg-navy-800/60 transition-colors"
          >
            Back to App
          </Link>
          <button
            onClick={handleLogout}
            className="w-full text-left px-3 py-2 rounded-lg text-sm text-navy-400 hover:text-red-400 transition-colors"
          >
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden h-14 flex items-center justify-between px-4 border-b border-navy-800 bg-navy-950 shrink-0">
          <button onClick={() => setSidebarOpen(true)} className="p-2 text-navy-300 hover:text-white">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
            </svg>
          </button>
          <span className="font-heading font-bold text-gold-400 text-sm">Admin</span>
          <div className="w-10" />
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
