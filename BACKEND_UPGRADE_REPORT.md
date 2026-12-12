# Project Cortex Backend Upgrade Report

**Date:** December 11, 2026  
**Branch:** `cortex-backend` (branched from `cinematic-frontend`)

---

## 1. Stabilization Fix (Milestone A)
- **Defect:** `Row 1, step 1 — navigate` timed out after 5,000 ms on `http://127.0.0.1:3000` in `next dev` mode.
- **Root cause:** `context.routeWebSocket("**/*", s => s.close())` terminated Turbopack's HMR WebSocket (`ws://127.0.0.1:3000/_next/hmr`), and fulfilling `GET` document/chunk responses via `route.fetch()` + `route.fulfill()` triggered `ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS` on HMR, preventing React `useEffect(() => setReady(true), [])` hydration.
- **Fix (`src/lib/engine.ts`):** Allowed only `${wsOrigin}/_next/hmr` when `NODE_ENV !== "production"` and served allowlisted `GET` navigation/static assets with `route.continue()` while keeping `route.abort("blockedbyclient")` on unapproved URLs/redirects and `route.fetch({ maxRedirects: 0 })` on `POST /submit`.
- **Verification:** Verified 3 fresh student records end-to-end on `http://127.0.0.1:3000` (`status: "completed"`, `verified: 3, skipped: 0, failed: 0`, `2,787 ms` browser session).

## 2. Implemented Capabilities (Milestones B–I)
- **Direct Excel & JSON Support:** Added `read-excel-file` (0 npm vulnerabilities) in `src/lib/datasets.ts` supporting `.xlsx` (multi-sheet selection, empty-row filtering, date normalization, formula/macro/external-link/OLE2 `.xls` rejection), JSON arrays, CSV, transforms (`trim`, `upper`, `lower`, `date-iso`), dynamic variables (`today`, `timestamp`, `row_index`), and formula-safe CSV export.
- **Intelligent Auto-Mapping:** `src/lib/mapper.ts` combines approved mapping memory, exact/normalized/synonym similarity, and optional Nebius header reasoning without sending cell values.
- **Durable SQLite Database:** `src/lib/db.ts` + `src/lib/store.ts` use `node:sqlite` (`WAL` mode, foreign keys, `UNIQUE(portal, identity_key)` receipts, versioned migrations, automatic `.bak` creation for `intentos.json`, and `INTENTOS_STORAGE_MODE=json` rollback).
- **Observer, Healing 2.0 & Workflow Memory:** `src/lib/observer.ts`, `src/lib/healing.ts`, and `src/lib/memory.ts` add semantic fingerprints, 7-stage recovery (reusing validated recovery memory with zero AI calls), workflow revisions/diffs/restore, and independent DOM contract validation.
- **Generalized Third Portal (`/demo/facilities`) & Profiles:** Added a standard-HTML portal with zero `data-intentos-*` attributes (including a checkbox and layout-mutation distractions) plus permissioned `src/lib/profiles.ts` (external profiles disabled by default, SSRF/private-IP blocking).
- **SSE Events, NL Planner & Scheduling:** Added `/api/intentos/events` SSE stream with `Last-Event-ID` replay, `src/lib/planner.ts` (inspectable plans requiring human approval), and `src/lib/scheduler.ts`.

## 3. Baseline vs. Upgraded Verification
- **Unit tests:** Expanded from `17` to **`25 passed, 0 failed`**.
- **Integration tests:** Expanded from `10` to **`13 passed, 0 failed`** (`53.2s` / `1.0m`), adding 20-row XLSX student+inventory verification, generalized `/demo/facilities` + recovery memory reuse, NL planner, and SSE.
- **Live Nebius suite:** **`2 passed, 2 skipped`** (`students`: `9,105 ms` changed-layout 10 rows / `5` repairs; `inventory`: `11,206 ms` changed-layout 10 rows / `6` repairs; `40` verified batch receipts + `20` duplicate skips).
