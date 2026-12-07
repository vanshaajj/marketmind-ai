"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  Building2,
  Cpu,
  Database,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  createBusiness,
  fetchHealth,
  listBusinesses,
  type BusinessProfile,
  type HealthResponse,
} from "@/lib/api";

function StatusBadge({ status }: { status?: string }) {
  if (status === "healthy" || status === "ok") {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-teal-500/15 text-teal-300 border border-teal-500/30">
        {status}
      </span>
    );
  }
  if (status === "unavailable") {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
        unavailable
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-700 text-slate-300">
      {status || "checking"}
    </span>
  );
}

export default function DashboardPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [businesses, setBusinesses] = useState<BusinessProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [industry, setIndustry] = useState("");
  const [location, setLocation] = useState("");
  const [targetMarket, setTargetMarket] = useState("");
  const [customerType, setCustomerType] = useState<"B2B" | "B2C" | "Both">("B2B");
  const [monthlyBudget, setMonthlyBudget] = useState("2500");
  const [currency, setCurrency] = useState("USD");
  const [businessObjective, setBusinessObjective] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");

  async function refreshDashboard() {
    setLoading(true);
    setHealthError(null);
    try {
      const [h, b] = await Promise.all([fetchHealth(), listBusinesses()]);
      setHealth(h);
      setBusinesses(b);
    } catch (err) {
      setHealthError(
        err instanceof Error ? err.message : "Backend API not reachable"
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refreshDashboard();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    setFormSuccess(null);

    try {
      const created = await createBusiness({
        name,
        description,
        industry,
        location,
        target_market: targetMarket,
        customer_type: customerType,
        monthly_budget: Number(monthlyBudget),
        currency,
        business_objective: businessObjective,
        website_url: websiteUrl.trim() ? websiteUrl.trim() : null,
        products: [],
      });
      setBusinesses((prev) => [created, ...prev]);
      setFormSuccess(`Saved business profile "${created.name}".`);
      setName("");
      setDescription("");
      setIndustry("");
      setLocation("");
      setTargetMarket("");
      setBusinessObjective("");
      setWebsiteUrl("");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save profile");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-6xl space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl font-semibold text-white">
            Founder Marketing Overview
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Foundation workspace: system health, PostgreSQL persistence, and
            business onboarding.
          </p>
        </div>

        <button
          type="button"
          onClick={refreshDashboard}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-navy-700 hover:bg-navy-600 text-sm font-medium text-slate-100 border border-slate-700 transition-colors disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh Status
        </button>
      </header>

      {healthError && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
          Backend connection notice: {healthError}. Start the FastAPI server or
          Docker Compose stack to enable live persistence.
        </div>
      )}

      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl bg-navy-800 border border-slate-800 p-5 space-y-2">
          <div className="flex items-center justify-between text-slate-400 text-xs uppercase tracking-wider">
            <span>Backend API</span>
            <Activity className="h-4 w-4 text-sky-400" />
          </div>
          <div className="flex items-center justify-between pt-1">
            <span className="text-lg font-semibold text-white">FastAPI</span>
            <StatusBadge status={health?.status} />
          </div>
          <p className="text-xs text-slate-400">
            Env: {health?.environment ?? "offline"}
          </p>
        </div>

        <div className="rounded-xl bg-navy-800 border border-slate-800 p-5 space-y-2">
          <div className="flex items-center justify-between text-slate-400 text-xs uppercase tracking-wider">
            <span>PostgreSQL</span>
            <Database className="h-4 w-4 text-teal-400" />
          </div>
          <div className="flex items-center justify-between pt-1">
            <span className="text-lg font-semibold text-white">12 Tables</span>
            <StatusBadge status={health?.database.status} />
          </div>
          <p className="text-xs text-slate-400 truncate">
            {health?.database.detail ?? "Awaiting connection"}
          </p>
        </div>

        <div className="rounded-xl bg-navy-800 border border-slate-800 p-5 space-y-2">
          <div className="flex items-center justify-between text-slate-400 text-xs uppercase tracking-wider">
            <span>Local AI Runtime</span>
            <Cpu className="h-4 w-4 text-sky-400" />
          </div>
          <div className="flex items-center justify-between pt-1">
            <span className="text-lg font-semibold text-white">Ollama</span>
            <StatusBadge status={health?.ollama.status} />
          </div>
          <p className="text-xs text-slate-400 truncate">
            Model: {health?.configured_main_model ?? "qwen2.5:7b-instruct"}
          </p>
        </div>

        <div className="rounded-xl bg-navy-800 border border-slate-800 p-5 space-y-2">
          <div className="flex items-center justify-between text-slate-400 text-xs uppercase tracking-wider">
            <span>Saved Profiles</span>
            <Building2 className="h-4 w-4 text-teal-400" />
          </div>
          <div className="flex items-center justify-between pt-1">
            <span className="text-2xl font-semibold text-white">
              {businesses.length}
            </span>
            <span className="inline-flex items-center gap-1 text-xs text-teal-300">
              <ShieldCheck className="h-3.5 w-3.5" /> Audited
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Stored in PostgreSQL with audit logs
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <section className="lg:col-span-3 rounded-xl bg-navy-800 border border-slate-800 p-6 space-y-5">
          <div className="flex items-center gap-2">
            <PlusCircle className="h-5 w-5 text-sky-400" />
            <h2 className="text-lg font-semibold text-white">
              Founder Business Onboarding
            </h2>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Business Name
                </label>
                <input
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., NordicBean Roasters"
                  className="w-full rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Industry
                </label>
                <input
                  required
                  minLength={2}
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  placeholder="e.g., B2B SaaS / Food & Beverage"
                  className="w-full rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Business &amp; Product Details
              </label>
              <textarea
                required
                minLength={10}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what you sell, key differentiators, and pricing model..."
                className="w-full rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Location
                </label>
                <input
                  required
                  minLength={2}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g., Paris, France"
                  className="w-full rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Target Market
                </label>
                <input
                  required
                  minLength={2}
                  value={targetMarket}
                  onChange={(e) => setTargetMarket(e.target.value)}
                  placeholder="e.g., EU Remote Startups"
                  className="w-full rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Customer Type
                </label>
                <select
                  value={customerType}
                  onChange={(e) =>
                    setCustomerType(e.target.value as "B2B" | "B2C" | "Both")
                  }
                  className="w-full rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-sky-400"
                >
                  <option value="B2B">B2B</option>
                  <option value="B2C">B2C</option>
                  <option value="Both">Both</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Monthly Budget
                </label>
                <input
                  required
                  type="number"
                  min={1}
                  step="any"
                  value={monthlyBudget}
                  onChange={(e) => setMonthlyBudget(e.target.value)}
                  className="w-full rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-sky-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Currency
                </label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-sky-400"
                >
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Website URL (Optional)
                </label>
                <input
                  type="url"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="w-full rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Primary Business Objective
              </label>
              <input
                required
                minLength={5}
                value={businessObjective}
                onChange={(e) => setBusinessObjective(e.target.value)}
                placeholder="e.g., Acquire 50 qualified demo bookings in 90 days"
                className="w-full rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
              />
            </div>

            {formError && (
              <p className="text-sm text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
                {formError}
              </p>
            )}
            {formSuccess && (
              <p className="text-sm text-teal-300 bg-teal-500/10 border border-teal-500/30 rounded-lg px-3 py-2">
                {formSuccess}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-navy-950 font-semibold text-sm transition-colors disabled:opacity-60"
            >
              {submitting ? "Saving Profile..." : "Save Business Profile"}
            </button>
          </form>
        </section>

        <section className="lg:col-span-2 rounded-xl bg-navy-800 border border-slate-800 p-6 space-y-4">
          <h2 className="text-lg font-semibold text-white">
            Registered Businesses
          </h2>
          {businesses.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-700 p-5 text-sm text-slate-400">
              No business profiles saved yet. Submit the onboarding form to
              create your first profile in PostgreSQL.
            </div>
          ) : (
            <ul className="space-y-3">
              {businesses.map((biz) => (
                <li
                  key={biz.id}
                  className="rounded-lg bg-navy-900 border border-slate-800 p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-medium text-white truncate">
                      {biz.name}
                    </h3>
                    <span className="text-xs px-2 py-0.5 rounded bg-sky-500/15 text-sky-300">
                      {biz.customer_type}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    {biz.industry} &middot; {biz.location}
                  </p>
                  <p className="text-xs text-teal-300 font-medium">
                    Budget: {biz.currency}{" "}
                    {Number(biz.monthly_budget).toLocaleString()}/mo
                  </p>
                  <p className="text-xs text-slate-300 line-clamp-2 pt-1">
                    {biz.business_objective}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
