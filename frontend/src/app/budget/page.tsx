"use client";

import { useEffect, useState } from "react";
import { listBusinesses, simulateBudget, type BudgetPlan, type BusinessProfile } from "@/lib/api";

export default function BudgetPage() {
  const [businesses, setBusinesses] = useState<BusinessProfile[]>([]);
  const [businessId, setBusinessId] = useState("");
  const [result, setResult] = useState<BudgetPlan | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listBusinesses()
      .then((rows) => {
        setBusinesses(rows);
        if (rows[0]) setBusinessId(rows[0].id);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load businesses"));
  }, []);

  const business = businesses.find((item) => item.id === businessId);
  const currency = business?.currency || "USD";
  const formatCurrency = (value: number) =>
    new Intl.NumberFormat(undefined, { style: "currency", currency }).format(value);

  async function run() {
    setBusy(true);
    setError("");
    try {
      setResult(await simulateBudget(businessId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Budget planning failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Budget Planner</h1>
        <p className="mt-1 text-sm text-slate-400">
          Creates a profile-driven allocation. Performance estimates appear only when measured history exists.
        </p>
      </div>
      <div className="rounded-xl bg-navy-800 border border-slate-800 p-5 flex flex-wrap gap-3">
        <select
          value={businessId}
          onChange={(event) => setBusinessId(event.target.value)}
          disabled={!businesses.length || busy}
          className="rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-white"
        >
          {businesses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <button
          onClick={run}
          disabled={!businessId || busy}
          className="px-4 py-2 rounded-lg bg-sky-500 text-navy-950 font-semibold disabled:opacity-50"
        >
          {busy ? "Planning..." : "Plan from saved profile"}
        </button>
      </div>
      {error && <p role="alert" className="text-rose-300">{error}</p>}
      {result && (
        <div className="space-y-4">
          <div className="rounded-xl bg-navy-800 border border-slate-800 p-5">
            <p className="text-xs text-slate-400">Monthly budget</p>
            <p className="mt-1 text-2xl font-semibold text-white">{formatCurrency(result.total_budget)}</p>
            <p className="mt-3 text-sm text-slate-300">{result.assumptions.recommendation}</p>
          </div>
          <section className="rounded-xl bg-navy-800 border border-slate-800 p-5">
            <h2 className="font-semibold text-white">Recommended allocation</h2>
            <div className="mt-4 space-y-3">
              {Object.entries(result.channel_allocations).map(([channel, amount]) => (
                <div key={channel}>
                  <div className="mb-1 flex justify-between text-sm text-slate-300">
                    <span>{channel}</span><span>{formatCurrency(amount)}</span>
                  </div>
                  <div className="h-2 rounded-full bg-navy-900">
                    <div
                      className="h-2 rounded-full bg-sky-400"
                      style={{ width: `${result.total_budget ? (amount / result.total_budget) * 100 : 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
          {result.estimated_clicks !== null ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Estimated clicks", result.estimated_clicks.toLocaleString()],
                ["Estimated conversions", result.estimated_conversions?.toLocaleString() ?? "Not available"],
                ["Observed CAC", result.estimated_cac === null ? "Not available" : formatCurrency(result.estimated_cac)],
                ["Observed ROAS", result.estimated_roas === null ? "Not available" : `${result.estimated_roas.toFixed(2)}x`],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-navy-800 border border-slate-800 p-5">
                  <p className="text-xs text-slate-400">{label}</p>
                  <p className="mt-1 text-lg font-semibold text-white">{value}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-slate-800 bg-navy-800 p-4 text-sm text-amber-300">
              No verified campaign history is available, so performance projections are intentionally omitted.
            </p>
          )}
          {result.assumptions.assumptions.length > 0 && (
            <p className="text-sm text-slate-400">Assumptions: {result.assumptions.assumptions.join("; ")}</p>
          )}
          {result.assumptions.risks.length > 0 && (
            <p className="text-sm text-rose-300">Risks: {result.assumptions.risks.join("; ")}</p>
          )}
          <p className="text-xs text-slate-500">Saved to Approval Center. Review before committing spend.</p>
        </div>
      )}
      {!result && !busy && businessId && !error && (
        <p className="text-sm text-slate-400">Plan budget allocations using this business&apos;s saved profile and research.</p>
      )}
    </div>
  );
}
