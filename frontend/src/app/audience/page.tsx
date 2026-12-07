 "use client";

import { useEffect, useState } from "react";
import { generateAudience, listBusinesses } from "@/lib/api";

export default function AudiencePage() {
  const [businesses, setBusinesses] = useState<any[]>([]);
  const [businessId, setBusinessId] = useState("");
  const [segments, setSegments] = useState<any[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    listBusinesses().then((rows) => { setBusinesses(rows); if (rows[0]) setBusinessId(rows[0].id); }).catch((e) => setError(String(e)));
  }, []);

  async function generate() {
    setError("");
    try { setSegments((await generateAudience(businessId)).segments); }
    catch (e) { setError(e instanceof Error ? e.message : "Audience generation failed"); }
  }

  return <div className="max-w-6xl space-y-6">
    <h1 className="text-2xl font-semibold text-white">Audience Intelligence</h1>
    <div className="rounded-xl bg-navy-800 border border-slate-800 p-5 flex gap-3">
      <select value={businessId} onChange={(e) => setBusinessId(e.target.value)} className="rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-white">
        {businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
      <button onClick={generate} disabled={!businessId} className="px-4 py-2 rounded-lg bg-sky-500 text-navy-950 font-semibold">Generate segments</button>
    </div>
    {error && <p className="text-rose-300">{error}</p>}
    <div className="grid md:grid-cols-2 gap-4">
      {segments.map((segment) => <article key={segment.id} className="rounded-xl bg-navy-800 border border-slate-800 p-5 space-y-3">
        <h2 className="text-lg font-semibold text-white">{segment.persona_name}</h2>
        <p className="text-sm text-slate-300">{segment.summary}</p>
        <p className="text-xs text-sky-300">Pain points: {segment.pain_points?.join(", ")}</p>
        <p className="text-xs text-teal-300">Triggers: {segment.buying_triggers?.join(", ")}</p>
      </article>)}
    </div>
  </div>;
}
