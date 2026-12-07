"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Calculator,
  CheckSquare,
  Globe2,
  LayoutDashboard,
  Link2,
  Megaphone,
  Target,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/research", label: "Market Research", icon: Globe2 },
  { href: "/audience", label: "Audience Intelligence", icon: Users },
  { href: "/strategy", label: "Strategy Workspace", icon: Target },
  { href: "/budget", label: "Budget Simulator", icon: Calculator },
  { href: "/campaigns", label: "Campaign Studio", icon: Megaphone },
  { href: "/approvals", label: "Approval Center", icon: CheckSquare },
  { href: "/analytics", label: "Performance Analytics", icon: BarChart3 },
  { href: "/integrations", label: "Ad Account Integrations", icon: Link2 },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-navy-900 text-slate-100 flex flex-col lg:flex-row">
      <aside className="w-full lg:w-64 shrink-0 bg-navy-800 border-b lg:border-b-0 lg:border-r border-slate-800/80 flex flex-col justify-between">
        <div>
          <div className="px-6 py-5 border-b border-slate-800/80">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-sky-400 to-teal-400 flex items-center justify-center text-navy-950 font-bold text-sm">
                MM
              </div>
              <div>
                <p className="text-sm font-semibold tracking-wider text-white">
                  MARKETMIND AI
                </p>
                <p className="text-[11px] text-slate-400">
                  Local-First Marketing OS
                </p>
              </div>
            </div>
          </div>

          <nav className="p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    active
                      ? "bg-sky-500/15 text-sky-300 border border-sky-400/25"
                      : "text-slate-300 hover:bg-navy-700/70 hover:text-white border border-transparent"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="p-4 m-3 rounded-lg bg-navy-900/80 border border-slate-800 text-xs text-slate-400 space-y-1.5">
          <div className="flex items-center gap-1.5 text-teal-300 font-medium">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Human-in-the-Loop Active</span>
          </div>
          <p className="leading-relaxed">
            No external spend or ad publishing happens without explicit founder
            approval.
          </p>
        </div>
      </aside>

      <main className="flex-1 min-w-0 p-5 sm:p-8">{children}</main>
    </div>
  );
}
