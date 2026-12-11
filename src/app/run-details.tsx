"use client";

import { useState } from "react";
import type { RunView } from "@/lib/run-model";
import { downloadJson } from "./download";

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
  return (
    <details className="panel" open={expanded}>
      <summary className="cursor-pointer">
        <strong>{run.title}</strong> · {run.status} · {run.verified} verified, {run.skipped} skipped, {run.failed} failed
        <div className="mt-1 text-sm">{processed} of {run.total} processed · {new Date(run.createdAt).toLocaleString()}</div>
      </summary>
      <progress className="block w-full" value={processed} max={run.total} aria-label="Rows processed" />
      {intervention && <div className="space-y-2 rounded-md bg-amber-50 p-3">
        <h3 className="font-semibold">Operator action required</h3>
        <p className="text-sm">Row {intervention.row}, step {intervention.step} · {intervention.target}. {intervention.reason}</p>
        {intervention.candidates.length > 0 && <label>
          Replacement control
          <select className="ml-2" value={replacementId} onChange={(event) => setReplacementId(event.target.value)}>
            <option value="">Retry after fixing the layout</option>
            {intervention.candidates.map((item) => <option key={item.id} value={item.id}>{item.name} · #{item.id}</option>)}
          </select>
        </label>}
        <label className="flex items-center gap-2"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />I approve resuming these submissions.</label>
        <div className="flex gap-2">
          <button disabled={busy || !confirmed} onClick={() => {
            dispatch("resume-run", { id: run.id, approved: true, replacementId: replacementId || undefined });
            setConfirmed(false);
            setReplacementId("");
          }}>Approve and resume</button>
          <button className="secondary" disabled={busy} onClick={() => dispatch("cancel-run", { id: run.id })}>Cancel run</button>
        </div>
      </div>}
      <h3 className="font-semibold">Execution log</h3>
      <ol className="max-h-72 space-y-1 overflow-auto rounded-md bg-slate-50 p-2 text-sm">
        {run.logs.slice(-60).map((entry, index) => <li key={index}><time dateTime={entry.at}>{new Date(entry.at).toLocaleTimeString()}</time> · {entry.message}</li>)}
      </ol>
      {run.recoveries.length > 0 && <>
        <h3 className="font-semibold">Recovery decisions</h3>
        <ul className="text-sm">{run.recoveries.map((entry, index) => (
          <li key={index}>
            Row {entry.row}, step {entry.step} · {entry.target} · {entry.result}
            {entry.attempt > 0 && ` · attempt ${entry.attempt}`}
            {entry.model && ` · ${entry.model}`}
            {entry.elapsedMs !== undefined && ` · ${entry.elapsedMs} ms`}
            {entry.confidence !== undefined && ` · confidence ${Math.round(entry.confidence * 100)}%`}
            {" · "}{entry.detail}{entry.replacement && ` #${entry.replacement}`}
          </li>
        ))}</ul>
      </>}
      <button className="secondary" onClick={() => downloadJson(`intentos-run-${run.id}.json`, run)}>Export run log</button>
    </details>
  );
}
