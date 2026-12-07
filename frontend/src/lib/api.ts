export interface ComponentHealth {
  status: "healthy" | "unavailable" | "degraded";
  detail?: string | null;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  app_name: string;
  environment: string;
  database: ComponentHealth;
  ollama: ComponentHealth;
  configured_main_model: string;
}

export interface ProductPayload {
  name: string;
  description: string;
  price_point?: number | null;
  value_proposition?: string | null;
}

export interface BusinessCreatePayload {
  name: string;
  description: string;
  industry: string;
  location: string;
  target_market: string;
  customer_type: "B2B" | "B2C" | "Both";
  monthly_budget: number;
  currency: string;
  business_objective: string;
  website_url?: string | null;
  products: ProductPayload[];
}

export interface BusinessProfile extends BusinessCreatePayload {
  id: string;
  created_at: string;
  updated_at: string;
}

export type ResearchTopic = "market" | "competitor" | "trend";

export interface ResearchFinding {
  id: string;
  business_id: string;
  agent_run_id: string | null;
  topic: ResearchTopic | string;
  finding: string;
  source_title: string;
  source_url: string;
  published_at: string | null;
  retrieved_at: string;
  supporting_excerpt: string;
  evidence_quality: "high" | "medium" | "low" | string;
  claim_type: "observed" | "inferred" | "estimated" | string;
  created_at: string;
}

export interface AgentRunSummary {
  id: string;
  agent_name: string;
  model_name: string | null;
  status: string;
  error_message: string | null;
  started_at: string;
  finished_at: string | null;
  output_payload: Record<string, unknown> | null;
}

export interface ResearchRunPayload {
  business_id: string;
  competitor_urls: string[];
  rss_urls: string[];
  additional_urls: string[];
  founder_notes?: string | null;
  focus_topics: ResearchTopic[];
}

export interface ResearchRunResponse {
  run: AgentRunSummary;
  findings: ResearchFinding[];
  warnings: string[];
}

export interface MarketPlanEvidence {
  source_index: number;
  topic: ResearchTopic;
  finding: string;
  source_title: string;
  source_url: string;
  published_at: string | null;
  evidence_quality: string;
  claim_type: string;
}

export interface MarketPlanRecommendation {
  title: string;
  detail: string;
  source_indexes: number[];
  priority: string;
}

export interface FullMarketPlan {
  solution_ideas: MarketPlanRecommendation[];
  improvements: MarketPlanRecommendation[];
  audience_segments: {
    segment_name: string;
    persona_name: string;
    summary: string;
    pain_points: string[];
    buying_triggers: string[];
    preferred_channels: string[];
    assumptions: string[];
  }[];
  strategy: {
    title: string;
    positioning: string;
    recommended_channels: { channel: string; purpose: string; share: number }[];
    key_messages: string[];
    assumptions: string[];
    risks: string[];
  };
  budget_recommendation: string;
  campaign_drafts: {
    name: string;
    channel: string;
    headline: string;
    body_copy: string;
    call_to_action: string;
    creative_concept: string;
  }[];
}

export interface FullMarketPlanResponse {
  run_id: string;
  status: string;
  source_count: number;
  finding_count: number;
  search_queries: string[];
  warnings: string[];
  generated: {
    audience_segments: number;
    strategies: number;
    budgets: number;
    campaign_drafts: number;
  };
  plan: FullMarketPlan;
  evidence: MarketPlanEvidence[];
}

export interface ResearchListResponse {
  business_id: string;
  findings: ResearchFinding[];
  latest_run: AgentRunSummary | null;
}

export interface AdAccountConnection {
  id: string;
  business_id: string;
  provider: "meta" | "linkedin" | "google";
  external_account_id: string;
  account_name: string;
  currency: string | null;
  status: string;
  last_synced_at: string | null;
  last_error: string | null;
}

