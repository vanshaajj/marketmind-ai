"use client";
import { useEffect, useState } from "react";
import { decideApproval, listApprovals } from "@/lib/api";

export default function ApprovalsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  async function refresh() {
    try {
      setRows(await listApprovals());
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load approvals.");
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function decide(id: string, title: string, decision: "approved" | "rejected") {
    if (
      decision === "rejected"
      && !window.confirm(`Reject "${title}"? Its campaign draft will be permanently removed from Campaign Studio.`)
    ) return;

    setBusyId(id);
    setError("");
    try {
      await decideApproval(id, decision, "");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Approval decision failed.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="max-w-6xl space-y-6">
      <h1 className="text-2xl font-semibold text-white">Approval Center</h1>
      <p className="text-sm text-slate-400">
        Rejected items disappear from this list. Rejected campaign drafts are also removed from Campaign Studio.
      </p>
      {error && <p role="alert" className="text-rose-300">{error}</p>}
      <div className="space-y-4">
        {rows.length === 0 && (
          <p className="rounded-xl border border-slate-800 bg-navy-800 p-5 text-sm text-slate-400">
            No approvals to review.
          </p>
        )}
        {rows.map((row) => (
          <article key={row.id} className="rounded-xl bg-navy-800 border border-slate-800 p-5">
            <div className="flex justify-between gap-4">
              <div>
                <p className="text-xs text-sky-300">{row.entity_type} · {row.decision}</p>
                <h2 className="text-lg font-semibold text-white">{row.title}</h2>
                <p className="text-sm text-slate-300 mt-2">{row.recommendation}</p>
              </div>
              {row.decision === "pending" && (
                <div className="flex gap-2">
                  <button
                    onClick={() => decide(row.id, row.title, "approved")}
                    disabled={busyId === row.id}
                    className="px-3 py-2 rounded-lg bg-teal-500 text-navy-950 font-semibold disabled:opacity-50"
                  >
                    Approve
                  </button>
                  <button
                    onClick={() => decide(row.id, row.title, "rejected")}
                    disabled={busyId === row.id}
                    className="px-3 py-2 rounded-lg border border-rose-500/40 text-rose-300 disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
