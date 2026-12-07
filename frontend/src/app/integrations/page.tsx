"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  analyzePerformance,
  disconnectAdAccount,
  getAdIntegrationSetup,
  listAdCampaigns,
  listAdConnections,
  listBusinesses,
  saveAdProviderSettings,
  setExternalCampaignStatus,
  startAdAccountConnect,
  syncAdConnection,
  type AdAccountConnection,
  type AdIntegrationSetup,
  type BusinessProfile,
  type ProviderSetup,
  type SyncedAdCampaign,
} from "@/lib/api";

const PROVIDERS = [
  { id: "linkedin", label: "LinkedIn Ads" },
  { id: "meta", label: "Meta Ads" },
  { id: "google", label: "Google Ads" },
] as const;

type ProviderForm = {
  client_id: string;
  client_secret: string;
  developer_token: string;
  redirect_uri: string;
};

export default function IntegrationsPage() {
  const [businesses, setBusinesses] = useState<BusinessProfile[]>([]);
  const [businessId, setBusinessId] = useState("");
  const [connections, setConnections] = useState<AdAccountConnection[]>([]);
  const [campaigns, setCampaigns] = useState<SyncedAdCampaign[]>([]);
  const [setup, setSetup] = useState<AdIntegrationSetup | null>(null);
  const [providerForms, setProviderForms] = useState<Record<string, ProviderForm>>({});
  const [selectedConnection, setSelectedConnection] = useState("");
  const [busy, setBusy] = useState("");
  const [savingProvider, setSavingProvider] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const autoSyncAttempted = useRef(false);

  const refresh = useCallback(async (id: string) => {
    if (!id) return;
    const rows = await listAdConnections(id);
    setConnections(rows);
    if (rows.length === 0) {
      setSelectedConnection("");
      setCampaigns([]);
    } else {
      const current = rows.some((row) => row.id === selectedConnection)
        ? selectedConnection
        : rows[0].id;
      setSelectedConnection(current);
      setCampaigns(await listAdCampaigns(current));
    }
  }, [selectedConnection]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("connected")) setNotice(`${params.get("connected")} Ads account connected.`);
    if (params.get("error")) setError(params.get("error") || "Account connection failed.");
    Promise.all([listBusinesses(), getAdIntegrationSetup()])
      .then(async ([rows, integrationSetup]) => {
        setBusinesses(rows);
        setSetup(integrationSetup);
        setProviderForms(Object.fromEntries(integrationSetup.providers.map((provider) => [
          provider.provider,
          {
            client_id: provider.client_id || "",
            client_secret: "",
            developer_token: "",
            redirect_uri: provider.provider === "linkedin" && provider.callback_url.startsWith("https://")
              ? provider.callback_url
              : "",
          },
        ])));
        const fromCallback = params.get("business_id");
        const initial = rows.find((row) => row.id === fromCallback)?.id || rows[0]?.id || "";
        setBusinessId(initial);
        const connectedProvider = params.get("connected");
        if (connectedProvider && !autoSyncAttempted.current) {
          autoSyncAttempted.current = true;
          const linkedAccounts = (await listAdConnections(initial)).filter(
            (connection) => connection.provider === connectedProvider && connection.status === "connected"
          );
          const syncErrors: string[] = [];
          let syncedCount = 0;
          for (const connection of linkedAccounts) {
            try {
              await syncAdConnection(connection.id);
              syncedCount += 1;
            } catch (cause) {
              syncErrors.push(
                `${connection.account_name}: ${cause instanceof Error ? cause.message : "sync failed"}`
              );
            }
          }
          await refresh(initial);
          if (syncErrors.length) {
            setError(`Account linked, but automatic sync failed: ${syncErrors.join("; ")}`);
          } else if (syncedCount > 0) {
            try {
              await analyzePerformance(initial);
              setNotice("Account connected, synced, and automatically reviewed by the performance agent. See Performance Analytics for charts and recommendations.");
            } catch (cause) {
              setNotice(
                `Account connected and synced. Automatic AI review will be available when campaign metrics are present${cause instanceof Error ? ` (${cause.message})` : ""}.`
              );
            }
          } else {
            await refresh(initial);
          }
        } else {
          await refresh(initial);
        }
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load integration setup."));
  }, [refresh]);

  async function saveProvider(provider: ProviderSetup["provider"]) {
    const form = providerForms[provider];
    if (!form) return;
    setSavingProvider(provider);
    setError("");
    setNotice("");
    try {
      await saveAdProviderSettings(provider, {
        client_id: form.client_id,
        client_secret: form.client_secret || undefined,
        developer_token: form.developer_token || undefined,
        redirect_uri: form.redirect_uri || undefined,
      });
      const updatedSetup = await getAdIntegrationSetup();
      setSetup(updatedSetup);
      setProviderForms((previous) => ({
        ...previous,
        [provider]: {
          ...previous[provider],
          client_id: updatedSetup.providers.find((item) => item.provider === provider)?.client_id || form.client_id,
          client_secret: "",
          developer_token: "",
        },
      }));
      setNotice(`${PROVIDERS.find((item) => item.id === provider)?.label} settings saved on this computer.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save provider settings.");
    } finally {
      setSavingProvider("");
    }
  }

  async function handleSync(connection: AdAccountConnection) {
    setBusy(connection.id);
    setError("");
    try {
      const result = await syncAdConnection(connection.id);
      let aiReviewNotice = "";
      try {
        await analyzePerformance(businessId);
        aiReviewNotice = " Performance review updated automatically.";
      } catch (cause) {
        aiReviewNotice = ` AI review unavailable: ${cause instanceof Error ? cause.message : "analysis failed"}`;
      }
      setNotice(`Synced ${result.synced} campaigns from ${connection.account_name}.${aiReviewNotice}`);
      await refresh(businessId);
      setSelectedConnection(connection.id);
      setCampaigns(await listAdCampaigns(connection.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ad account sync failed.");
    } finally {
      setBusy("");
    }
  }

  async function handleStatus(campaign: SyncedAdCampaign, status: "active" | "paused") {
    const verb = status === "paused" ? "pause" : "reactivate";
    if (!window.confirm(`This will ${verb} the live "${campaign.name}" campaign in its ad account. Continue?`)) return;
    setBusy(campaign.id);
    setError("");
    try {
      await setExternalCampaignStatus(campaign.id, status);
      if (selectedConnection) setCampaigns(await listAdCampaigns(selectedConnection));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update campaign.");
    } finally {
      setBusy("");
    }
  }

  async function handleDisconnect(connection: AdAccountConnection) {
    if (!window.confirm(`Disconnect ${connection.account_name}? Its saved campaign snapshots will also be removed.`)) return;
    setBusy(connection.id);
    try {
      await disconnectAdAccount(connection.id);
      await refresh(businessId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not disconnect account.");
    } finally {
      setBusy("");
    }
  }

  async function selectConnection(id: string) {
    setSelectedConnection(id);
    setError("");
    try {
      setCampaigns(await listAdCampaigns(id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load campaigns.");
    }
  }

  return (
    <div className="max-w-6xl space-y-6">
      <header className="border-b border-slate-800 pb-5">
        <h1 className="text-2xl font-semibold text-white">Ad Account Integrations</h1>
        <p className="mt-1 text-sm text-slate-400">
          Connect accounts, review campaign performance, and get evidence-based diagnostics. Pausing/reactivating always asks for confirmation.
        </p>
      </header>

      {error && <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">{error}</div>}
      {notice && <div className="rounded-lg border border-teal-500/30 bg-teal-500/10 p-4 text-sm text-teal-200">{notice}</div>}

      <section className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-2">
        <h2 className="font-semibold text-amber-200">One-time provider setup</h2>
        <p className="text-sm text-slate-300">
          Create a developer app with the ad permissions requested below, then enter its app credentials here. Credentials are sent only to this local backend and encrypted before saving; access tokens are never shown in the UI. The encryption key is created automatically and kept in this computer&apos;s app data.
        </p>
        <p className="text-sm text-slate-300">
          You must approve each ad account once on its provider&apos;s secure sign-in page. After that, tokens refresh automatically when supported; Meta or revoked/expired provider access may still require you to reconnect.
        </p>
        {!setup?.encryption_key_ready && (
          <div className="rounded-lg bg-navy-900 p-3 text-sm text-amber-100">
            The encryption key is not available yet. Restart the backend; if this message remains, check that it can write to its local app-data folder.
          </div>
        )}
        <p className="text-xs text-slate-400">{setup?.local_only_warning}</p>
      </section>

      <section className="grid gap-4 xl:grid-cols-3">
        {PROVIDERS.map((provider) => {
          const providerSetup = setup?.providers.find((item) => item.provider === provider.id);
          const form = providerForms[provider.id];
          const setupLinks = {
            meta: "https://developers.facebook.com/apps/",
            linkedin: "https://www.linkedin.com/developers/apps",
            google: "https://console.cloud.google.com/apis/credentials",
          };
          return (
            <article key={provider.id} className="rounded-xl border border-slate-800 bg-navy-800 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold text-white">{provider.label}</h2>
                <span className={`rounded-full px-2.5 py-1 text-xs ${providerSetup?.configured ? "bg-teal-500/15 text-teal-300" : "bg-amber-500/15 text-amber-200"}`}>
                  {providerSetup?.configured ? "Ready to connect" : "Setup needed"}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {provider.id === "meta" && "Request ads_read and ads_management permissions in your Meta app."}
                {provider.id === "linkedin" && "Request r_ads_reporting, r_ads, and rw_ads access. LinkedIn requires HTTPS for the callback."}
                {provider.id === "google" && "Enable Google Ads API, obtain OAuth credentials, and request a Google Ads developer token."}
              </p>
              <a href={setupLinks[provider.id]} target="_blank" rel="noreferrer" className="inline-block text-xs text-sky-300 underline">
                Open {provider.label} developer setup
              </a>
              <label className="block text-xs text-slate-300">
                Client ID
                <input value={form?.client_id || ""} onChange={(event) => setProviderForms((previous) => ({ ...previous, [provider.id]: { ...previous[provider.id], client_id: event.target.value } }))} autoComplete="off" className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-900 px-3 py-2 text-sm text-white" />
              </label>
              <label className="block text-xs text-slate-300">
                Client secret {providerSetup?.configured && <span className="text-teal-300">(saved encrypted; blank keeps it)</span>}
                <input type="password" value={form?.client_secret || ""} onChange={(event) => setProviderForms((previous) => ({ ...previous, [provider.id]: { ...previous[provider.id], client_secret: event.target.value } }))} autoComplete="new-password" placeholder={providerSetup?.configured ? "Saved securely" : "Enter client secret"} className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-900 px-3 py-2 text-sm text-white" />
              </label>
              {provider.id === "google" && (
                <label className="block text-xs text-slate-300">
                  Google Ads developer token {providerSetup?.configured && <span className="text-teal-300">(saved encrypted; blank keeps it)</span>}
                  <input type="password" value={form?.developer_token || ""} onChange={(event) => setProviderForms((previous) => ({ ...previous, [provider.id]: { ...previous[provider.id], developer_token: event.target.value } }))} autoComplete="new-password" placeholder="Developer token" className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-900 px-3 py-2 text-sm text-white" />
                </label>
              )}
              {provider.id === "linkedin" && (
                <label className="block text-xs text-slate-300">
                  HTTPS callback URL
                  <input value={form?.redirect_uri || ""} onChange={(event) => setProviderForms((previous) => ({ ...previous, [provider.id]: { ...previous[provider.id], redirect_uri: event.target.value } }))} placeholder="https://your-tunnel.example/api/integrations/linkedin/callback" className="mt-1 w-full rounded-lg border border-slate-700 bg-navy-900 px-3 py-2 text-sm text-white" />
                </label>
              )}
              <p className="break-all rounded bg-navy-900 p-2 text-[11px] text-slate-400">
                Register callback: {provider.id === "linkedin" ? (form?.redirect_uri || "Enter your HTTPS callback URL above") : (providerSetup?.callback_url || "Loading…")}
              </p>
              {providerSetup?.reason && <p className="text-xs text-amber-200">{providerSetup.reason}</p>}
              <div className="flex gap-2">
                <button type="button" onClick={() => saveProvider(provider.id)} disabled={!setup?.encryption_key_ready || !form?.client_id || savingProvider === provider.id} className="flex-1 rounded-lg border border-slate-700 px-3 py-2 text-sm text-white hover:border-sky-400 disabled:opacity-50">
                  {savingProvider === provider.id ? "Saving…" : "Save setup"}
                </button>
                <button type="button" onClick={() => businessId && startAdAccountConnect(provider.id, businessId)} disabled={!providerSetup?.configured || !businessId} className="flex-1 rounded-lg bg-sky-500 px-3 py-2 text-sm font-semibold text-navy-950 disabled:opacity-50">
                  Connect
                </button>
              </div>
            </article>
          );
        })}
      </section>

      <section className="rounded-xl border border-slate-800 bg-navy-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="business-select" className="text-sm text-slate-300">Business</label>
          <select
            id="business-select"
            value={businessId}
            onChange={(event) => {
              const nextId = event.target.value;
              setBusinessId(nextId);
              refresh(nextId).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load connections."));
            }}
            className="rounded-lg border border-slate-700 bg-navy-900 px-3 py-2 text-sm text-white"
          >
            {businesses.map((business) => <option key={business.id} value={business.id}>{business.name}</option>)}
          </select>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-white">Connected accounts</h2>
        {connections.length === 0 ? (
          <p className="rounded-xl border border-slate-800 bg-navy-800 p-5 text-sm text-slate-400">No ad accounts connected for this business yet.</p>
        ) : connections.map((connection) => (
          <div key={connection.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-navy-800 p-4">
            <button type="button" onClick={() => selectConnection(connection.id)} className="text-left">
              <span className="block font-medium text-white">{connection.account_name}</span>
              <span className="text-xs text-slate-400">{connection.provider} · {connection.external_account_id} · {connection.currency || "currency not reported"} · {connection.status}</span>
              {connection.last_synced_at && <span className="block text-xs text-slate-500">Last synced: {new Date(connection.last_synced_at).toLocaleString()}</span>}
              {connection.last_error && <span className="block text-xs text-rose-300">{connection.last_error}</span>}
            </button>
            <div className="flex gap-2">
              <button type="button" disabled={busy === connection.id} onClick={() => handleSync(connection)} className="rounded-lg bg-sky-500 px-3 py-2 text-sm font-medium text-navy-950 disabled:opacity-50">{busy === connection.id ? "Syncing…" : "Sync campaigns"}</button>
              <button type="button" disabled={busy === connection.id} onClick={() => handleDisconnect(connection)} className="rounded-lg border border-rose-500/30 px-3 py-2 text-sm text-rose-300">Disconnect</button>
            </div>
          </div>
        ))}
      </section>

      {selectedConnection && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-white">Synced campaign performance and recommendations</h2>
          {campaigns.length === 0 ? (
            <p className="rounded-xl border border-slate-800 bg-navy-800 p-5 text-sm text-slate-400">No campaign snapshot yet. Select “Sync campaigns” to fetch recent data.</p>
          ) : campaigns.map((campaign) => (
            <article key={campaign.id} className="rounded-xl border border-slate-800 bg-navy-800 p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-white">{campaign.name}</h3>
                  <p className="text-xs text-slate-400">{campaign.objective || "Objective not reported"} · {campaign.status} · last 30 days</p>
                </div>
                <button
                  type="button"
                  disabled={busy === campaign.id}
                  onClick={() => handleStatus(campaign, campaign.status.toUpperCase() === "PAUSED" ? "active" : "paused")}
                  className="rounded-lg border border-amber-400/30 px-3 py-2 text-sm text-amber-200 disabled:opacity-50"
                >
                  {campaign.status.toUpperCase() === "PAUSED" ? "Reactivate campaign" : "Pause campaign"}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  ["Impressions", campaign.metrics.impressions.toLocaleString()],
                  ["Clicks", campaign.metrics.clicks.toLocaleString()],
                  ["Spend", `${campaign.currency || ""} ${campaign.metrics.spend.toFixed(2)}`],
                  ["Conversions", campaign.metrics.conversions.toLocaleString()],
                  ["CTR", campaign.metrics.ctr === null ? "—" : `${(campaign.metrics.ctr * 100).toFixed(2)}%`],
                ].map(([label, value]) => <div key={label} className="rounded-lg bg-navy-900 p-3"><p className="text-xs text-slate-400">{label}</p><p className="mt-1 text-sm font-medium text-white">{value}</p></div>)}
              </div>
              <div className="space-y-2">
                {campaign.diagnostics.map((diagnostic, index) => (
                  <div key={`${campaign.id}-${index}`} className="rounded-lg border border-slate-700 p-3">
                    <p className={`text-xs font-semibold uppercase ${diagnostic.severity === "high" ? "text-rose-300" : diagnostic.severity === "medium" ? "text-amber-300" : "text-sky-300"}`}>{diagnostic.severity}: {diagnostic.signal}</p>
                    <p className="mt-1 text-sm text-slate-300">{diagnostic.recommendation}</p>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-slate-500">Diagnostics are rules-based signals, not guaranteed performance outcomes. Conversion figures depend on provider tracking and attribution settings.</p>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
