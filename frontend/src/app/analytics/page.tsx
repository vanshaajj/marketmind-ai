"use client";
import { useEffect, useState } from "react";
import { getPerformanceSummary, importPerformance, listBusinesses } from "@/lib/api";

export default function AnalyticsPage(){
 const [businesses,setBusinesses]=useState<any[]>([]);const [businessId,setBusinessId]=useState("");const [summary,setSummary]=useState<any>(null);const [error,setError]=useState("");
 async function refresh(id:string){if(id)setSummary(await getPerformanceSummary(id))}
 useEffect(()=>{listBusinesses().then(async(r)=>{setBusinesses(r);if(r[0]){setBusinessId(r[0].id);await refresh(r[0].id)}}).catch((e)=>setError(String(e)))},[]);
 async function upload(e:React.ChangeEvent<HTMLInputElement>){const file=e.target.files?.[0];if(!file||!businessId)return;try{await importPerformance(businessId,file);await refresh(businessId);setError("")}catch(e){setError(e instanceof Error?e.message:"Import failed")}}
 return <div className="max-w-6xl space-y-6"><h1 className="text-2xl font-semibold text-white">Performance Analytics</h1><div className="rounded-xl bg-navy-800 border border-slate-800 p-5 flex items-center gap-3"><select value={businessId} onChange={(e)=>{setBusinessId(e.target.value);refresh(e.target.value)}} className="rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-white">{businesses.map((b)=><option key={b.id} value={b.id}>{b.name}</option>)}</select><input type="file" accept=".csv,text/csv" onChange={upload} className="text-sm text-slate-300"/></div>{error&&<p className="text-rose-300">{error}</p>}
 {summary&&<div className="grid md:grid-cols-5 gap-4">{[["Spend",`$${summary.spend.toFixed(2)}`],["Revenue",`$${summary.revenue.toFixed(2)}`],["CTR",`${(summary.ctr*100).toFixed(2)}%`],["CPC",`$${summary.cpc.toFixed(2)}`],["ROAS",`${summary.roas.toFixed(2)}x`]].map(([k,v])=><div key={k as string} className="rounded-xl bg-navy-800 border border-slate-800 p-5"><p className="text-xs text-slate-400">{k}</p><p className="text-xl font-semibold text-white">{v}</p></div>)}</div>}
 </div>;
}
