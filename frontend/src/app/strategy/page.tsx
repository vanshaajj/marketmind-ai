"use client";

import { useEffect, useState } from "react";
import { generateStrategy, listBusinesses, type BusinessProfile, type MarketingStrategy } from "@/lib/api";

export default function StrategyPage() {
  const [businesses, setBusinesses] = useState<BusinessProfile[]>([]);
  const [businessId, setBusinessId] = useState("");
  const [strategy, setStrategy] = useState<MarketingStrategy | null>(null);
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

  async function generate() {
    setBusy(true);
    setError("");
    try {
      setStrategy((await generateStrategy(businessId)).strategy);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Strategy generation failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Strategy Workspace</h1>
        <p className="mt-1 text-sm text-slate-400">Recommendations use saved research and require approval before action.</p>
      </div>
      <div className="rounded-xl bg-navy-800 border border-slate-800 p-5 flex flex-wrap gap-3">
        <select
          value={businessId}
          onChange={(event) => setBusinessId(event.target.value)}
          disabled={!businesses.length || busy}
          className="rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-white"
        >
          {businesses.map((business) => <option key={business.id} value={business.id}>{business.name}</option>)}
        </select>
        <button
          onClick={generate}
          disabled={!businessId || busy}
          className="px-4 py-2 rounded-lg bg-sky-500 text-navy-950 font-semibold disabled:opacity-50"
        >
          {busy ? "Building..." : "Build strategy"}
        </button>
      </div>
      {error && <p role="alert" className="text-rose-300">{error}</p>}
      {strategy ? (
        <div className="grid gap-4 md:grid-cols-2">
          <article className="rounded-xl bg-navy-800 border border-slate-800 p-5 md:col-span-2">
            <p className="text-xs text-sky-300">Positioning</p>
            <h2 className="mt-2 text-xl font-semibold text-white">{strategy.title}</h2>
            <p className="mt-2 text-sm text-slate-300">{strategy.positioning}</p>
          </article>
          <article className="rounded-xl bg-navy-800 border border-slate-800 p-5">
            <h2 className="font-semibold text-white">Channel mix</h2>
            <div className="mt-3 space-y-3">
              {strategy.recommended_channels.map((channel) => (
                <div key={channel.channel} className="flex justify-between gap-4 text-sm">
                  <div>
                    <p className="text-white">{channel.channel}</p>
                    <p className="text-slate-400">{channel.purpose}</p>
                  </div>
                  <span className="text-sky-300">{channel.share}%</span>
                </div>
              ))}
            </div>
          </article>
          <article className="rounded-xl bg-navy-800 border border-slate-800 p-5">
            <h2 className="font-semibold text-white">Key messages</h2>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-300">
              {strategy.key_messages.map((message, index) => <li key={`${message}-${index}`}>{message}</li>)}
            </ul>
            {strategy.assumptions.length > 0 && (
              <p className="mt-4 text-xs text-amber-300">Assumptions: {strategy.assumptions.join("; ")}</p>
            )}
            {strategy.risks.length > 0 && (
              <p className="mt-3 text-xs text-rose-300">Risks: {strategy.risks.join("; ")}</p>
            )}
          </article>
          <p className="text-xs text-slate-500 md:col-span-2">Saved to Approval Center for review before external action.</p>
        </div>
      ) : !busy && businessId && !error ? (
        <p className="text-sm text-slate-400">Generate a profile-driven strategy to review channel recommendations and risks.</p>
      ) : null}
    </div>
  );
}
