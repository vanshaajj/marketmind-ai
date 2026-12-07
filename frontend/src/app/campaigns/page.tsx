"use client";

import { useEffect, useState } from "react";
import { generateCampaigns, listBusinesses, listCampaigns, type BusinessProfile, type CampaignDraft } from "@/lib/api";

export default function CampaignsPage() {
  const [businesses, setBusinesses] = useState<BusinessProfile[]>([]);
  const [businessId, setBusinessId] = useState("");
  const [campaigns, setCampaigns] = useState<CampaignDraft[]>([]);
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

  useEffect(() => {
    if (!businessId) return;
    listCampaigns(businessId)
      .then(setCampaigns)
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load campaign drafts"));
  }, [businessId]);

  async function generate() {
    setBusy(true);
    setError("");
    try {
      await generateCampaigns(businessId, 3);
      setCampaigns(await listCampaigns(businessId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Campaign generation failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Campaign Studio</h1>
        <p className="mt-1 text-sm text-slate-400">
          AI chooses channels from your saved strategy, audience insights, profile, and research.
        </p>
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
          {busy ? "Generating..." : "Generate campaign drafts"}
        </button>
      </div>
      {error && <p role="alert" className="text-rose-300">{error}</p>}
      {!campaigns.length && !busy && businessId && !error && (
        <p className="text-sm text-slate-400">Generated drafts appear here and remain unpublished until reviewed.</p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {campaigns.map((campaign) => (
          <article key={campaign.id} className="rounded-xl bg-navy-800 border border-slate-800 p-5 space-y-2">
            <p className="text-xs text-sky-300">{campaign.channel} · {campaign.status}</p>
            <h2 className="text-sm font-medium text-slate-300">{campaign.name}</h2>
            <h3 className="font-semibold text-white">{campaign.headline}</h3>
            <p className="text-sm text-slate-300">{campaign.body_copy}</p>
            <p className="text-sm font-medium text-teal-300">{campaign.call_to_action}</p>
            {campaign.creative_concept && <p className="text-xs text-slate-400">{campaign.creative_concept}</p>}
          </article>
        ))}
      </div>
      {campaigns.length > 0 && (
        <p className="text-xs text-slate-500">Campaigns are drafts. Review them in Approval Center before publishing.</p>
      )}
    </div>
  );
}
