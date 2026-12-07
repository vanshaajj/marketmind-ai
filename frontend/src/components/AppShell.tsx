"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  Calculator,
  CheckSquare,
  ChevronRight,
  Globe2,
  LayoutDashboard,
  Link2,
  Megaphone,
  Orbit,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
} from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { FloatingAssistant } from "@/components/FloatingAssistant";

const NAV_ITEMS = [
  { href: "/", label: "Command center", icon: LayoutDashboard, group: "Overview" },
  { href: "/research", label: "Market intelligence", icon: Globe2, group: "Intelligence" },
  { href: "/audience", label: "Audience studio", icon: Users, group: "Intelligence" },
  { href: "/strategy", label: "Growth strategy", icon: Target, group: "Plan & create" },
  { href: "/budget", label: "Budget planner", icon: Calculator, group: "Plan & create" },
  { href: "/campaigns", label: "Campaign studio", icon: Megaphone, group: "Plan & create" },
  { href: "/approvals", label: "Approval center", icon: CheckSquare, group: "Operate" },
  { href: "/analytics", label: "Performance", icon: BarChart3, group: "Operate" },
  { href: "/integrations", label: "Ad connections", icon: Link2, group: "Operate" },
];

const SCROLL_REVEAL_SELECTOR = [
  ".app-content h1",
  ".app-content section",
  ".app-content article",
  ".app-content .flow-node",
  ".app-content .rounded-xl.bg-navy-800.border.border-slate-800",
].join(", ");

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const activePage = NAV_ITEMS.find((item) => item.href === pathname) || NAV_ITEMS[0];
  const groups = [...new Set(NAV_ITEMS.map((item) => item.group))];

  useEffect(() => {
    const content = document.querySelector<HTMLElement>(".app-content");
    if (!content || !("IntersectionObserver" in window)) return;

    const observed = new Set<HTMLElement>();
    let revealIndex = 0;
    const observer = new IntersectionObserver(
      (entries, currentObserver) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            currentObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -32px 0px" },
    );

    function observeNode(node: Node) {
      if (!(node instanceof HTMLElement)) return;

      const targets: HTMLElement[] = [];
      if (node.matches(SCROLL_REVEAL_SELECTOR)) targets.push(node);
      targets.push(...node.querySelectorAll<HTMLElement>(SCROLL_REVEAL_SELECTOR));

      targets.forEach((target) => {
        if (observed.has(target)) return;
        observed.add(target);
        target.classList.add("scroll-reveal");
        target.style.setProperty("--scroll-reveal-delay", `${(revealIndex % 4) * 55}ms`);
        revealIndex += 1;
        observer.observe(target);
      });
    }

    observeNode(content);
    const mutations = new MutationObserver((records) => {
      records.forEach((record) => record.addedNodes.forEach(observeNode));
    });
    mutations.observe(content, { childList: true, subtree: true });

    return () => {
      mutations.disconnect();
      observer.disconnect();
      observed.forEach((target) => {
        target.classList.remove("scroll-reveal", "is-visible");
        target.style.removeProperty("--scroll-reveal-delay");
      });
    };
  }, [pathname]);

  return (
    <div className="app-backdrop min-h-screen text-slate-100">
      <div className="app-frame mx-auto flex min-h-screen max-w-[1720px] gap-4 p-3 sm:gap-5 sm:p-5">
        <aside className="app-sidebar glass-surface flex w-full shrink-0 flex-col lg:sticky lg:top-5 lg:h-[calc(100vh-2.5rem)] lg:w-[250px]">
          <Link href="/" className="brand-lockup flex items-center gap-3 px-5 py-5">
            <div className="brand-mark relative flex h-11 w-11 items-center justify-center rounded-2xl">
              <Orbit className="brand-mark-icon h-[22px] w-[22px]" strokeWidth={1.7} />
              <span className="brand-mark-status absolute -bottom-1 -right-1 h-3 w-3 rounded-full" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold tracking-[0.17em] text-white">MARKETMIND</p>
              <p className="mt-1 text-[9px] font-medium uppercase tracking-[0.2em] text-slate-500">AI growth platform</p>
            </div>
          </Link>

          <div className="mx-4 border-t border-white/[0.07]" />

          <nav aria-label="Main navigation" className="app-nav flex-1 space-y-5 overflow-y-auto px-3 py-5">
            {groups.map((group) => (
              <div key={group} className="space-y-1.5">
                <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-600">{group}</p>
                {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`app-nav-link group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition ${
                        active
                          ? "is-active text-white"
                          : "text-slate-400 hover:bg-white/[0.045] hover:text-slate-100"
                      }`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${active ? "text-teal-200" : "text-slate-500 group-hover:text-slate-300"}`} />
                      <span className="flex-1">{item.label}</span>
                      {active && <ChevronRight className="h-3.5 w-3.5 text-teal-200/80" />}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="mx-3 mb-3 rounded-2xl border border-teal-300/10 bg-gradient-to-br from-teal-300/[0.09] to-sky-400/[0.035] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-teal-100">
              <ShieldCheck className="h-4 w-4 text-teal-200" />
              Human approval enabled
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
              Campaigns stay drafts. Spend and publishing require your approval.
            </p>
          </div>
          <div className="flex items-center justify-between border-t border-white/[0.07] px-5 py-4">
            <div className="flex items-center gap-2 text-[11px] text-slate-500">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-teal-300 opacity-30" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-teal-300" />
              </span>
              Local-first workspace
            </div>
            <Sparkles className="h-3.5 w-3.5 text-sky-300/70" />
          </div>
        </aside>

        <main className="app-main min-w-0 flex-1">
          <header className="app-topbar glass-surface mb-5 flex items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
            <div className="flex min-w-0 items-center gap-2 text-xs text-slate-500">
              <span className="hidden sm:inline">Workspace</span>
              <ChevronRight className="hidden h-3.5 w-3.5 sm:inline" />
              <span className="truncate font-medium text-slate-200">{activePage.label}</span>
            </div>
            <div className="flex shrink-0 items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.035] px-3 py-1.5 text-[11px] text-slate-300">
              <Activity className="h-3.5 w-3.5 text-teal-200" />
              <span>Private AI workspace</span>
            </div>
          </header>
          <div className="app-content px-1 pb-8 sm:px-2">{children}</div>
        </main>
      </div>
      <FloatingAssistant />
    </div>
  );
}
