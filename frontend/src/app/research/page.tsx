"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ExternalLink,
  FileSearch,
  Globe2,
  Loader2,
  Play,
  ShieldAlert,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  getAutomationReadiness,
  getLatestFullMarketPlan,
  getResearch,
  listBusinesses,
  runFullMarketPlan,
  saveLangSearchCredential,
  type AgentRunSummary,
  type BusinessProfile,
  type FullMarketPlanResponse,
  type MarketPlanEvidence,
  type ResearchFinding,
} from "@/lib/api";

function badgeClass(kind: string): string {
  switch (kind) {
    case "high":
    case "observed":
      return "bg-teal-500/15 text-teal-300 border-teal-500/30";
    case "medium":
    case "inferred":
      return "bg-sky-500/15 text-sky-300 border-sky-500/30";
    case "low":
    case "estimated":
      return "bg-amber-500/15 text-amber-300 border-amber-500/30";
    default:
      return "bg-slate-700/60 text-slate-300 border-slate-600";
  }
}

function EvidenceReferences({
  indexes,
  evidence,
}: {
  indexes: number[];
  evidence: MarketPlanEvidence[];
}) {
  const sources = indexes
    .map((index) => evidence[index])
    .filter((source): source is MarketPlanEvidence => source !== undefined);
  if (sources.length === 0) return null;

  return (
    <details className="group text-xs">
      <summary className="inline-flex cursor-pointer select-none items-center rounded-lg border border-white/[0.08] bg-white/[0.025] px-2.5 py-1.5 text-sky-200 transition hover:border-sky-200/25 hover:bg-white/[0.05] focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-300 focus-visible:outline-offset-2">
        View {sources.length} {sources.length === 1 ? "source" : "sources"}
      </summary>
      <div className="mt-2 flex flex-wrap gap-2">
      {sources.map((source, index) => {
        const isHttp = source.source_url.startsWith("http://") || source.source_url.startsWith("https://");
        return isHttp ? (
          <a
            key={`${source.source_url}-${index}`}
            href={source.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="max-w-full break-words text-sky-200 underline underline-offset-2"
          >
            {source.source_title}
          </a>
        ) : (
          <span key={`${source.source_title}-${index}`} className="text-slate-400">
            {source.source_title}
          </span>
        );
      })}
      </div>
    </details>
  );
}

function FullMarketPlanPanel({ result }: { result: FullMarketPlanResponse }) {
  const { plan, evidence, generated } = result;
  return (
    <section className="glass-surface space-y-6 rounded-2xl p-5 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Your market plan</h2>
          <p className="mt-1 text-xs text-slate-400">
            Based on {result.source_count} source URLs considered and {result.finding_count} cited findings.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs text-slate-300">
          {[
            `${generated.audience_segments} ${generated.audience_segments === 1 ? "audience" : "audiences"}`,
            `${generated.strategies} ${generated.strategies === 1 ? "strategy" : "strategies"}`,
            `${generated.budgets} ${generated.budgets === 1 ? "budget" : "budgets"}`,
            `${generated.campaign_drafts} ${generated.campaign_drafts === 1 ? "campaign draft" : "campaign drafts"}`,
          ].map((item) => (
            <span key={item} className="rounded-full border border-white/[0.08] bg-white/[0.035] px-3 py-1.5">
              {item}
            </span>
          ))}
        </div>
      </header>

      <div className="grid gap-4 xl:grid-cols-2">
        <article className="space-y-4 rounded-xl border border-white/[0.08] bg-white/[0.025] p-5">
          <h3 className="font-semibold text-teal-300">Solution ideas</h3>
          {plan.solution_ideas.map((item, index) => (
            <div key={`${item.title}-${index}`} className="space-y-2 border-t border-white/[0.06] pt-4 first:border-0 first:pt-0">
              <p className="text-sm font-medium text-white">{item.title}</p>
              <p className="text-sm leading-6 text-slate-300">{item.detail}</p>
              <EvidenceReferences indexes={item.source_indexes} evidence={evidence} />
            </div>
          ))}
        </article>
        <article className="space-y-4 rounded-xl border border-white/[0.08] bg-white/[0.025] p-5">
          <h3 className="font-semibold text-amber-300">What to improve</h3>
          {plan.improvements.map((item, index) => (
            <div key={`${item.title}-${index}`} className="space-y-2 border-t border-white/[0.06] pt-4 first:border-0 first:pt-0">
              <p className="text-sm font-medium text-white">
                {item.title} <span className="text-xs text-amber-200">· {item.priority} priority</span>
              </p>
              <p className="text-sm leading-6 text-slate-300">{item.detail}</p>
              <EvidenceReferences indexes={item.source_indexes} evidence={evidence} />
            </div>
          ))}
        </article>
        <article className="space-y-4 rounded-xl border border-white/[0.08] bg-white/[0.025] p-5">
          <h3 className="font-semibold text-sky-300">Audience and strategy</h3>
          {plan.audience_segments.map((audience, index) => (
            <div key={`${audience.segment_name}-${index}`} className="border-t border-white/[0.06] pt-3 first:border-0 first:pt-0">
              <p className="text-sm font-medium text-white">{audience.segment_name} · {audience.persona_name}</p>
              <p className="mt-1 text-sm leading-6 text-slate-300">{audience.summary}</p>
            </div>
          ))}
          <p className="border-t border-white/[0.06] pt-3 text-sm leading-6 text-slate-300">{plan.strategy.positioning}</p>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-6 text-slate-300">
            {plan.strategy.recommended_channels.map((channel, index) => (
              <li key={`${channel.channel}-${index}`}>{channel.channel} · {channel.share}% — {channel.purpose}</li>
            ))}
          </ul>
        </article>
        <article className="space-y-4 rounded-xl border border-white/[0.08] bg-white/[0.025] p-5">
          <h3 className="font-semibold text-violet-300">Budget and campaign drafts</h3>
          <p className="text-sm leading-6 text-slate-300">{plan.budget_recommendation}</p>
          {plan.campaign_drafts.map((campaign, index) => (
            <div key={`${campaign.name}-${index}`} className="space-y-1.5 border-t border-white/[0.06] pt-4">
              <p className="text-sm font-medium text-white">{campaign.name} · {campaign.channel}</p>
              <p className="text-sm leading-6 text-slate-300">{campaign.headline} — {campaign.body_copy}</p>
            </div>
          ))}
        </article>
      </div>

      <nav className="flex flex-wrap gap-2 border-t border-white/[0.07] pt-5 text-xs">
        <Link href="/audience" className="rounded-lg border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-sky-200 transition hover:bg-white/[0.06]">Audience</Link>
        <Link href="/strategy" className="rounded-lg border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-sky-200 transition hover:bg-white/[0.06]">Strategy</Link>
        <Link href="/budget" className="rounded-lg border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-sky-200 transition hover:bg-white/[0.06]">Budget</Link>
        <Link href="/campaigns" className="rounded-lg border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-sky-200 transition hover:bg-white/[0.06]">Campaign Studio</Link>
        <Link href="/approvals" className="rounded-lg border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-sky-200 transition hover:bg-white/[0.06]">Review approvals</Link>
      </nav>
      <p className="text-[11px] text-slate-500">
        Review all AI-generated recommendations and drafts before acting. Search results are a limited public-web sample, not the entire internet.
      </p>
    </section>
  );
}

export default function ResearchPage() {
  const [businesses, setBusinesses] = useState<BusinessProfile[]>([]);
  const [selectedBizId, setSelectedBizId] = useState<string>("");
  const [findings, setFindings] = useState<ResearchFinding[]>([]);
  const [latestRun, setLatestRun] = useState<AgentRunSummary | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [automationReady, setAutomationReady] = useState(false);
  const [credentialSource, setCredentialSource] = useState<"local" | "environment" | null>(null);
  const [configurationError, setConfigurationError] = useState<string | null>(null);
  const [langsearchKey, setLangsearchKey] = useState("");
  const [savingCredential, setSavingCredential] = useState(false);
  const [credentialNotice, setCredentialNotice] = useState("");
  const [fullPlan, setFullPlan] = useState<FullMarketPlanResponse | null>(null);

  const [topicFilter, setTopicFilter] = useState<string>("all");

  const [loading, setLoading] = useState(true);
  const [runningPlan, setRunningPlan] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    async function init() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [list, readiness] = await Promise.all([
          listBusinesses(),
          getAutomationReadiness(),
        ]);
        setBusinesses(list);
        setAutomationReady(readiness.langsearch_configured);
        setCredentialSource(readiness.credential_source);
        setConfigurationError(readiness.configuration_error);
        if (list.length > 0) {
          setSelectedBizId(list[0].id);
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Could not load businesses."
        );
      } finally {
        setLoading(false);
      }
    }
    init();
  }, []);

  useEffect(() => {
    if (!selectedBizId) return;
    let cancelled = false;
    async function loadFindings() {
      try {
        const [data, latestPlan] = await Promise.all([
          getResearch(selectedBizId),
          getLatestFullMarketPlan(selectedBizId),
        ]);
        if (!cancelled) {
          setFindings(data.findings);
          setLatestRun(data.latest_run);
          setFullPlan(latestPlan.plan);
          setWarnings(latestPlan.plan?.warnings || []);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error ? err.message : "Could not load research findings."
          );
        }
      }
    }
    loadFindings();
    return () => {
      cancelled = true;
    };
  }, [selectedBizId]);

  async function handleSaveLangSearchCredential(e: React.FormEvent) {
    e.preventDefault();
    const apiKey = langsearchKey.trim();
    if (!apiKey) return;
    setSavingCredential(true);
    setErrorMsg(null);
    setCredentialNotice("");
    try {
      const result = await saveLangSearchCredential(apiKey);
      setAutomationReady(result.langsearch_configured);
      setCredentialSource(result.credential_source);
      setConfigurationError(null);
      setLangsearchKey("");
      setCredentialNotice("LangSearch key saved encrypted on this computer.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save LangSearch credentials.");
    } finally {
      setSavingCredential(false);
    }
  }

  async function handleRunFullPlan() {
    if (!selectedBizId) return;
    setRunningPlan(true);
    setErrorMsg(null);
    setWarnings([]);
    try {
      const result = await runFullMarketPlan({
        business_id: selectedBizId,
      });
      setFullPlan(result);
      setWarnings(result.warnings);
      const refreshed = await getResearch(selectedBizId);
      setFindings(refreshed.findings);
      setLatestRun(refreshed.latest_run);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Full market plan failed.");
    } finally {
      setRunningPlan(false);
    }
  }

  const visibleFindings =
    topicFilter === "all"
      ? findings
      : findings.filter((item) => item.topic === topicFilter);

  const researchCharts = useMemo(() => {
    const topicLabels = {
      market: "Market",
      competitor: "Competitor",
      trend: "Trend",
    } as const;
    const timeline = new Map<string, {
      week: string;
      market: number;
      competitor: number;
      trend: number;
    }>();
    const quality = {
      market: { high: 0, medium: 0, low: 0 },
      competitor: { high: 0, medium: 0, low: 0 },
      trend: { high: 0, medium: 0, low: 0 },
    };

    findings.forEach((finding) => {
      const topic = finding.topic;
      if (topic !== "market" && topic !== "competitor" && topic !== "trend") return;

      const sourceDate = new Date(finding.published_at || finding.retrieved_at);
      if (!Number.isFinite(sourceDate.getTime())) return;
      const weekStart = new Date(sourceDate);
      weekStart.setUTCHours(0, 0, 0, 0);
      weekStart.setUTCDate(weekStart.getUTCDate() - ((weekStart.getUTCDay() + 6) % 7));
      const weekKey = weekStart.toISOString().slice(0, 10);
      const point = timeline.get(weekKey) || {
        week: weekStart.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "2-digit",
          timeZone: "UTC",
        }),
        market: 0,
        competitor: 0,
        trend: 0,
      };
      point[topic] += 1;
      timeline.set(weekKey, point);

      if (
        finding.evidence_quality === "high"
        || finding.evidence_quality === "medium"
        || finding.evidence_quality === "low"
      ) {
        quality[topic][finding.evidence_quality] += 1;
      }
    });

    return {
      timeline: [...timeline.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([, point]) => point),
      quality: (["market", "competitor", "trend"] as const).map((topic) => ({
        topic: topicLabels[topic],
        ...quality[topic],
      })),
    };
  }, [findings]);

  return (
    <div className="max-w-6xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl font-semibold text-white">
            Market Research &amp; Evidence
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Find market signals, review cited evidence, and turn it into practical growth recommendations.
          </p>
        </div>

        {latestRun && (
          <div className="rounded-lg bg-navy-800 border border-slate-800 px-3.5 py-2 text-xs text-slate-300">
            Last Run:{" "}
            <span className="font-semibold text-teal-300">{latestRun.status}</span>{" "}
            &middot; Model:{" "}
            <span className="text-sky-300">{latestRun.model_name || "local"}</span>
            {latestRun.status === "failed" && latestRun.error_message && (
              <p className="mt-1 max-w-md text-amber-200">{latestRun.error_message}</p>
            )}
          </div>
        )}
      </header>

      {!loading && businesses.length === 0 && (
        <div className="rounded-xl bg-navy-800 border border-slate-800 p-6 text-sm text-slate-300 flex flex-wrap items-center justify-between gap-4">
          <span>
            No business profile found yet. Create a business profile on the
            Dashboard before running market research.
          </span>
          <Link
            href="/"
            className="px-4 py-2 rounded-lg bg-sky-500 text-navy-950 font-semibold text-sm"
          >
            Go to Onboarding
          </Link>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/15 bg-amber-300/[0.045] px-4 py-3 text-xs leading-5 text-amber-100/90">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-200/80" />
          <div className="space-y-1">
            <p className="font-medium">Plan notes</p>
            {warnings.map((w) => (
              <p key={w} className="text-amber-100/75">{w}</p>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-6">
        <section className="glass-surface space-y-5 rounded-2xl p-5 sm:p-6">
          <div className="flex flex-col gap-5 2xl:flex-row 2xl:items-end 2xl:justify-between">
            <div className="max-w-2xl">
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-teal-200/15 bg-teal-200/[0.06] px-3 py-1.5 text-[11px] font-medium text-teal-100">
                <Globe2 className="h-3.5 w-3.5" />
                Evidence-led market research
              </div>
              <h2 className="text-lg font-semibold text-white">Build a market growth plan</h2>
              <p className="mt-2 text-sm leading-6 text-slate-300">
                Research competitors and customer trends, then get cited opportunities, improvements, and campaign drafts for your business.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_15rem] 2xl:w-[34rem]">
              <div>
                <label htmlFor="research-business" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Business profile
                </label>
                <select
                  id="research-business"
                  value={selectedBizId}
                  onChange={(e) => setSelectedBizId(e.target.value)}
                  disabled={businesses.length === 0 || runningPlan}
                  className="w-full rounded-xl border border-white/[0.1] bg-slate-950/60 px-3 py-2.5 text-sm text-white focus:border-teal-200/50 focus:outline-none"
                >
                  {businesses.map((biz) => (
                    <option key={biz.id} value={biz.id}>
                      {biz.name} ({biz.industry})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleRunFullPlan}
                disabled={!automationReady || runningPlan || !selectedBizId || loading}
                className="inline-flex h-[42px] items-center justify-center gap-2 self-end rounded-xl bg-gradient-to-r from-teal-300 to-cyan-300 px-4 text-sm font-semibold text-slate-950 shadow-[0_8px_24px_rgba(45,212,191,0.16)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {runningPlan ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Building plan...
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    Generate plan
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="grid gap-3 border-t border-white/[0.07] pt-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)]">
            <div className="flex items-start gap-2.5 rounded-xl border border-teal-200/10 bg-teal-200/[0.04] p-3.5 text-xs leading-5 text-slate-300">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-teal-200" />
              <span>
                Recommendations and campaign drafts are prepared for your review. External actions still require your approval.
              </span>
            </div>

            <details className="group rounded-xl border border-white/[0.08] bg-white/[0.025] p-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-300 focus-visible:outline-offset-2">
                <span className="text-sm font-medium text-white">Search connection</span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className={`rounded-full px-2.5 py-1 text-[11px] ${automationReady ? "bg-teal-500/15 text-teal-200" : "bg-amber-500/15 text-amber-200"}`}>
                    {automationReady
                      ? `Ready${credentialSource === "local" ? " · saved locally" : " · environment"}`
                      : "Setup required"}
                  </span>
                  <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" />
                </span>
              </summary>
              <div className="mt-4 space-y-3 border-t border-white/[0.07] pt-4">
                {configurationError && (
                  <p className="text-xs text-amber-200">{configurationError}</p>
                )}
                <form onSubmit={handleSaveLangSearchCredential} className="space-y-2">
                  <label htmlFor="langsearch-api-key" className="block text-xs text-slate-300">
                    Save or replace your LangSearch API key on this computer
                  </label>
                  <input
                    id="langsearch-api-key"
                    type="password"
                    autoComplete="new-password"
                    value={langsearchKey}
                    onChange={(e) => setLangsearchKey(e.target.value)}
                    placeholder={automationReady ? "Enter to replace the saved key" : "LangSearch API key"}
                    className="w-full rounded-lg border border-white/[0.1] bg-slate-950/60 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-teal-200/50 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!langsearchKey.trim() || savingCredential}
                    className="w-full rounded-lg bg-sky-400 px-3 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {savingCredential ? "Saving securely..." : "Save LangSearch key"}
                  </button>
                </form>
                {credentialNotice && (
                  <p role="status" className="text-xs text-teal-200">{credentialNotice}</p>
                )}
                <p className="text-[11px] leading-5 text-slate-400">
                  Your key is encrypted by the local backend and only sent to LangSearch when a search runs.{" "}
                  <a
                    href="https://langsearch.com/dashboard"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sky-200 underline underline-offset-2"
                  >
                    Manage key
                  </a>
                  .
                </p>
              </div>
            </details>
          </div>
        </section>

        <section className="space-y-6">
          {fullPlan && <FullMarketPlanPanel result={fullPlan} />}

          <div className="grid gap-4 xl:grid-cols-2">
            <article className="rounded-xl bg-navy-800 border border-slate-800 p-4">
              <h2 className="text-sm font-semibold text-white">Research coverage over time</h2>
              <p className="mt-1 text-xs text-slate-400">
                Cited findings per week, grouped by source publication date when available.
              </p>
              {researchCharts.timeline.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-500">Run research to populate this chart.</p>
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={researchCharts.timeline} margin={{ top: 12, right: 4, left: -20, bottom: 4 }}>
                    <CartesianGrid stroke="#263449" strokeDasharray="3 3" />
                    <XAxis dataKey="week" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fill: "#94a3b8", fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", color: "#e2e8f0" }}
                    />
                    <Legend wrapperStyle={{ color: "#cbd5e1", fontSize: 11 }} />
                    <Bar dataKey="market" name="Market" stackId="topics" fill="#2dd4bf" />
                    <Bar dataKey="competitor" name="Competitor" stackId="topics" fill="#38bdf8" />
                    <Bar dataKey="trend" name="Trend" stackId="topics" fill="#fbbf24" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </article>

            <article className="rounded-xl bg-navy-800 border border-slate-800 p-4">
              <h2 className="text-sm font-semibold text-white">Evidence quality by topic</h2>
              <p className="mt-1 text-xs text-slate-400">
                Counts of high-, medium-, and low-quality cited findings.
              </p>
              {findings.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-500">Run research to populate this chart.</p>
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={researchCharts.quality} margin={{ top: 12, right: 4, left: -20, bottom: 4 }}>
                    <CartesianGrid stroke="#263449" strokeDasharray="3 3" />
                    <XAxis dataKey="topic" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fill: "#94a3b8", fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", color: "#e2e8f0" }}
                    />
                    <Legend wrapperStyle={{ color: "#cbd5e1", fontSize: 11 }} />
                    <Bar dataKey="high" name="High" stackId="quality" fill="#2dd4bf" />
                    <Bar dataKey="medium" name="Medium" stackId="quality" fill="#38bdf8" />
                    <Bar dataKey="low" name="Low" stackId="quality" fill="#fbbf24" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </article>
          </div>
          <p className="text-[11px] text-slate-500">
            These charts summarize collected evidence volume and quality; they do not represent market size or performance metrics.
          </p>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <FileSearch className="h-5 w-5 text-teal-400" />
              <h2 className="text-base font-semibold text-white">
                Cited Evidence Ledger ({visibleFindings.length})
              </h2>
            </div>

            <div className="flex gap-1.5">
              {["all", "market", "competitor", "trend"].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setTopicFilter(tab)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium border ${
                    topicFilter === tab
                      ? "bg-navy-700 text-white border-sky-400/40"
                      : "bg-navy-800 text-slate-400 border-slate-800"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {visibleFindings.length === 0 ? (
            <div className="rounded-xl bg-navy-800 border border-dashed border-slate-700 p-8 text-center text-sm text-slate-400">
              No research findings yet. Configure LangSearch, then run the fully automated plan to search sources and populate this ledger.
            </div>
          ) : (
            <div className="space-y-3">
              {visibleFindings.map((item) => {
                const isHttp =
                  item.source_url.startsWith("http://") ||
                  item.source_url.startsWith("https://");
                return (
                  <article
                    key={item.id}
                    className="rounded-xl bg-navy-800 border border-slate-800 p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-navy-700 text-slate-200 border border-slate-700">
                          {item.topic}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-medium border ${badgeClass(
                            item.claim_type
                          )}`}
                        >
                          {item.claim_type}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-medium border ${badgeClass(
                            item.evidence_quality
                          )}`}
                        >
                          quality: {item.evidence_quality}
                        </span>
                      </div>

                      <span className="text-[11px] text-slate-400">
                        Retrieved{" "}
                        {new Date(item.retrieved_at).toLocaleString()}
                      </span>
                    </div>

                    <p className="text-sm font-medium text-white leading-relaxed">
                      {item.finding}
                    </p>

                    <blockquote className="rounded-lg bg-navy-900 border-l-2 border-teal-400 px-3.5 py-2.5 text-xs text-slate-300 leading-relaxed">
                      &ldquo;{item.supporting_excerpt}&rdquo;
                    </blockquote>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-1">
                      {isHttp ? (
                        <a
                          href={item.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-sky-300 hover:text-sky-200 underline underline-offset-2 truncate max-w-md"
                        >
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{item.source_title}</span>
                        </a>
                      ) : (
                        <span className="text-slate-300">{item.source_title}</span>
                      )}

                      {item.published_at && (
                        <span>
                          Published:{" "}
                          {new Date(item.published_at).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
