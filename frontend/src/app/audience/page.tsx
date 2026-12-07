"use client";

import { useEffect, useState } from "react";
import { generateAudience, listBusinesses, type AudienceSegment, type BusinessProfile } from "@/lib/api";

export default function AudiencePage() {
  const [businesses, setBusinesses] = useState<BusinessProfile[]>([]);
  const [businessId, setBusinessId] = useState("");
  const [segments, setSegments] = useState<AudienceSegment[]>([]);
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
      setSegments((await generateAudience(businessId)).segments);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Audience generation failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Audience Intelligence</h1>
        <p className="mt-1 text-sm text-slate-400">AI uses the saved business profile and market research.</p>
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
          {busy ? "Generating..." : "Generate segments"}
        </button>
      </div>
      {error && <p role="alert" className="text-rose-300">{error}</p>}
      {!segments.length && !busy && businessId && !error && (
        <p className="text-sm text-slate-400">Generate audience segments from your saved research and business profile.</p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {segments.map((segment) => (
          <article key={segment.id} className="rounded-xl bg-navy-800 border border-slate-800 p-5 space-y-3">
            <p className="text-xs text-sky-300">{segment.segment_name}</p>
            <h2 className="text-lg font-semibold text-white">{segment.persona_name}</h2>
            <p className="text-sm text-slate-300">{segment.summary}</p>
            <p className="text-xs text-slate-400">Pain points: {segment.pain_points.join(", ")}</p>
            <p className="text-xs text-teal-300">Buying triggers: {segment.buying_triggers.join(", ")}</p>
            {segment.assumptions.length > 0 && (
              <p className="text-xs text-amber-300">Assumptions: {segment.assumptions.join("; ")}</p>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
