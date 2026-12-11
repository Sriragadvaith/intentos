# IntentOS API Contracts

All endpoints enforce loopback host/origin validation (`src/lib/http.ts`) and return sanitized errors without leaking credentials or untrusted excerpts.

## 1. `GET /api/intentos`
Returns the full workspace snapshot (`Cache-Control: no-store`):
- `recordings`, `workflows`, `runs`, `nebius: { configured, placeholder, model }`
- `datasets` (recent SQLite-persisted dataset metadata & preview rows)
- `profiles` (permissioned website profiles)
- `recoveryMemory` (validated recovery decisions)
- `schedules` (active/completed/cancelled schedules)
- `auditEvents` (recent 30 audit log entries)
- `db` (`{ engine, schemaVersion, path, counts }`)
- `orchestrator` (`{ lifecycle, actionRegistry, aiMetrics }`)

## 2. `POST /api/intentos`
Requires `Origin === DEMO_ORIGIN` and `Content-Type: application/json` (max `3,200,000` bytes). Supported `operation` values:

| Operation | Input | Response |
| --- | --- | --- |
| `import-recording` | `{ recording }` | `201` saved `Recording` |
| `parse-csv` | `{ csv }` | `200` `{ columns, rowCount }` |
| `parse-dataset` | `{ filename, csv?, base64?, sheet? }` | `201` `ParsedDataset & { id, safeCsv }` |
| `validate-dataset` | `{ workflowId, datasetId }` | `200` `{ validCount, invalidRows, duplicates, safeCsv }` |
| `auto-map` | `{ portal, columns, workflowId? }` | `200` `AutoMappingResult` |
| `generate` | `{ recordingId, columns }` | `201` `Workflow` (strict `workflowSchema`) |
| `demo-workflow` | `{ portal }` | `201` `Workflow` |
| `save-mapping` | `{ workflowId, mappings, columns? }` | `200` updated `Workflow` (creates revision & saves mapping memory) |
| `workflow-versions` | `{ workflowId }` | `200` `{ versions }` |
| `compare-versions` | `{ workflowId, fromRevision, toRevision }` | `200` diff object |
| `restore-version` | `{ workflowId, revision }` | `200` restored `Workflow` |
| `plan-nl` | `{ instruction, columns?, saveWorkflow? }` | `200` `NaturalLanguagePlan` |
| `register-profile` | `{ name, origin, allowedPaths, userConsent, ... }` | `201` `WebsiteProfile` |
| `create-schedule` | `{ workflowId, datasetId?, name, scheduleType, approved, ... }` | `201` `ScheduleRecord` |
| `cancel-schedule` | `{ id }` | `200` `ScheduleRecord` |
| `tick-schedules` | `{}` | `200` `{ executed, paused }` |
| `backup-db` | `{}` | `200` `{ ok: true, filename }` |
| `check-nebius` | `{}` | `200` `{ status: "ok", model }` |
| `prepare-run` | `{ workflowId, csv?, datasetId? }` | `201` `{ id, title, total, rows, expiresAt }` |
| `approve-run` | `{ id, approved: true }` | `202` `RunView` |
| `resume-run` | `{ id, approved: true, replacementId? }` | `202` `RunView` |
| `cancel-run` | `{ id }` | `200` `{ cancelled: true }` |

## 3. `GET /api/intentos/events`
Server-Sent Events (`text/event-stream`) streaming live `CortexEvent` frames with monotonic `id:` sequence numbers. Supports `Last-Event-ID` header or `?since=<seq>` query parameter for missed-event recovery.

## 4. `POST /api/demo/[portal]/[operation]`
- `variant`: `{ variant: "original" | "changed" }`
- `submit`: portal-specific validated fields; automated requests carry single-use `x-intentos-approval` token (`src/lib/approval.ts`).
