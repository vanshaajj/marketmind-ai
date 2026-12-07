"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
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
  return (
    <div className="flex flex-wrap gap-2">
      {indexes.map((index) => {
        const source = evidence[index];
        if (!source) return null;
        const isHttp = source.source_url.startsWith("http://") || source.source_url.startsWith("https://");
        return isHttp ? (
          <a
            key={index}
            href={source.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-sky-300 underline underline-offset-2"
          >
            Evidence: {source.source_title}
          </a>
        ) : (
          <span key={index} className="text-xs text-slate-400">
            Evidence: {source.source_title}
          </span>
        );
      })}
    </div>
  );
}

function FullMarketPlanPanel({ result }: { result: FullMarketPlanResponse }) {
  const { plan, evidence, generated } = result;
  return (
    <section className="rounded-xl border border-sky-500/30 bg-navy-800 p-5 space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">AI Full-Market Plan</h2>
          <p className="mt-1 text-xs text-slate-400">
            Based on {result.source_count} source URLs considered and {result.finding_count} cited findings.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs text-slate-300">
          <span>{generated.audience_segments} audiences</span>
          <span>·</span>
          <span>{generated.strategies} strategy</span>
          <span>·</span>
          <span>{generated.budgets} budget</span>
          <span>·</span>
          <span>{generated.campaign_drafts} campaign drafts</span>
        </div>
      </header>

      <div className="grid gap-4 xl:grid-cols-2">
        <article className="rounded-lg border border-slate-700 bg-navy-900 p-4 space-y-3">
          <h3 className="font-semibold text-teal-300">Solution ideas</h3>
          {plan.solution_ideas.map((item, index) => (
            <div key={`${item.title}-${index}`} className="space-y-1">
              <p className="text-sm font-medium text-white">{item.title}</p>
              <p className="text-sm text-slate-300">{item.detail}</p>
              <EvidenceReferences indexes={item.source_indexes} evidence={evidence} />
            </div>
          ))}
        </article>
        <article className="rounded-lg border border-slate-700 bg-navy-900 p-4 space-y-3">
          <h3 className="font-semibold text-amber-300">What to improve</h3>
          {plan.improvements.map((item, index) => (
            <div key={`${item.title}-${index}`} className="space-y-1">
              <p className="text-sm font-medium text-white">
                {item.title} <span className="text-xs text-amber-200">· {item.priority} priority</span>
              </p>
              <p className="text-sm text-slate-300">{item.detail}</p>
              <EvidenceReferences indexes={item.source_indexes} evidence={evidence} />
            </div>
          ))}
        </article>
        <article className="rounded-lg border border-slate-700 bg-navy-900 p-4 space-y-3">
          <h3 className="font-semibold text-sky-300">Audience and strategy</h3>
          {plan.audience_segments.map((audience) => (
            <div key={audience.segment_name}>
              <p className="text-sm font-medium text-white">{audience.segment_name} · {audience.persona_name}</p>
              <p className="text-xs text-slate-300">{audience.summary}</p>
            </div>
          ))}
          <p className="text-sm text-slate-300">{plan.strategy.positioning}</p>
          <ul className="list-disc space-y-1 pl-5 text-xs text-slate-300">
            {plan.strategy.recommended_channels.map((channel) => (
              <li key={channel.channel}>{channel.channel} · {channel.share}% — {channel.purpose}</li>
            ))}
          </ul>
        </article>
        <article className="rounded-lg border border-slate-700 bg-navy-900 p-4 space-y-3">
          <h3 className="font-semibold text-violet-300">Budget and campaign drafts</h3>
          <p className="text-sm text-slate-300">{plan.budget_recommendation}</p>
          {plan.campaign_drafts.map((campaign) => (
            <div key={campaign.name} className="border-t border-slate-700 pt-2">
              <p className="text-sm font-medium text-white">{campaign.name} · {campaign.channel}</p>
              <p className="text-xs text-slate-300">{campaign.headline} — {campaign.body_copy}</p>
            </div>
          ))}
        </article>
      </div>

      <nav className="flex flex-wrap gap-3 text-xs">
        <Link href="/audience" className="text-sky-300 underline underline-offset-2">Audience</Link>
        <Link href="/strategy" className="text-sky-300 underline underline-offset-2">Strategy</Link>
        <Link href="/budget" className="text-sky-300 underline underline-offset-2">Budget</Link>
        <Link href="/campaigns" className="text-sky-300 underline underline-offset-2">Campaign Studio</Link>
        <Link href="/approvals" className="text-sky-300 underline underline-offset-2">Review approvals</Link>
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
            LangGraph Research Agent + SSRF-safe retrieval + local RAG + Ollama
            synthesis.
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
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200 space-y-1">
          <p className="font-semibold">Plan notices:</p>
          {warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <section className="lg:col-span-2 rounded-xl bg-navy-800 border border-slate-800 p-6 space-y-4 h-fit">
          <div className="flex items-center gap-2">
            <Globe2 className="h-5 w-5 text-sky-400" />
            <h2 className="text-base font-semibold text-white">
              Automated Market Plan
            </h2>
          </div>
          <p className="text-sm text-slate-300">
            One click researches market, competitors, and customer trends using your saved business profile, then creates audience insights, strategy, budget allocation, and campaign drafts.
          </p>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Business profile
            </label>
            <select
              value={selectedBizId}
              onChange={(e) => setSelectedBizId(e.target.value)}
              disabled={businesses.length === 0 || runningPlan}
              className="w-full rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-sky-400"
            >
              {businesses.map((biz) => (
                <option key={biz.id} value={biz.id}>
                  {biz.name} ({biz.industry})
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-lg bg-navy-900 border border-slate-800 p-3 text-xs text-slate-300 flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 text-teal-400 shrink-0 mt-0.5" />
            <span>
              No URLs or research notes needed. Campaigns, budgets, and any external ad actions remain subject to your approval.
            </span>
          </div>

          <button
            type="button"
            onClick={handleRunFullPlan}
            disabled={!automationReady || runningPlan || !selectedBizId || loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-teal-400 px-4 py-2.5 text-sm font-semibold text-navy-950 transition-colors hover:bg-teal-300 disabled:opacity-50"
          >
            {runningPlan ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Researching and building your plan...
              </>
            ) : (
              <>
                <Play className="h-4 w-4" />
                Run Fully Automated Plan
              </>
            )}
          </button>

          <div className="rounded-lg border border-slate-700 bg-navy-900 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">LangSearch setup</h3>
              <span className={`rounded-full px-2.5 py-1 text-[11px] ${automationReady ? "bg-teal-500/15 text-teal-300" : "bg-amber-500/15 text-amber-200"}`}>
                {automationReady
                  ? `Ready${credentialSource === "local" ? " · saved locally" : " · backend environment"}`
                  : "Setup required"}
              </span>
            </div>
            {configurationError && (
              <p className="text-xs text-amber-200">{configurationError}</p>
            )}
            <form onSubmit={handleSaveLangSearchCredential} className="space-y-2">
              <label htmlFor="langsearch-api-key" className="block text-xs text-slate-300">
                Paste a new or rotated API key to save it on this computer
              </label>
              <input
                id="langsearch-api-key"
                type="password"
                autoComplete="new-password"
                value={langsearchKey}
                onChange={(e) => setLangsearchKey(e.target.value)}
                placeholder={automationReady ? "Enter to replace the saved key" : "LangSearch API key"}
                className="w-full rounded-lg bg-navy-800 border border-slate-700 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
              />
              <button
                type="submit"
                disabled={!langsearchKey.trim() || savingCredential}
                className="w-full rounded-lg bg-sky-500 px-3 py-2 text-sm font-semibold text-navy-950 hover:bg-sky-400 disabled:opacity-50"
              >
                {savingCredential ? "Saving securely..." : "Save LangSearch key"}
              </button>
            </form>
            {credentialNotice && (
              <p role="status" className="text-xs text-teal-300">{credentialNotice}</p>
            )}
            <p className="text-[11px] text-slate-400">
              The key is encrypted by the local backend and never returned to the browser. The backend sends it to LangSearch only when a search runs.{" "}
              <a
                href="https://langsearch.com/dashboard"
                target="_blank"
                rel="noopener noreferrer"
                className="text-sky-300 underline underline-offset-2"
              >
                Get or rotate a key
              </a>
              .
            </p>
          </div>
        </section>

        <section className="lg:col-span-3 space-y-4">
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
