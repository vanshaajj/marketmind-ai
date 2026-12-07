"use client";
import { useEffect, useState } from "react";
import { listBusinesses, simulateBudget } from "@/lib/api";

export default function BudgetPage() {
  const [businesses,setBusinesses]=useState<any[]>([]);
  const [businessId,setBusinessId]=useState("");
  const [scenario,setScenario]=useState<"conservative"|"base"|"optimistic">("base");
  const [result,setResult]=useState<any>(null);
  const [error,setError]=useState("");
  useEffect(()=>{listBusinesses().then((r)=>{setBusinesses(r);if(r[0])setBusinessId(r[0].id)}).catch((e)=>setError(String(e)))},[]);
  async function run(){try{setResult(await simulateBudget(businessId,scenario))}catch(e){setError(e instanceof Error?e.message:"Simulation failed")}}
  return <div className="max-w-6xl space-y-6">
    <h1 className="text-2xl font-semibold text-white">Budget Simulator</h1>
    <div className="rounded-xl bg-navy-800 border border-slate-800 p-5 flex gap-3">
      <select value={businessId} onChange={(e)=>setBusinessId(e.target.value)} className="rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-white">{businesses.map((b)=><option key={b.id} value={b.id}>{b.name}</option>)}</select>
      <select value={scenario} onChange={(e)=>setScenario(e.target.value as any)} className="rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-white"><option value="conservative">Conservative</option><option value="base">Base</option><option value="optimistic">Optimistic</option></select>
      <button onClick={run} disabled={!businessId} className="px-4 py-2 rounded-lg bg-sky-500 text-navy-950 font-semibold">Simulate</button>
    </div>
    {error&&<p className="text-rose-300">{error}</p>}
    {result&&<div className="grid md:grid-cols-4 gap-4">{[
      ["Budget",`$${result.total_budget}`],["Clicks",result.estimated_clicks],["Conversions",result.estimated_conversions],["Estimated CAC",`$${result.estimated_cac}`]
    ].map(([k,v])=> <div key={k as string} className="rounded-xl bg-navy-800 border border-slate-800 p-5"><p className="text-xs text-slate-400">{k}</p><p className="text-2xl font-semibold text-white mt-1">{v}</p></div>)}</div>}
  </div>;
}
