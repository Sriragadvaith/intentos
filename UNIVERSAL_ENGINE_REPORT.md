# IntentOS Universal Engine Verification Report

Branch: `cortex-backend` (from `cinematic-frontend`) · Provider: Nebius Token Factory (`reflection/beam`)

## 1. Universal Engine Architecture

IntentOS operates as one industry-independent core pipeline across all seven local demonstration environments (`students`, `inventory`, `facilities`, `ecommerce`, `pharmacy`, `logistics`, `hr`):

- **Schema & Portal Registry (`src/lib/portals.ts`, `src/lib/workflow.ts`, `src/lib/templates.ts`):** Generalized field types (`text`, `email`, `number`, `currency`, `date`, `select`, `textarea`, `checkbox`) validated via `buildRecordValidator(fields, primaryKey)` and `universalWorkflowSchema` (9 reusable starter templates across 7 industries). Generalized portals (`facilities`, `ecommerce`, `pharmacy`, `logistics`, `hr`) omit `data-intentos-*` attributes and execute using standard HTML labels, names, roles, and semantic fingerprints.
- **Orchestrator & Planner (`src/lib/orchestrator.ts`, `src/lib/planner.ts`):** 9-stage lifecycle (`Observe → Understand → Decompose → Plan → Validate → Execute → Verify → Recover → Remember`) with dynamic multi-industry keyword scoring plus Nebius structured reasoning (`reflection/beam`) validated with Zod.
- **Direct Spreadsheet Ingestion & Mapping (`src/lib/datasets.ts`, `src/lib/mapper.ts`):** Supports `.xlsx` (multi-sheet selection, date normalization, formula/macro and legacy `.xls` rejection), `.csv`, and `.json`, paired with hybrid deterministic + semantic + Nebius column mapping and approved-mapping reuse.
- **Durable SQLite Storage & Execution (`src/lib/db.ts`, `src/lib/store.ts`, `src/lib/runs.ts`, `src/lib/engine.ts`):** Uses `node:sqlite` (schema v2) with transactional duplicate prevention, per-row checkpoints, `queued` sequential execution, `interrupted` crash recovery, and Self-Healing 2.0 (`src/lib/healing.ts`).

## 2. Seven-Portal Live Verification Results (`npm.cmd run test:universal`)

Executed in isolated test storage (`INTENTOS_TEST_DATA_DIR=.test-data/universal-db`, evidence in `.test-data/universal-7portals/`):

| Portal | Industry | Recording (ms) | Nebius Gen (ms) | Original 10 Rows (ms) | Changed 10 Rows (ms) | Replay Skip (ms) | Verified Receipts | Controls Repaired | Duplicates Skipped |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `students` | Education | 1,123 | 2,082 | 4,156 | 11,319 | 1,066 | 20 | 5 | 10 |
| `inventory` | Warehouse & Retail | 1,486 | 1,512 | 4,125 | 13,363 | 1,038 | 20 | 6 | 10 |
| `facilities` | Enterprise Operations | 1,172 | 1,900 | 5,161 | 5,181 | 1,052 | 20 | 6 | 10 |
| `ecommerce` | E-commerce | 1,318 | 1,276 | 7,235 | 5,184 | 1,077 | 20 | 7 | 10 |
| `pharmacy` | Pharmacy Administration | 1,671 | 1,294 | 5,206 | 5,217 | 1,100 | 20 | 6 | 10 |
| `logistics` | Logistics | 1,329 | 1,601 | 4,192 | 4,197 | 1,085 | 20 | 5 | 10 |
| `hr` | Human Resources | 1,505 | 1,131 | 5,225 | 5,240 | 1,075 | 20 | 6 | 10 |
| **Total** | **7 Industries** | **9,604** | **10,796** | **35,300** | **49,701** | **7,493** | **140** | **41** | **70** |

### Representative Sample Receipt & Recovery Evidence

