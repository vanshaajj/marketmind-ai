"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Activity,
  ArrowRight,
  BadgeCheck,
  BarChart3,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Cpu,
  Database,
  Globe2,
  LoaderCircle,
  Plus,
  RefreshCw,
  Rocket,
  Sparkles,
  Target,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import {
  createBusiness,
  fetchHealth,
  getLatestFullMarketPlan,
  getPerformanceSummary,
  getResearch,
  listAdConnections,
  listApprovals,
  listBusinesses,
  runFullMarketPlan,
  type BusinessProfile,
  type FullMarketPlanResponse,
  type HealthResponse,
  type PerformanceSummary,
  type ResearchFinding,
} from "@/lib/api";

type WorkspaceSnapshot = {
  findings: ResearchFinding[];
  hasPlan: boolean;
  pendingApprovals: number;
  connectedAccounts: number;
  performance: PerformanceSummary | null;
};

const EMPTY_SNAPSHOT: WorkspaceSnapshot = {
  findings: [],
  hasPlan: false,
  pendingApprovals: 0,
  connectedAccounts: 0,
  performance: null,
};

function HealthChip({ label, status }: { label: string; status?: string }) {
  const healthy = status === "ok" || status === "healthy";
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-black/10 px-2.5 py-1 text-[11px] text-slate-300">
      <span className={`h-1.5 w-1.5 rounded-full ${healthy ? "bg-teal-300 shadow-[0_0_10px_rgba(114,240,208,.75)]" : "bg-amber-300"}`} />
      {label}
    </span>
  );
}

function FlowStep({
  href,
  number,
  title,
  subtitle,
  detail,
  icon: Icon,
  ready,
  attention,
}: {
  href: string;
  number: string;
  title: string;
  subtitle: string;
  detail: string;
  icon: LucideIcon;
  ready: boolean;
  attention?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`flow-node ${ready ? "is-ready" : "is-pending"} group min-w-0 rounded-2xl border p-4 transition hover:-translate-y-1 hover:border-teal-200/30`}
    >
      <div className="flex items-start justify-between gap-3">
        <span className={`flex h-9 w-9 items-center justify-center rounded-xl border ${ready ? "border-teal-200/15 bg-teal-200/10 text-teal-100" : "border-slate-500/15 bg-slate-500/10 text-slate-400"}`}>
          <Icon className="h-4 w-4" />
        </span>
        <span className={`rounded-full px-2 py-1 text-[9px] font-semibold uppercase tracking-wider ${attention ? "bg-amber-300/10 text-amber-200" : ready ? "bg-teal-300/10 text-teal-100" : "bg-slate-500/10 text-slate-400"}`}>
          {attention ? "Review" : ready ? "Ready" : "Next"}
        </span>
      </div>
      <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">STEP {number}</p>
      <h3 className="mt-1 text-sm font-semibold text-slate-100">{title}</h3>
      <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{subtitle}</p>
      <p className="mt-3 border-t border-white/[0.06] pt-3 text-[10px] text-slate-500">{detail}</p>
    </Link>
  );
}

