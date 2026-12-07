import Link from "next/link";
import { ArrowRight, Layers } from "lucide-react";

interface MilestonePlaceholderProps {
  title: string;
  subtitle: string;
  milestone: string;
  plannedCapabilities: string[];
  guardrailNote: string;
}

export function MilestonePlaceholder({
  title,
  subtitle,
  milestone,
  plannedCapabilities,
  guardrailNote,
}: MilestonePlaceholderProps) {
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-sky-500/15 text-sky-300 border border-sky-400/25 mb-2">
            <Layers className="h-3.5 w-3.5" />
            {milestone}
          </span>
          <h1 className="text-2xl font-semibold text-white">{title}</h1>
          <p className="text-sm text-slate-400 mt-1">{subtitle}</p>
        </div>

        <Link
          href="/"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-navy-700 hover:bg-navy-600 text-sm font-medium text-slate-100 border border-slate-700 transition-colors"
        >
          Back to Dashboard
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="rounded-xl bg-navy-800 border border-slate-800 p-6 space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
          Database &amp; API Foundation Ready — Next Planned Capabilities
        </h2>
        <ul className="space-y-2.5 text-sm text-slate-300">
          {plannedCapabilities.map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <span className="h-1.5 w-1.5 rounded-full bg-teal-400 mt-2 shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-xl bg-navy-800/60 border border-teal-500/25 p-5 text-sm text-slate-300">
        <span className="font-semibold text-teal-300">Responsible AI Guardrail: </span>
        {guardrailNote}
      </div>
    </div>
  );
}
