"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
  analyzePerformance,
  getPerformanceAnalysis,
  getPerformanceSummary,
  importPerformance,
  listBusinesses,
  refreshConnectedPerformance,
  type BusinessProfile,
  type PerformanceAnalysis,
  type PerformanceCampaignSummary,
  type PerformanceSummary,
} from "@/lib/api";

function formatCurrency(value: number, currency: string) {
  if (!/^[A-Z]{3}$/.test(currency)) return `${currency} ${value.toFixed(2)}`;
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(value);
}

function shortenCampaignName(name: string) {
  return name.length > 22 ? `${name.slice(0, 20)}…` : name;
}

export default function AnalyticsPage() {
  const [businesses, setBusinesses] = useState<BusinessProfile[]>([]);
  const [businessId, setBusinessId] = useState("");
  const [summary, setSummary] = useState<PerformanceSummary | null>(null);
  const [analysis, setAnalysis] = useState<PerformanceAnalysis | null>(null);
  const [currency, setCurrency] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const refreshInFlight = useRef(false);
  const activeBusinessId = useRef("");

  const runAutomaticReview = useCallback(async (id: string, forceSync = false) => {
    if (!id || refreshInFlight.current) return;
    refreshInFlight.current = true;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const syncResult = await refreshConnectedPerformance(id, forceSync);
      const currentSummary = await getPerformanceSummary(id);
      const currentAnalysis = currentSummary.row_count > 0
        ? await getPerformanceAnalysis(id) || await analyzePerformance(id)
        : null;

      if (activeBusinessId.current === id) {
        setSummary(currentSummary);
        setAnalysis(currentAnalysis);
        setLastUpdated(new Date());
        const syncCount = syncResult.synced.length;
        const syncMessage = syncCount
          ? `Auto-synced ${syncCount} connected ad ${syncCount === 1 ? "account" : "accounts"}.`
          : "";
        const syncErrors = syncResult.errors.length
          ? ` Some accounts could not sync: ${syncResult.errors.join("; ")}`
          : "";
        const analysisMessage = currentAnalysis
          ? " Performance analysis is up to date."
          : " Connect an account or import metrics to start analysis.";
        setNotice(`${syncMessage}${analysisMessage}${syncErrors}`.trim());
      }
    } catch (cause) {
      if (activeBusinessId.current === id) {
        setError(cause instanceof Error ? cause.message : "Automatic performance review failed");
      }
    } finally {
      refreshInFlight.current = false;
      if (activeBusinessId.current === id) setLoading(false);
    }
  }, []);

  useEffect(() => {
    listBusinesses()
      .then((rows) => {
        setBusinesses(rows);
        if (rows[0]) setBusinessId(rows[0].id);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load businesses"));
  }, []);

  useEffect(() => {
    activeBusinessId.current = businessId;
    if (!businessId) return;
    void runAutomaticReview(businessId);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void runAutomaticReview(businessId);
    }, 5 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [businessId, runAutomaticReview]);

  const selectedCurrency =
    summary?.currencies.find((item) => item.currency === currency)?.currency ||
    summary?.currencies[0]?.currency ||
    "";
  const campaignRows: PerformanceCampaignSummary[] = (summary?.campaigns || [])
    .filter((campaign) => campaign.currency === selectedCurrency)
    .sort((left, right) => right.spend - left.spend)
    .slice(0, 8);
  const chartData = campaignRows.map((campaign) => ({
    ...campaign,
    short_name: shortenCampaignName(campaign.campaign_name),
  }));
  const graphHeight = Math.max(260, chartData.length * 52);

  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !businessId || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await importPerformance(businessId, file);
      const currentSummary = await getPerformanceSummary(businessId);
      setSummary(currentSummary);
      const currentAnalysis = currentSummary.row_count > 0
        ? await getPerformanceAnalysis(businessId) || await analyzePerformance(businessId)
        : null;
      setAnalysis(currentAnalysis);
      setLastUpdated(new Date());
      setNotice(currentAnalysis ? "Metrics imported; the performance agent has completed its automatic review." : "Metrics imported.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Import failed");
    } finally {
      setBusy(false);
    }
  }

  async function refreshNow() {
    setBusy(true);
    await runAutomaticReview(businessId, true);
    setBusy(false);
  }

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Performance Analytics</h1>
        <p className="mt-1 text-sm text-slate-400">
          Connected accounts sync automatically. The local AI agent reviews new metrics; charts compare campaigns, not historical time periods.
        </p>
      </div>

      <div className="rounded-xl bg-navy-800 border border-slate-800 p-5 flex flex-wrap items-center gap-3">
        <select
          value={businessId}
          onChange={(event) => {
            setSummary(null);
            setAnalysis(null);
            setCurrency("");
            setBusinessId(event.target.value);
          }}
          disabled={!businesses.length || loading || busy}
          className="rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-white"
        >
          {businesses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <label className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 cursor-pointer">
          Import performance CSV
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={upload}
            disabled={!businessId || busy || loading}
            className="sr-only"
          />
        </label>
        <button
          onClick={refreshNow}
          disabled={!businessId || busy || loading}
          className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-navy-950 disabled:opacity-50"
        >
          {busy || loading ? "Updating..." : "Refresh now"}
        </button>
        {lastUpdated && <span className="text-xs text-slate-500">Updated {lastUpdated.toLocaleTimeString()}</span>}
      </div>

      {error && <p role="alert" className="text-rose-300">{error}</p>}
      {notice && <p role="status" className="text-sm text-slate-400">{notice}</p>}
      {loading && <p className="text-sm text-slate-400">Syncing connected ad accounts and checking the AI review...</p>}

      {summary && summary.row_count > 0 ? (
        <>
          {summary.currencies.map((metrics) => (
            <section key={metrics.currency} className="space-y-3">
              <p className="text-sm text-slate-400">
                {metrics.currency} · {metrics.row_count} measured records ·{" "}
                {metrics.impressions.toLocaleString()} impressions · {metrics.conversions.toLocaleString()} conversions
              </p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                {[
                  ["Spend", formatCurrency(metrics.spend, metrics.currency)],
                  ["Revenue", formatCurrency(metrics.revenue, metrics.currency)],
                  ["CTR", `${(metrics.ctr * 100).toFixed(2)}%`],
                  ["CPC", formatCurrency(metrics.cpc, metrics.currency)],
                  ["ROAS", `${metrics.roas.toFixed(2)}x`],
                ].map(([label, value]) => (
                  <div key={`${metrics.currency}-${label}`} className="rounded-xl bg-navy-800 border border-slate-800 p-5">
                    <p className="text-xs text-slate-400">{label}</p>
                    <p className="text-xl font-semibold text-white">{value}</p>
                  </div>
                ))}
              </div>
            </section>
          ))}

          {summary.currencies.length > 1 && (
            <label className="flex items-center gap-3 text-sm text-slate-300">
              Chart currency
              <select
                value={selectedCurrency}
                onChange={(event) => setCurrency(event.target.value)}
                className="rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-white"
              >
                {summary.currencies.map((item) => <option key={item.currency} value={item.currency}>{item.currency}</option>)}
              </select>
            </label>
          )}

          {chartData.length > 0 ? (
            <section className="grid gap-4 xl:grid-cols-2">
              <article className="rounded-xl border border-slate-800 bg-navy-800 p-5">
                <h2 className="font-semibold text-white">Spend vs. revenue by campaign</h2>
                <p className="mt-1 text-xs text-slate-400">Top campaigns by spend · {selectedCurrency}</p>
                <div className="mt-4" style={{ height: graphHeight }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} layout="vertical" margin={{ top: 8, right: 12, bottom: 8, left: 8 }}>
                      <CartesianGrid stroke="#334155" strokeDasharray="3 3" horizontal={false} />
                      <XAxis type="number" tick={{ fill: "#94a3b8", fontSize: 11 }} />
                      <YAxis dataKey="short_name" type="category" width={124} tick={{ fill: "#cbd5e1", fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8 }}
                        formatter={(value, name) => [formatCurrency(Number(value), selectedCurrency), name]}
                        labelFormatter={(_, payload) => payload?.[0]?.payload?.campaign_name || ""}
                      />
                      <Legend />
                      <Bar dataKey="spend" name="Spend" fill="#38bdf8" radius={[0, 4, 4, 0]} />
                      <Bar dataKey="revenue" name="Revenue" fill="#2dd4bf" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </article>
              <article className="rounded-xl border border-slate-800 bg-navy-800 p-5">
                <h2 className="font-semibold text-white">Return on ad spend</h2>
                <p className="mt-1 text-xs text-slate-400">Revenue divided by spend · higher is not necessarily more profitable</p>
                <div className="mt-4" style={{ height: graphHeight }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} layout="vertical" margin={{ top: 8, right: 12, bottom: 8, left: 8 }}>
                      <CartesianGrid stroke="#334155" strokeDasharray="3 3" horizontal={false} />
                      <XAxis type="number" tick={{ fill: "#94a3b8", fontSize: 11 }} tickFormatter={(value: number) => `${value}x`} />
                      <YAxis dataKey="short_name" type="category" width={124} tick={{ fill: "#cbd5e1", fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8 }}
                        formatter={(value) => [`${Number(value).toFixed(2)}x`, "ROAS"]}
                        labelFormatter={(_, payload) => payload?.[0]?.payload?.campaign_name || ""}
                      />
                      <Bar dataKey="roas" name="ROAS" fill="#a78bfa" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </article>
            </section>
          ) : (
            <p className="rounded-xl border border-slate-800 bg-navy-800 p-5 text-sm text-slate-400">
              Campaign totals are available, but campaign-level detail is not available to plot yet.
            </p>
          )}
        </>
      ) : !loading && businessId ? (
        <p className="rounded-xl border border-slate-800 bg-navy-800 p-5 text-sm text-slate-400">
          No campaign performance data yet. Newly connected ad accounts sync automatically; you can also import a CSV.
        </p>
      ) : null}

      {analysis && (
        <section className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-navy-800 p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="font-semibold text-white">Automated AI performance review</h2>
              <span className="text-xs text-slate-500">
                Data updated {new Date(analysis.data_updated_at).toLocaleString()}
              </span>
            </div>
            <p className="mt-2 text-sm text-slate-300">{analysis.summary}</p>
            <p className="mt-3 text-xs text-slate-500">
              Based on {analysis.record_count} records from {analysis.sources.join(", ")}. Recommendations are advisory.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {analysis.insights.map((insight, index) => (
              <article key={`${insight.signal}-${index}`} className="rounded-xl border border-slate-800 bg-navy-800 p-5 space-y-2">
                <p className={`text-xs uppercase tracking-wide ${insight.severity === "high" ? "text-rose-300" : insight.severity === "medium" ? "text-amber-300" : "text-sky-300"}`}>
                  {insight.severity} priority
                </p>
                <h3 className="font-semibold text-white">{insight.signal}</h3>
                <p className="text-sm text-slate-300">{insight.evidence}</p>
                <p className="text-sm text-teal-300">{insight.recommendation}</p>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