- `students`: Original `188ae597-5606-4396-bd6e-11e555f0bb19`, Changed `082bdfab-1481-4e71-a660-02927e3e22e1`, first repaired step 2 confidence `0.85` (`repaired`).
- `inventory`: Original `e8cd8099-8968-4e22-96d1-33d584f3624b`, Changed `7fe19e7d-8077-4200-aa48-bcfb433a2a6d`, first repaired step 2 confidence `0.95` (`repaired`).
- `facilities`: Original `06680f60-c3a7-4d12-bd5b-37cf9a1056d1`, Changed `1ba69817-50c6-4221-8d30-21ac4e8817c4`, first repaired step 2 confidence `0.99` (`repaired`).
- `ecommerce`: Original `591f92e2-1e7f-43a2-ba5d-8adb1dde58f8`, Changed `7859a3e2-1b5d-4046-9000-9e07d7fd078b`, first repaired step 2 confidence `0.99` (`repaired`).
- `pharmacy`: Original `ff7763eb-d7e6-4920-82cf-f1f7a809d776`, Changed `de69220a-330b-44fa-853f-b87f3482a7aa`, first repaired step 2 confidence `0.99` (`repaired`).
- `logistics`: Original `89f7b081-3425-42d9-86da-84d63b7ee920`, Changed `5883557b-629f-4e26-95e2-684f25b53f54`, first repaired step 2 confidence `0.99` (`repaired`).
- `hr`: Original `7dc7078b-4107-4e88-b8a5-ef2ac44e7456`, Changed `450f2b5d-0815-4a87-9620-a7cb48c5ee9c`, first repaired step 2 confidence `0.99` (`repaired`).

*(Note: During Chrome MV3 recording automation in Playwright, `<select>` fields require trusted keyboard events (`focus` + `press`) and `<input type="date">` fields require trusted key entry so `extension/content.js`'s `event.isTrusted` security guard captures user actions cleanly without weakening anti-spoofing checks.)*

## 3. Complete Test Gate Summary

- `npm.cmd run typecheck`: Passed (`0` TypeScript errors).
- `npm.cmd run build`: Passed (`next build`, Next.js 16.5.1 Turbopack).
- `npm.cmd test`: **28 passed, 0 failed** across `tests/unit/*.test.ts`.
- `npm.cmd run check:nebius` & `npm.cmd run check:models`: Passed against `reflection/beam` (model catalog `634 ms`, native JSON schema `532 ms`, IntentOS Zod check `485 ms`).
- `npm.cmd run test:integration`: **14 passed, 0 failed** (including X-Frame-Options/CSP/nosniff/no-referrer headers, 320px–1440px responsive checks, all 7 industry portal cards and 14 downloadable sample CSV/XLSX files).
- `npm.cmd run test:live`: **2 passed, 2 skipped** (default run skips redundant recovery probes when main flows already recovered).
- Standalone probes (`npx.cmd playwright test --config=playwright.live.config.ts -g "independent live"` in fresh DB): **2 passed, 0 failed** (`students` `10.7 s`, `inventory` `10.2 s`).
- `npm.cmd run test:universal`: **7 passed, 0 failed** (`140` verified receipts, `41` repaired controls, `70` duplicates skipped).

## 4. Security Boundaries & Known Limitations

- Loopback allowlist (`127.0.0.1` / `DEMO_ORIGIN`) remains enforced; external website execution stays disabled by default (`externalEnabled: false` in `src/lib/profiles.ts`).
- `NEBIUS_API_KEY` remains server-side only (`.env.local` is untracked by Git and excluded from client bundles and API outputs). Owner confirmation of revoking any previously exposed historical key remains pending human confirmation.
- Local API routes have no multi-user authentication layer and store local workspace artifacts in SQLite/JSON under `.data/`; do not deploy publicly on the open internet without adding authentication and tenant isolation.
- Smart schedules require the local Node/Next runner to stay active.
- Pharmacy portal workflows are strictly restricted to administrative batch/stock tracking (`disclaimer` enforced); no clinical, prescribing, or dispensing automation is supported.

## 5. Startup & Demo Instructions

```powershell
npm.cmd ci
npx.cmd --no-install playwright install chromium
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm.cmd run dev
```

Open `http://127.0.0.1:3000`, explore the 7 connected industry worlds (`#industries` or `/demos`), download any `.xlsx`/`.csv` sample under `/samples/<portal>.xlsx`, generate or load a starter template in Command Center (`/dashboard`), review submissions, approve execution, toggle **Change portal layout** inside any `/demo/<portal>`, and inspect live receipts and self-healing decisions.
