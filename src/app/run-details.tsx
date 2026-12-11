"use client";

import { useState } from "react";
import type { RunView } from "@/lib/run-model";
import { downloadJson } from "./download";

const statusStyle: Record<string, string> = {
  completed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  running: "bg-blue-50 text-[#0066cc] border-blue-200",
  paused: "bg-amber-50 text-amber-900 border-amber-200",
  failed: "bg-red-50 text-[#d70015] border-red-200",
  cancelled: "bg-black/[0.04] text-[#515154] border-black/10",
};

export function RunDetails({ run, expanded, busy, dispatch }: {
  run: RunView;
  expanded: boolean;
  busy: boolean;
  dispatch: (operation: string, payload: object) => void;
}) {
  const [replacementId, setReplacementId] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const intervention = run.intervention;
  const processed = run.verified + run.skipped + run.failed;
  const badge = statusStyle[run.status] ?? "bg-black/[0.04] text-[#515154] border-black/10";

  return (
    <details className="panel" open={expanded}>
      <summary className="cursor-pointer list-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <strong className="text-base font-semibold text-[#1d1d1f]">{run.title}</strong>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge}`}>
              {run.status}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium tabular-nums text-[#515154]">
            <span>{run.verified} verified</span>
            <span>·</span>
            <span>{run.skipped} skipped</span>
            <span>·</span>
            <span>{run.failed} failed</span>
          </div>
        </div>
        <div className="mt-1.5 text-xs tabular-nums text-[#86868b]">
          {processed} of {run.total} processed · {new Date(run.createdAt).toLocaleString()}
        </div>
      </summary>

      <progress
        className="block h-2 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-[#f5f5f7] [&::-webkit-progress-value]:bg-[#0071e3] [&::-moz-progress-bar]:bg-[#0071e3]"
        value={processed}
        max={run.total}
        aria-label="Rows processed"
      />

      {intervention && (
        <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4">
          <h3 className="text-sm font-semibold text-amber-950">Operator action required</h3>
          <p className="text-sm text-amber-900">
            Row {intervention.row}, step {intervention.step} · {intervention.target}. {intervention.reason}
          </p>
          {intervention.candidates.length > 0 && (
            <label className="space-y-1.5">
              <span>Replacement control</span>
              <select className="w-full sm:w-auto sm:ml-2" value={replacementId} onChange={(event) => setReplacementId(event.target.value)}>
                <option value="">Retry after fixing the layout</option>
                {intervention.candidates.map((item) => (
                  <option key={item.id} value={item.id}>{item.name} · #{item.id}</option>
                ))}
              </select>
            </label>
          )}
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-amber-950">
            <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
            I approve resuming these submissions.
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              disabled={busy || !confirmed}
              onClick={() => {
                dispatch("resume-run", { id: run.id, approved: true, replacementId: replacementId || undefined });
                setConfirmed(false);
                setReplacementId("");
              }}
            >
              Approve and resume
            </button>
            <button className="secondary" disabled={busy} onClick={() => dispatch("cancel-run", { id: run.id })}>
              Cancel run
            </button>
          </div>
        </div>
      )}

      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">Execution log</h3>
        <ol className="max-h-72 space-y-1 overflow-auto rounded-xl border border-black/[0.06] bg-[#f5f5f7] p-3 font-mono text-xs text-[#1d1d1f]">
          {run.logs.slice(-60).map((entry, index) => (
            <li key={index} className="leading-relaxed">
              <time className="text-[#86868b]" dateTime={entry.at}>{new Date(entry.at).toLocaleTimeString()}</time> · {entry.message}
            </li>
          ))}
        </ol>
      </div>

      {run.recoveries.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">Recovery decisions</h3>
          <ul className="space-y-1.5 text-xs">
            {run.recoveries.map((entry, index) => (
              <li key={index} className="rounded-xl border border-black/[0.06] bg-white px-3.5 py-2.5 text-[#1d1d1f]">
                Row {entry.row}, step {entry.step} · <strong>{entry.target}</strong> · {entry.result}
                {entry.attempt > 0 && ` · attempt ${entry.attempt}`}
                {entry.model && ` · ${entry.model}`}
                {entry.elapsedMs !== undefined && ` · ${entry.elapsedMs} ms`}
                {entry.confidence !== undefined && ` · confidence ${Math.round(entry.confidence * 100)}%`}
                {" · "}{entry.detail}{entry.replacement && ` #${entry.replacement}`}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <button className="secondary" onClick={() => downloadJson(`intentos-run-${run.id}.json`, run)}>
          Export run log
        </button>
      </div>
    </details>
  );
}