export interface SyncedAdCampaign {
  id: string;
  connection_id: string;
  external_campaign_id: string;
  name: string;
  status: string;
  objective: string | null;
  budget_amount: number | null;
  currency: string | null;
  metrics: {
    impressions: number;
    clicks: number;
    spend: number;
    conversions: number;
    revenue: number;
    ctr: number | null;
    cpc: number | null;
    cpa: number | null;
    roas: number | null;
  };
  diagnostics: { severity: string; signal: string; recommendation: string }[];
  synced_at: string;
}

export interface PerformanceCurrencySummary {
  currency: string;
  row_count: number;
  spend: number;
  revenue: number;
  impressions: number;
  clicks: number;
  conversions: number;
  ctr: number;
  cpc: number;
  cac: number | null;
  roas: number;
}

export interface PerformanceSummary {
  row_count: number;
  currencies: PerformanceCurrencySummary[];
  campaigns: PerformanceCampaignSummary[];
}

export interface PerformanceCampaignSummary {
  currency: string;
  channel: string;
  campaign_name: string;
  spend: number;
  revenue: number;
  impressions: number;
  clicks: number;
  conversions: number;
  ctr: number;
  roas: number;
  sources: string[];
}

export interface PerformanceInsight {
  severity: "high" | "medium" | "low";
  signal: string;
  evidence: string;
  recommendation: string;
}

export interface PerformanceAnalysis {
  run_id: string;
  record_count: number;
  sources: string[];
  data_updated_at: string;
  summary: string;
  insights: PerformanceInsight[];
}

export interface AudienceSegment {
  id: string;
  segment_name: string;
  persona_name: string;
  summary: string;
  pain_points: string[];
  buying_triggers: string[];
  preferred_channels: string[];
  assumptions: string[];
}

export interface MarketingStrategy {
  id: string;
  title: string;
  positioning: string;
  recommended_channels: { channel: string; purpose: string; share: number }[];
  key_messages: string[];
  assumptions: string[];
  risks: string[];
}

export interface BudgetPlan {
  id: string;
  scenario: string;
  total_budget: number;
  channel_allocations: Record<string, number>;
  estimated_clicks: number | null;
  estimated_conversions: number | null;
  estimated_cac: number | null;
  estimated_roas: number | null;
  is_estimate: boolean;
  assumptions: {
    recommendation: string;
    assumptions: string[];
    risks: string[];
    performance_source_count: number;
  };
}

export interface CampaignDraft {
  id: string;
  name: string;
  channel: string;
  status: string;
  headline: string | null;
  body_copy: string | null;
  call_to_action: string | null;
  creative_concept: string | null;
}

export interface ProviderSetup {
  provider: "meta" | "linkedin" | "google";
  configured: boolean;
  reason: string | null;
  client_id: string;
  callback_url: string;
}

export interface AdIntegrationSetup {
  encryption_key_ready: boolean;
  local_only_warning: string;
  providers: ProviderSetup[];
}

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") || "http://localhost:8000";

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/health`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Health check failed with HTTP ${res.status}`);
  }
  return res.json();
}

export async function listBusinesses(): Promise<BusinessProfile[]> {
  const res = await fetch(`${API_BASE}/api/businesses`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Failed to fetch businesses (HTTP ${res.status})`);
  }
  return res.json();
}

export async function createBusiness(
  payload: BusinessCreatePayload
): Promise<BusinessProfile> {
  const res = await fetch(`${API_BASE}/api/businesses`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Failed to create business (HTTP ${res.status})`);
  }
  return res.json();
}

export async function getResearch(businessId: string): Promise<ResearchListResponse> {
  const res = await fetch(`${API_BASE}/api/research/${businessId}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Failed to fetch research (HTTP ${res.status})`);
  }
  return res.json();
}

export async function runResearch(
  payload: ResearchRunPayload
): Promise<ResearchRunResponse> {
  const res = await fetch(`${API_BASE}/api/research/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Research run failed (HTTP ${res.status})`);
  }
  return res.json();
}

