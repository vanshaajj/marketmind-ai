"use client";
import { useEffect, useState } from "react";
import { generateCampaigns, listBusinesses, listCampaigns } from "@/lib/api";

export default function CampaignsPage(){
 const [businesses,setBusinesses]=useState<any[]>([]);const [businessId,setBusinessId]=useState("");const [channel,setChannel]=useState("LinkedIn");const [campaigns,setCampaigns]=useState<any[]>([]);const [error,setError]=useState("");
 useEffect(()=>{listBusinesses().then(async(r)=>{setBusinesses(r);if(r[0]){setBusinessId(r[0].id);setCampaigns(await listCampaigns(r[0].id))}}).catch((e)=>setError(String(e)))},[]);
 async function generate(){try{const result=await generateCampaigns(businessId,channel,3);setCampaigns(await listCampaigns(businessId));setError("")}catch(e){setError(e instanceof Error?e.message:"Generation failed")}}
 return <div className="max-w-6xl space-y-6"><h1 className="text-2xl font-semibold text-white">Campaign Studio</h1>
 <div className="rounded-xl bg-navy-800 border border-slate-800 p-5 flex gap-3"><select value={businessId} onChange={(e)=>{setBusinessId(e.target.value);listCampaigns(e.target.value).then(setCampaigns)}} className="rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-white">{businesses.map((b)=><option key={b.id} value={b.id}>{b.name}</option>)}</select><select value={channel} onChange={(e)=>setChannel(e.target.value)} className="rounded-lg bg-navy-900 border border-slate-700 px-3 py-2 text-white"><option>LinkedIn</option><option>Google Ads</option><option>Meta</option><option>Email</option></select><button onClick={generate} disabled={!businessId} className="px-4 py-2 rounded-lg bg-sky-500 text-navy-950 font-semibold">Generate drafts</button></div>
 {error&&<p className="text-rose-300">{error}</p>}<div className="grid md:grid-cols-2 gap-4">{campaigns.map((c)=><article key={c.id} className="rounded-xl bg-navy-800 border border-slate-800 p-5 space-y-2"><p className="text-xs text-sky-300">{c.channel} · {c.status}</p><h2 className="font-semibold text-white">{c.headline}</h2><p className="text-sm text-slate-300">{c.body_copy}</p><p className="text-sm font-medium text-teal-300">{c.call_to_action}</p></article>)}</div></div>;
}
