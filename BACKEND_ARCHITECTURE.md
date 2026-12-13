# IntentOS 2.0 · Project Cortex Backend Architecture

**Branch:** `cortex-backend`  
**Runtime:** Node.js (`>=22.13.0`, verified on `v24.22.1`) + Next.js `16.5.1` + SQLite (`node:sqlite`) + Playwright (`1.66.0`) + Nebius Token Factory (`reflection/beam`).

---

## 1. Agentic Decision Cycle

`src/lib/orchestrator.ts` coordinates the centralized lifecycle:

1. **Observe** — `extension/content.js` & `src/lib/observer.ts` capture sanitized DOM targets (`tag`, `type`, `role`, `accessibleName`, `visibleLabel`, `placeholder`, `nameAttr`, `relativeOrder`) and reject sensitive fields (`hasSecretDescriptor`, `looksLikeSecret`).
2. **Understand** — `src/lib/nebius.ts` + `src/lib/planner.ts` infer task intent using Zod-validated structured JSON (`reflection/beam`).
3. **Plan** — `src/lib/orchestrator.ts` & `src/lib/mapper.ts` construct a strictly typed action plan + hybrid column mappings (`memory` → `exact` → `normalized` → `semantic` → `nebius`).
4. **Validate** — `workflowSchema` (`src/lib/workflow.ts`) and `validateRows` (`src/lib/datasets.ts`) enforce action registry constraints, portal contracts, and dataset types before preview.
5. **Execute** — `src/lib/runs.ts` & `src/lib/engine.ts` run one isolated Chromium worker with single-use submission permits (`src/lib/approval.ts`) and real-time SSE telemetry (`src/lib/events.ts`).
6. **Verify** — `engine.ts` confirms UI `[role="status"][data-receipt]` AND queries SQLite `verification_receipts` (`src/lib/receipts.ts`).
7. **Recover** — `src/lib/healing.ts` executes the 7-stage Self-Healing 2.0 cascade, validating every candidate independently before acting.
8. **Learn** — `src/lib/memory.ts` persists approved column mappings, workflow revisions, and validated recovery decisions in SQLite for zero-AI reuse on future runs.

---

## 2. Module Map

| Module | Responsibility | Status |
| --- | --- | --- |
| `src/lib/db.ts`, `src/lib/store.ts` | Durable SQLite persistence (`node:sqlite`), migrations, JSON backup & mirror | Verified |
| `src/lib/datasets.ts`, `src/lib/csv.ts` | Direct CSV, `.xlsx` (`read-excel-file`), and JSON ingestion, transforms, safe CSV export | Verified |
| `src/lib/mapper.ts` | Hybrid 5-tier automatic column mapper with ambiguity/missing reporting | Verified |
| `src/lib/observer.ts` | Sanitized DOM observation & semantic element fingerprinting | Verified |
| `src/lib/healing.ts` | Self-Healing 2.0 layered recovery + independent validation | Verified |
| `src/lib/memory.ts` | Workflow versioning, diff/restore, mapping memory, recovery memory | Verified |
| `src/lib/orchestrator.ts`, `src/lib/planner.ts` | Central lifecycle orchestrator, action registry, NL plan builder | Verified |
| `src/lib/profiles.ts` | Permissioned Website Profiles + SSRF/DNS-rebinding guards | Experimental (external disabled by default) |
| `src/lib/events.ts`, `src/app/api/intentos/events/route.ts` | Real-time SSE event stream with `Last-Event-ID` replay + polling fallback | Verified |
| `src/lib/scheduler.ts` | One-time & recurring SQLite job scheduling (requires active local runner) | Verified (unit/API) |
| Visual screenshot analysis (Healing Stage 6) | Multimodal screenshot recovery | Proposed / unavailable on text-only `reflection/beam` |