export async function getAutomationReadiness(): Promise<{
  langsearch_configured: boolean;
  credential_source: "local" | "environment" | null;
  configuration_error: string | null;
}> {
  const res = await fetch(`${API_BASE}/api/automation/readiness`, { cache: "no-store" });
  if (!res.ok) throw new Error("Could not check automatic research setup");
  return res.json();
}

export async function saveLangSearchCredential(
  apiKey: string
): Promise<{ langsearch_configured: boolean; credential_source: "local" }> {
  const res = await fetch(`${API_BASE}/api/automation/langsearch-credentials`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ api_key: apiKey }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Could not save LangSearch credentials (HTTP ${res.status})`);
  }
  return res.json();
}

export async function getLatestFullMarketPlan(
  businessId: string
): Promise<{ plan: FullMarketPlanResponse | null }> {
  const res = await fetch(`${API_BASE}/api/automation/latest/${encodeURIComponent(businessId)}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error("Could not load the latest market plan");
  return res.json();
}

export async function runFullMarketPlan(
  payload: { business_id: string }
): Promise<FullMarketPlanResponse> {
  const res = await fetch(`${API_BASE}/api/automation/full-market-plan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Full market plan failed (HTTP ${res.status})`);
  }
  return res.json();
}

export async function generateAudience(
  businessId: string,
  segmentCount = 2
): Promise<{ run_id: string; segments: AudienceSegment[] }> {
  const res = await fetch(`${API_BASE}/api/audience/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ business_id: businessId, segment_count: segmentCount }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Audience generation failed");
  }
  return res.json();
}

export async function generateStrategy(businessId: string): Promise<{ run_id: string; strategy: MarketingStrategy }> {
  const res = await fetch(`${API_BASE}/api/strategy/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ business_id: businessId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Strategy generation failed");
  }
  return res.json();
}

export async function simulateBudget(
  businessId: string,
  scenario: "conservative" | "base" | "optimistic" = "base",
  monthlyBudget?: number
): Promise<BudgetPlan> {
  const res = await fetch(`${API_BASE}/api/budget/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ business_id: businessId, scenario, monthly_budget: monthlyBudget }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Budget plan failed");
  }
  return res.json();
}

export async function generateCampaigns(
  businessId: string,
  quantity: number,
  channel?: string
): Promise<{ run_id: string; campaigns: CampaignDraft[] }> {
  const payload: { business_id: string; quantity: number; asset_type: string; channel?: string } = {
    business_id: businessId,
    quantity,
    asset_type: "social_post",
  };
  if (channel) payload.channel = channel;
  const res = await fetch(`${API_BASE}/api/campaigns/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Campaign generation failed");
  }
  return res.json();
}

export async function listCampaigns(businessId: string): Promise<CampaignDraft[]> {
  const res = await fetch(`${API_BASE}/api/campaigns?business_id=${encodeURIComponent(businessId)}`);
  if (!res.ok) throw new Error("Could not load campaigns");
  return res.json();
}

export async function listApprovals(businessId?: string) {
  const query = businessId ? `?business_id=${encodeURIComponent(businessId)}` : "";
  const res = await fetch(`${API_BASE}/api/approvals${query}`);
  if (!res.ok) throw new Error("Could not load approvals");
  return res.json();
}

export async function decideApproval(id: string, decision: "approved" | "rejected", note: string) {
  const res = await fetch(`${API_BASE}/api/approvals/${id}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ decision, reviewer_note: note }),
  });
  if (!res.ok) throw new Error("Approval decision failed");
  return res.json();
}

export async function importPerformance(businessId: string, file: File) {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_BASE}/api/performance/import?business_id=${encodeURIComponent(businessId)}`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "CSV import failed");
  }
  return res.json();
}

