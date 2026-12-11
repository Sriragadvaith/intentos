# IntentOS development status

Technical lead: Advaith · Branch: `cortex-backend` (from `cinematic-frontend`)

## Project Cortex verification on December 11, 2026

All stabilization, data intelligence, SQLite persistence, generalized portal, SSE, natural language planner, security, integration, and live Nebius suites passed after the final `0.75`-calibrated healing and UI integration updates.

### Measured live results (`.test-data/cortex-final-live-2`)

| Final live run | Student registration | Inventory management |
| --- | ---: | ---: |
| Extension recording through JSON export | 8 actions in 1,431 ms | 10 actions in 1,559 ms |
| Nebius workflow generation (`reflection/beam`) | 1,661 ms | 1,952 ms |
| Original layout, 10 verified receipts | 4,132 ms | 4,063 ms |
| Changed layout, 10 verified receipts | 9,105 ms | 11,206 ms |
| Controls successfully repaired | 5 of 5 | 6 of 6 |
| Time in model calls and replacement validation | 5,904 ms | 7,292 ms |
| Replay, 10 skipped and zero new receipts | 1,050 ms | 1,050 ms |

### Additional verified Cortex capabilities
- **Dev-mode stabilization:** Fixed `Row 1, step 1 — navigate` failure in `next dev` (`src/lib/engine.ts`) and verified 3 fresh student submission receipts on `http://127.0.0.1:3000` (`2,787 ms` browser session).
- **Direct Excel & JSON datasets:** Verified 10-row `.xlsx` student and 10-row `.xlsx` inventory uploads (`20` distinct receipts) with multi-sheet selection, date normalization, formula/macro/OLE2 `.xls` rejection, and safe CSV export (`src/lib/datasets.ts`).
- **Generalized third portal (`/demo/facilities`):** Verified end-to-end without `data-intentos-*` attributes on original and changed layouts (with misleading `"Clear draft"` button), followed by zero-AI recovery-memory reuse (`strategy: "recovery-memory"`).
- **Full quality gates:** `typecheck` passed, `next build` passed, `npm.cmd test` **25 passed, 0 failed**, `check:nebius` & `check:models` passed (`665 ms` catalog, `533 ms` native JSON schema, `695 ms` Zod validation), `test:integration` **13 passed, 0 failed**, and `test:live` **2 passed, 2 skipped**.

See [BACKEND_UPGRADE_REPORT.md](BACKEND_UPGRADE_REPORT.md), [FINAL_TEST_REPORT.md](FINAL_TEST_REPORT.md), and [SECURITY_REPORT.md](SECURITY_REPORT.md).
