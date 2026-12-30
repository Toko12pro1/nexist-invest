"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import NexisLogo from "@/components/brand/NexisLogo";
import ThemeToggle from "@/components/ThemeToggle";
import { AdminIcon, type IconName } from "./_components/ui";

type NavItem = { href: string; label: string; icon: IconName };

const adminNav: { title: string; items: NavItem[] }[] = [
  {
    title: "Overview",
    items: [{ href: "/admin", label: "Overview", icon: "chart" }],
  },
  {
    title: "Operations",
    items: [
      { href: "/admin/users", label: "Users", icon: "users" },
      { href: "/admin/deposits", label: "Deposits", icon: "deposits" },
      { href: "/admin/payments", label: "Mobile Money", icon: "deposits" },
      { href: "/admin/withdrawals", label: "Withdrawals", icon: "withdrawals" },
      { href: "/admin/payouts", label: "Payouts", icon: "payouts" },
    ],
  },
  {
    title: "Products",
    items: [
      { href: "/admin/machines", label: "Machines", icon: "machines" },
      { href: "/admin/withdrawal-rules", label: "Withdrawal rules", icon: "rules" },
      { href: "/admin/promo-codes", label: "Promo Codes", icon: "promo" },
      { href: "/admin/casino", label: "Casino", icon: "casino" },
    ],
  },
  {
    title: "Engagement",
    items: [
      { href: "/admin/ambassadors", label: "Ambassadors", icon: "users" },
      { href: "/admin/announcements", label: "Announcements", icon: "megaphone" },
      { href: "/admin/flyers", label: "Flyers", icon: "promo" },
      { href: "/admin/videos", label: "Videos", icon: "video" },
      { href: "/admin/tasks", label: "Tasks", icon: "tasks" },
    ],
  },
  {
    title: "System",
    items: [
      { href: "/admin/settings", label: "Settings", icon: "settings" },
      { href: "/admin/audit-log", label: "Audit Log", icon: "log" },
    ],
  },
];

function AdminChip() {
  return (
    <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-800 ring-1 ring-amber-600/20">
      Admin
    </span>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
  }

  return (
    <div className="theme-light theme-app min-h-screen flex">
      {sidebarOpen && (
        <div className="fixed inset-0 bg-metal-900/40 backdrop-blur-[1px] z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      <aside
        className={cn(
          "fixed top-0 left-0 z-50 h-full w-60 bg-white border-r border-metal-100 flex flex-col transition-transform duration-200 lg:translate-x-0 lg:sticky lg:top-0 lg:h-screen",
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="h-16 flex items-center justify-between gap-2 px-5 border-b border-metal-100 shrink-0">
          <Link href="/admin" className="flex items-center gap-2.5" aria-label="Nexis Invest admin overview">
            <NexisLogo tone="graphite" showInvest={false} className="w-28" />
            <AdminChip />
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden -mr-1.5 p-1.5 rounded-lg text-metal-500 hover:bg-metal-50 hover:text-metal-900"
            aria-label="Close menu"
          >
            <AdminIcon name="close" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-5" aria-label="Admin">
          {adminNav.map((group) => (
            <div key={group.title}>
              <div className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-metal-500">{group.title}</div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setSidebarOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "relative flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors",
                        active
                          ? "bg-amber-50 text-amber-900 font-semibold"
                          : "text-metal-600 font-medium hover:bg-metal-50 hover:text-metal-900"
                      )}
                    >
                      {active && <span className="absolute left-0 top-1.5 bottom-1.5 w-0.75 rounded-r-full bg-amber-500" aria-hidden="true" />}
                      <AdminIcon name={item.icon} className={cn("w-4.5 h-4.5 shrink-0", active ? "text-amber-700" : "text-metal-500")} />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-metal-100 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] space-y-0.5">
          <div className="mb-1.5 px-1">
            <ThemeToggle />
          </div>
          <Link
            href="/admin/account"
            onClick={() => setSidebarOpen(false)}
            aria-current={pathname === "/admin/account" ? "page" : undefined}
            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-metal-600 hover:text-metal-900 hover:bg-metal-50 transition-colors"
          >
            <AdminIcon name="users" className="w-4.5 h-4.5 text-metal-500" />
            My account
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-lg text-sm font-medium text-metal-600 hover:text-red-700 hover:bg-red-50 transition-colors"
          >
            <AdminIcon name="logout" className="w-4.5 h-4.5" />
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden sticky top-0 z-30 h-14 flex items-center justify-between px-4 border-b border-metal-100 bg-white/95 backdrop-blur shrink-0">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="-ml-2 p-2 rounded-lg text-metal-600 hover:bg-metal-50 hover:text-metal-900"
            aria-label="Open menu"
          >
            <AdminIcon name="menu" className="w-6 h-6" />
          </button>
          <Link href="/admin" className="flex items-center gap-2" aria-label="Nexis Invest admin overview">
            <NexisLogo tone="graphite" showInvest={false} className="w-24" />
            <AdminChip />
          </Link>
          <ThemeToggle className="h-10! w-10!" />
        </header>

        <main className="flex-1 px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-6 sm:pb-[calc(1.5rem+env(safe-area-inset-bottom))] lg:px-8 lg:pt-8 lg:pb-[calc(2rem+env(safe-area-inset-bottom))]">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