export async function getPerformanceSummary(businessId: string): Promise<PerformanceSummary> {
  const res = await fetch(`${API_BASE}/api/performance/summary?business_id=${encodeURIComponent(businessId)}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Could not load performance summary");
  }
  return res.json();
}

export async function getPerformanceAnalysis(businessId: string): Promise<PerformanceAnalysis | null> {
  const res = await fetch(`${API_BASE}/api/performance/latest?business_id=${encodeURIComponent(businessId)}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Could not load the latest performance review");
  }
  return res.json();
}

export async function analyzePerformance(businessId: string): Promise<PerformanceAnalysis> {
  const res = await fetch(`${API_BASE}/api/performance/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ business_id: businessId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Performance analysis failed");
  }
  return res.json();
}

export function startAdAccountConnect(provider: AdAccountConnection["provider"], businessId: string) {
  window.location.assign(
    `${API_BASE}/api/integrations/${provider}/connect?business_id=${encodeURIComponent(businessId)}`
  );
}

export async function getAdIntegrationSetup(): Promise<AdIntegrationSetup> {
  const res = await fetch(`${API_BASE}/api/integrations/settings`, { cache: "no-store" });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || "Could not load integration setup");
  return res.json();
}

export async function saveAdProviderSettings(
  provider: ProviderSetup["provider"],
  payload: { client_id: string; client_secret?: string; developer_token?: string; redirect_uri?: string }
): Promise<ProviderSetup> {
  const res = await fetch(`${API_BASE}/api/integrations/${provider}/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || "Could not save provider settings");
  return res.json();
}

export async function listAdConnections(businessId: string): Promise<AdAccountConnection[]> {
  const res = await fetch(`${API_BASE}/api/integrations?business_id=${encodeURIComponent(businessId)}`, { cache: "no-store" });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || "Could not load ad account connections");
  return res.json();
}

export async function syncAdConnection(connectionId: string) {
  const res = await fetch(`${API_BASE}/api/integrations/${connectionId}/sync`, { method: "POST" });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || "Ad account sync failed");
  return res.json();
}

export async function refreshConnectedPerformance(
  businessId: string,
  force = false
): Promise<{
  synced: { account: string; campaigns: number }[];
  errors: string[];
}> {
  const connections = await listAdConnections(businessId);
  const now = Date.now();
  const staleConnections = connections.filter((connection) => {
    if (connection.status !== "connected") return false;
    if (force) return true;
    if (!connection.last_synced_at) return true;
    const lastSynced = Date.parse(connection.last_synced_at);
    return !Number.isFinite(lastSynced) || now - lastSynced >= 15 * 60 * 1000;
  });
  const synced: { account: string; campaigns: number }[] = [];
  const errors: string[] = [];

  for (const connection of staleConnections) {
    try {
      const result = await syncAdConnection(connection.id);
      synced.push({ account: connection.account_name, campaigns: result.synced });
    } catch (cause) {
      errors.push(
        `${connection.account_name}: ${cause instanceof Error ? cause.message : "sync failed"}`
      );
    }
  }
  return { synced, errors };
}

export async function listAdCampaigns(connectionId: string): Promise<SyncedAdCampaign[]> {
  const res = await fetch(`${API_BASE}/api/integrations/${connectionId}/campaigns`, { cache: "no-store" });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || "Could not load synced campaigns");
  return res.json();
}

export async function setExternalCampaignStatus(campaignId: string, status: "active" | "paused") {
  const res = await fetch(`${API_BASE}/api/integrations/campaigns/${campaignId}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status, confirmed: true }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || "Could not update campaign status");
  return res.json();
}

export async function disconnectAdAccount(connectionId: string) {
  const res = await fetch(`${API_BASE}/api/integrations/${connectionId}`, { method: "DELETE" });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || "Could not disconnect ad account");
  return res.json();
}

export async function chatWithGuide(
  message: string,
  history: { role: "user" | "assistant"; content: string }[],
): Promise<{ answer: string }> {
  const res = await fetch(`${API_BASE}/api/guide/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, history }),
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    throw new Error(error.detail || "The local AI guide could not respond");
  }
  return res.json();
}