export default function DashboardPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [businesses, setBusinesses] = useState<BusinessProfile[]>([]);
  const [businessId, setBusinessId] = useState("");
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot>(EMPTY_SNAPSHOT);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState("");
  const [planError, setPlanError] = useState("");
  const [plan, setPlan] = useState<FullMarketPlanResponse | null>(null);
  const [runningPlan, setRunningPlan] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [industry, setIndustry] = useState("");
  const [location, setLocation] = useState("");
  const [targetMarket, setTargetMarket] = useState("");
  const [customerType, setCustomerType] = useState<"B2B" | "B2C" | "Both">("B2B");
  const [monthlyBudget, setMonthlyBudget] = useState("2500");
  const [currency, setCurrency] = useState("USD");
  const [businessObjective, setBusinessObjective] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");

  const business = businesses.find((item) => item.id === businessId);
  const currencySummary = useMemo(
    () => snapshot.performance?.currencies.find((item) => item.currency === business?.currency),
    [snapshot.performance, business?.currency],
  );
  const workflow = [
    {
      href: "/",
      number: "01",
      title: "Business context",
      subtitle: "Your saved profile grounds every recommendation.",
      detail: business ? `${business.industry} · ${business.target_market}` : "Save a business profile to begin",
      icon: Building2,
      ready: Boolean(business),
    },
    {
      href: "/research",
      number: "02",
      title: "Market signals",
      subtitle: "Gather evidence, competitors, and emerging trends.",
      detail: `${snapshot.findings.length} saved evidence ${snapshot.findings.length === 1 ? "item" : "items"}`,
      icon: Globe2,
      ready: snapshot.findings.length > 0,
    },
    {
      href: "/research",
      number: "03",
      title: "AI growth plan",
      subtitle: "Turn research into audiences, strategy, and drafts.",
      detail: plan ? `${plan.finding_count} findings · ${plan.generated.campaign_drafts} drafts` : "Generate a grounded plan",
      icon: Sparkles,
      ready: snapshot.hasPlan || Boolean(plan),
    },
    {
      href: "/approvals",
      number: "04",
      title: "Founder review",
      subtitle: "Review recommendations before external action.",
      detail: `${snapshot.pendingApprovals} awaiting your decision`,
      icon: BadgeCheck,
      ready: snapshot.pendingApprovals === 0 && snapshot.hasPlan,
      attention: snapshot.pendingApprovals > 0,
    },
    {
      href: "/analytics",
      number: "05",
      title: "Measure & improve",
      subtitle: "Use connected account results to guide the next cycle.",
      detail: snapshot.connectedAccounts
        ? `${snapshot.connectedAccounts} ad account${snapshot.connectedAccounts === 1 ? "" : "s"} connected`
        : "Connect an ad account to automate measurement",
      icon: BarChart3,
      ready: snapshot.connectedAccounts > 0 || Boolean(snapshot.performance?.row_count),
    },
  ];

  const refreshWorkspace = useCallback(async (id: string) => {
    if (!id) {
      setSnapshot(EMPTY_SNAPSHOT);
      return;
    }
    setWorkspaceLoading(true);
    const results = await Promise.allSettled([
      getResearch(id),
      getLatestFullMarketPlan(id),
      listApprovals(id),
      listAdConnections(id),
      getPerformanceSummary(id),
    ]);
    const [researchResult, planResult, approvalsResult, connectionsResult, performanceResult] = results;
    const findings = researchResult.status === "fulfilled" ? researchResult.value.findings : [];
    const latestPlan = planResult.status === "fulfilled" ? planResult.value.plan : null;
    const approvals = approvalsResult.status === "fulfilled"
      ? approvalsResult.value.filter((approval: { decision: string }) => approval.decision === "pending").length
      : 0;
    const connections = connectionsResult.status === "fulfilled"
      ? connectionsResult.value.filter((connection) => connection.status === "connected").length
      : 0;
    const performance = performanceResult.status === "fulfilled" ? performanceResult.value : null;
    setSnapshot({
      findings,
      hasPlan: Boolean(latestPlan),
      pendingApprovals: approvals,
      connectedAccounts: connections,
      performance,
    });
    if (latestPlan) setPlan(latestPlan);
    const failedRequests = results.filter((result) => result.status === "rejected").length;
    setDashboardError(failedRequests ? "Some workspace signals could not be loaded. Refresh to retry." : "");
    setWorkspaceLoading(false);
  }, []);

  useEffect(() => {
    Promise.all([fetchHealth(), listBusinesses()])
      .then(([systemHealth, rows]) => {
        setHealth(systemHealth);
        setBusinesses(rows);
        setBusinessId((current) => current || rows[0]?.id || "");
      })
      .catch((cause) => setDashboardError(cause instanceof Error ? cause.message : "Could not connect to the workspace."));
  }, []);

  useEffect(() => {
    void refreshWorkspace(businessId);
  }, [businessId, refreshWorkspace]);

  async function handleRunPlan() {
    if (!businessId) return;
    setRunningPlan(true);
    setPlanError("");
    try {
      const generated = await runFullMarketPlan({ business_id: businessId });
      setPlan(generated);
      await refreshWorkspace(businessId);
    } catch (cause) {
      setPlanError(cause instanceof Error ? cause.message : "Could not run the AI growth plan.");
    } finally {
      setRunningPlan(false);
    }
  }

  async function refreshSystemStatus() {
    setDashboardError("");
    try {
      const currentHealth = await fetchHealth();
      setHealth(currentHealth);
      if (businessId) await refreshWorkspace(businessId);
    } catch (cause) {
      setDashboardError(cause instanceof Error ? cause.message : "Could not refresh system status.");
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setFormError("");
    setFormSuccess("");
    try {
      const created = await createBusiness({
        name,
        description,
        industry,
        location,
        target_market: targetMarket,
        customer_type: customerType,
        monthly_budget: Number(monthlyBudget),
        currency,
        business_objective: businessObjective,
        website_url: websiteUrl.trim() || null,
        products: [],
      });
      setBusinesses((previous) => [created, ...previous]);
      setBusinessId(created.id);
      setFormSuccess(`Business profile "${created.name}" saved.`);
      setName("");
      setDescription("");
      setIndustry("");
      setLocation("");
      setTargetMarket("");
      setBusinessObjective("");
      setWebsiteUrl("");
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : "Could not save the business profile.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1450px] space-y-6">
      <section className="hero-glow relative isolate overflow-hidden rounded-[26px] border border-white/[0.09] p-6 shadow-[0_30px_90px_rgba(0,0,0,.24)] sm:p-8 lg:p-10">
        <div className="hero-orb-wrap pointer-events-none absolute right-0 top-1/2 hidden -translate-y-1/2 lg:block" aria-hidden="true">
          <div className="hero-orb">
            <span className="hero-orb-ring hero-orb-ring-cyan" />
            <span className="hero-orb-ring hero-orb-ring-violet" />
            <span className="hero-orb-satellite hero-orb-satellite-cyan" />
            <span className="hero-orb-satellite hero-orb-satellite-violet" />
          </div>
        </div>
        <div className="relative z-10 grid gap-8 lg:grid-cols-[1.4fr_.8fr] lg:items-end">
          <div className="max-w-3xl">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-teal-200/15 bg-teal-200/[0.06] px-3 py-1.5 text-[11px] font-medium text-teal-100">
              <Sparkles className="h-3.5 w-3.5" />
              Your AI marketing command center
            </div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">Good to see you</p>
            <h1 className="mt-2 text-3xl font-semibold leading-tight tracking-tight text-white sm:text-4xl lg:text-[42px]">
              Turn market signals into
              <span className="block bg-gradient-to-r from-teal-200 via-sky-200 to-indigo-200 bg-clip-text text-transparent">your next growth move.</span>
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-300">
              Research, local AI planning, campaign review, and live performance insights — connected in one evidence-led workflow.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleRunPlan}
                disabled={!businessId || runningPlan}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-teal-200 to-sky-200 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-[0_8px_28px_rgba(85,226,203,.16)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {runningPlan ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
                {runningPlan ? "Building your plan..." : "Run AI growth plan"}
                {!runningPlan && <ArrowRight className="h-4 w-4" />}
              </button>
              <Link href="/research" className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-white/[0.08]">
                Explore research <ChevronRight className="h-4 w-4" />
              </Link>
            </div>
            {planError && <p role="alert" className="mt-3 text-xs text-rose-300">{planError}</p>}
          </div>

          <div className="relative rounded-2xl border border-white/[0.08] bg-slate-950/25 p-4 backdrop-blur-md sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Workspace health</p>
                <p className="mt-1 text-sm font-medium text-slate-100">Your stack at a glance</p>
              </div>
              <button
                type="button"
                onClick={refreshSystemStatus}
                disabled={workspaceLoading}
                aria-label="Refresh system status"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-teal-100 transition hover:bg-white/[0.08] disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${workspaceLoading ? "animate-spin" : ""}`} />
              </button>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <HealthChip label="API" status={health?.status} />
              <HealthChip label="Database" status={health?.database.status} />
              <HealthChip label="Local AI" status={health?.ollama.status} />
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/[0.07] pt-4">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Profiles</p>
                <p className="mt-1 text-xl font-semibold text-white">{businesses.length}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Evidence saved</p>
                <p className="mt-1 text-xl font-semibold text-white">{snapshot.findings.length}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {dashboardError && (
        <div role="alert" className="rounded-2xl border border-amber-300/15 bg-amber-300/[0.06] px-4 py-3 text-sm text-amber-100">
          {dashboardError}
        </div>
      )}

      <section className="glass-surface rounded-[24px] p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-teal-100">
              <Workflow className="h-4 w-4" />
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em]">Agent orchestration</p>
            </div>
            <h2 className="mt-2 text-lg font-semibold text-white sm:text-xl">From business context to measurable growth</h2>
            <p className="mt-1 text-xs text-slate-400">Follow the flow. Each stage feeds evidence into the next.</p>
          </div>
          <select
            aria-label="Select business profile"
            value={businessId}
            onChange={(event) => {
              setBusinessId(event.target.value);
              setPlan(null);
            }}
            disabled={!businesses.length}
            className="min-w-[210px] rounded-xl border border-white/10 bg-slate-950/50 px-3 py-2 text-sm text-slate-100"
          >
            {businesses.length === 0 && <option value="">No saved profile</option>}
            {businesses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr_auto_1fr] 2xl:items-center">
          {workflow.map((step, index) => (
            <div key={step.number} className="contents">
              <FlowStep {...step} />
              {index < workflow.length - 1 && <div className="flow-connector mx-auto hidden w-full 2xl:block" />}
            </div>
          ))}
        </div>
        {workspaceLoading && <p className="mt-4 text-[11px] text-slate-500">Refreshing connected workspace signals…</p>}
        {snapshot.pendingApprovals > 0 && (
          <Link href="/approvals" className="mt-5 flex items-center justify-between rounded-xl border border-amber-200/15 bg-amber-200/[0.045] px-4 py-3 text-sm text-amber-100">
            <span>{snapshot.pendingApprovals} recommendation{snapshot.pendingApprovals === 1 ? "" : "s"} need your review before action.</span>
            <span className="inline-flex items-center gap-1 text-xs">Review <ArrowRight className="h-3.5 w-3.5" /></span>
          </Link>
        )}
      </section>

        {businesses.length > 0 && (
          <section>
            <div className="mb-3 flex items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">Your workspace</p>
                <h2 className="mt-1 text-lg font-semibold text-white">Business portfolios</h2>
              </div>
              <span className="text-[11px] text-slate-500">{businesses.length} profile{businesses.length === 1 ? "" : "s"}</span>
            </div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {businesses.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => {
                    setBusinessId(item.id);
                    setPlan(null);
                  }}
                  className={`rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 ${
                    item.id === businessId
                      ? "border-teal-200/20 bg-teal-200/[0.045]"
                      : "border-white/[0.08] bg-slate-900/45 hover:border-white/[0.16]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-200/[0.08] text-sky-100">
                      <Building2 className="h-4 w-4" />
                    </span>
                    {item.id === businessId && <span className="rounded-full bg-teal-200/10 px-2 py-1 text-[9px] font-semibold uppercase tracking-wider text-teal-100">Selected</span>}
                  </div>
                  <h3 className="mt-3 truncate text-sm font-semibold text-white">{item.name}</h3>
                  <p className="mt-1 truncate text-xs text-slate-400">{item.industry} · {item.location}</p>
                  <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-3 text-[10px]">
                    <span className="text-slate-500">{item.customer_type} · monthly budget</span>
                    <span className="font-medium text-teal-100">{item.currency} {Number(item.monthly_budget).toLocaleString()}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

      <section className="grid min-w-0 gap-4 lg:grid-cols-[1.15fr_.85fr]">
        <article className="glass-surface min-w-0 rounded-[24px] p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-sky-200">
                <BookOpen className="h-4 w-4" />
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em]">Evidence feed</p>
              </div>
              <h2 className="mt-2 text-lg font-semibold text-white">Recent market signals</h2>
            </div>
            <Link href="/research" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-sky-200 hover:bg-white/[0.04]">
              Open research <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {snapshot.findings.length ? (
            <div className="mt-4 divide-y divide-white/[0.06]">
              {snapshot.findings.slice(0, 3).map((finding, index) => (
                <div key={`${finding.id}-${index}`} className="flex gap-3 py-3.5 first:pt-0 last:pb-0">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-200/[0.08] text-sky-100">
                    <Globe2 className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[9px] font-semibold uppercase tracking-wider text-sky-200">{finding.topic}</span>
                      <span className="text-[9px] text-slate-600">·</span>
                      <span className="truncate text-[10px] text-slate-500">{finding.source_title}</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-300">{finding.finding}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-white/[0.04] px-2 py-1 text-[9px] capitalize text-slate-400">{finding.evidence_quality}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-5 rounded-2xl border border-dashed border-white/10 bg-black/10 p-5 text-center">
              <Globe2 className="mx-auto h-6 w-6 text-slate-500" />
              <p className="mt-2 text-sm font-medium text-slate-200">No evidence collected yet</p>
              <p className="mt-1 text-xs text-slate-500">Run the AI growth plan to research your market and save cited findings.</p>
              <button type="button" onClick={handleRunPlan} disabled={!businessId || runningPlan} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-white/[0.07] px-3 py-2 text-xs font-medium text-slate-100 disabled:opacity-50">
                <Sparkles className="h-3.5 w-3.5" /> Start research
              </button>
            </div>
          )}
        </article>

        <article className="glass-surface min-w-0 rounded-[24px] p-5 sm:p-6">
          <div className="flex items-center gap-2 text-violet-200">
            <BarChart3 className="h-4 w-4" />
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em]">Performance pulse</p>
          </div>
          <h2 className="mt-2 text-lg font-semibold text-white">Measured results</h2>
          {currencySummary ? (
            <>
              <p className="mt-1 text-xs text-slate-400">Synced campaign data · {currencySummary.currency}</p>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-white/[0.07] bg-black/15 p-4">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Revenue</p>
                  <p className="mt-1 text-xl font-semibold text-white">{currencySummary.currency} {currencySummary.revenue.toLocaleString(undefined, { maximumFractionDigits: 0 })}</p>
                </div>
                <div className="rounded-2xl border border-white/[0.07] bg-black/15 p-4">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Return on spend</p>
                  <p className="mt-1 text-xl font-semibold text-teal-100">{currencySummary.roas.toFixed(2)}x</p>
                </div>
              </div>
              <div className="mt-4 flex items-center gap-2 text-[11px] text-slate-400">
                <CheckCircle2 className="h-3.5 w-3.5 text-teal-200" />
                {currencySummary.row_count} measured campaign records
              </div>
            </>
          ) : (
            <div className="mt-5 rounded-2xl border border-dashed border-white/10 bg-black/10 p-5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-300/[0.08] text-violet-200">
                <Link2Icon />
              </div>
              <p className="mt-3 text-sm font-medium text-slate-200">Connect your ad platforms</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">Once linked, the agent syncs campaign metrics and adds evidence-backed recommendations here.</p>
              <Link href="/integrations" className="mt-4 inline-flex items-center gap-2 text-xs font-medium text-sky-200 hover:text-white">
                Manage connections <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
          {currencySummary && (
            <Link href="/analytics" className="mt-4 inline-flex items-center gap-2 text-xs font-medium text-sky-200 hover:text-white">
              Open analytics and charts <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </article>
      </section>

      <section className="glass-surface overflow-hidden rounded-[24px]">
        <details open={businesses.length === 0} className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 sm:px-6">
            <span className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-teal-100">
                <Plus className="h-4 w-4" />
              </span>
              <span>
                <span className="block text-sm font-semibold text-white">Add a business profile</span>
                <span className="mt-0.5 block text-[11px] text-slate-500">Set up another brand or workspace</span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 text-slate-500 transition group-open:rotate-90" />
          </summary>
          <form onSubmit={handleSubmit} className="space-y-4 border-t border-white/[0.07] px-5 py-5 sm:px-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Business name">
                <input required minLength={2} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Northstar Coffee" />
              </Field>
              <Field label="Industry">
                <input required minLength={2} value={industry} onChange={(event) => setIndustry(event.target.value)} placeholder="e.g. Food & beverage" />
              </Field>
            </div>
            <Field label="Business and product details">
              <textarea required minLength={10} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What do you sell, who is it for, and what makes it different?" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Location"><input required minLength={2} value={location} onChange={(event) => setLocation(event.target.value)} placeholder="City, country or remote" /></Field>
              <Field label="Target market"><input required minLength={2} value={targetMarket} onChange={(event) => setTargetMarket(event.target.value)} placeholder="Who do you serve?" /></Field>
              <Field label="Customer type">
                <select value={customerType} onChange={(event) => setCustomerType(event.target.value as "B2B" | "B2C" | "Both")}>
                  <option value="B2B">B2B</option><option value="B2C">B2C</option><option value="Both">Both</option>
                </select>
              </Field>
              <Field label="Monthly budget">
                <div className="flex gap-2">
                  <input required type="number" min={1} step="any" value={monthlyBudget} onChange={(event) => setMonthlyBudget(event.target.value)} />
                  <select value={currency} onChange={(event) => setCurrency(event.target.value)} className="max-w-24">
                    <option>USD</option><option>EUR</option><option>GBP</option>
                  </select>
                </div>
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Website (optional)"><input type="url" value={websiteUrl} onChange={(event) => setWebsiteUrl(event.target.value)} placeholder="https://example.com" /></Field>
              <Field label="Primary business objective"><input required minLength={5} value={businessObjective} onChange={(event) => setBusinessObjective(event.target.value)} placeholder="e.g. Grow qualified demos this quarter" /></Field>
            </div>
            {formError && <p role="alert" className="text-sm text-rose-300">{formError}</p>}
            {formSuccess && <p role="status" className="text-sm text-teal-200">{formSuccess}</p>}
            <button type="submit" disabled={submitting} className="inline-flex items-center gap-2 rounded-xl bg-teal-200 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-50">
              {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {submitting ? "Saving profile..." : "Save profile"}
            </button>
          </form>
        </details>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-2 px-1 text-[10px] text-slate-600">
        <span>Recommendations are evidence-led and require founder review before execution.</span>
        <span className="inline-flex items-center gap-1.5"><Cpu className="h-3 w-3" /> {health?.configured_main_model || "Local AI"} <Circle className="h-1.5 w-1.5 fill-current" /> <Database className="h-3 w-3" /> Private data</span>
      </footer>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-xs font-medium text-slate-300">
      {label}
      <div className="mt-1.5 [&_input]:w-full [&_input]:rounded-xl [&_input]:border [&_input]:border-white/10 [&_input]:bg-slate-950/50 [&_input]:px-3 [&_input]:py-2.5 [&_input]:text-sm [&_input]:text-white [&_input]:placeholder:text-slate-600 [&_select]:w-full [&_select]:rounded-xl [&_select]:border [&_select]:border-white/10 [&_select]:bg-slate-950/50 [&_select]:px-3 [&_select]:py-2.5 [&_select]:text-sm [&_select]:text-white [&_textarea]:w-full [&_textarea]:rounded-xl [&_textarea]:border [&_textarea]:border-white/10 [&_textarea]:bg-slate-950/50 [&_textarea]:px-3 [&_textarea]:py-2.5 [&_textarea]:text-sm [&_textarea]:text-white [&_textarea]:placeholder:text-slate-600">
        {children}
      </div>
    </label>
  );
}

function Link2Icon() {
  return <Target className="h-5 w-5" />;
}
