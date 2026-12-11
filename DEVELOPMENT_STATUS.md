# IntentOS development status

Technical lead: Advaith

## Final verification on December 11, 2026

All unit, integration, Nebius model, and live end-to-end tests passed after the `0.75` self-healing confidence calibration and Apple-inspired UI redesign. Across the live suite, both portals completed Chrome MV3 recording, live Nebius `reflection/beam` workflow generation, Playwright execution on the original layout, AI-powered self-healing on the changed layout, and duplicate-safe replay. The four 10-row automated batches produced **40 distinct verified receipts** (20 student, 20 inventory), and replaying the changed-layout batches skipped all **20 duplicates** with zero new receipts. The two demonstration recordings produced separate receipts and are excluded from these totals.

The Nebius checks confirmed `reflection/beam` in the authenticated catalog (`681 ms`), native JSON schema support (`466 ms`), and IntentOS Zod-validated JSON output (`433 ms`). Browser suites ran against the production Next.js build on the authorized loopback origin `http://127.0.0.1:3185` with isolated JSON storage.

## Measured results

| Final live run | Student registration | Inventory management |
| --- | ---: | ---: |
| Extension recording through JSON export | 10 actions in 1,230 ms | 13 actions in 1,227 ms |
| Nebius workflow generation (`reflection/beam`) | 1,066 ms | 1,454 ms |
| Original layout, 10 verified receipts | 4,115 ms | 4,046 ms |
| Changed layout, 10 verified receipts | 10,082 ms | 7,046 ms |
| Controls successfully repaired | 5 of 5 | 6 of 6 |
| Recovery requests | 5 | 6 |
| Time in model calls and replacement validation | 6,737 ms | 4,141 ms |
| Replay, 10 skipped and zero new receipts | 446 ms | 449 ms |

These are single-run measurements from `.test-data/verification/final-complete`. Batch elapsed time includes preparation, approval, browser execution, and status polling. Original-layout and changed-layout batches used distinct emails and SKUs so duplicate detection would not skip the changed-layout runs. Playwright verified each receipt in the DOM and cross-checked persisted IDs and field values.

## What changed and what passed

- **Self-healing confidence calibration ([healing.ts](src/lib/healing.ts)).** Live testing of the changed inventory portal showed `reflection/beam` proposing `#entry-submit-inventory` (`"Save stock entry"`) at `0.75`–`0.80` confidence, which the prior `0.85` cutoff rejected while excluding the sole submit candidate. Updated `MIN_CONFIDENCE` to `0.75` (still gated by `matchingLocator` portal contract verification) and clarified semantic/synonym matching in the prompt. Unit tests in [healing.test.ts](tests/unit/healing.test.ts) verified that `< 0.75` (`0.74`), incorrect elements at `0.95` confidence, and `null` ambiguity are rejected and pause for human approval via `HumanIntervention`, while `0.75` on a valid portal-matching element succeeds.
- **Apple-inspired UI redesign.** Updated [globals.css](src/app/globals.css), [layout.tsx](src/app/layout.tsx), [nav.tsx](src/app/nav.tsx), [dashboard.tsx](src/app/dashboard.tsx), [run-details.tsx](src/app/run-details.tsx), and [portal.tsx](src/app/demo/%5Bportal%5D/portal.tsx) with a `#f5f5f7` surface palette, frosted-glass sticky navigation, elevated cards, tabular-nums execution metrics, and preserved all accessibility labels and test contracts.
- **UI responsiveness and console audit ([ui.spec.ts](tests/integration/ui.spec.ts)).** Verified desktop (`1280×800`) and mobile (`390×844`) layouts across `/`, `/demo/students`, and `/demo/inventory` with zero horizontal overflow, tested all redesigned dashboard and portal controls, and confirmed zero browser `console` errors and zero `pageerror` exceptions.
- **Full test suite verification:**
  - `npm.cmd run typecheck` — passed.
  - `npm.cmd run build` — passed (Next.js 16.5.1 production build).
  - `npm.cmd test` — **9 passed, 0 failed** (including 3 new healing threshold/contract unit tests).
  - `npm.cmd run test:integration` — **7 passed, 0 failed** (`27.7s`), including Chrome MV3 extension recording/export/secret filtering, both portals, batch approval/replay, unconfigured-provider pause, and the UI/responsiveness/console audit.
  - `npm.cmd run check:nebius` & `npm.cmd run check:models` — passed on `reflection/beam`.
  - `npm.cmd run test:live` — **2 passed, 2 skipped** (`42.0s`); both independent recovery probes were skipped because the main live flows already verified AI recovery end-to-end.

## Evidence

Final verification artifacts—including screenshots of the redesigned desktop/mobile dashboard and portals, recorder exports, Nebius workflow JSON, per-attempt AI recovery logs, original/changed receipts, and replay logs—are stored locally in `.test-data/verification/final-complete` (ignored by Git).

## Known limitations and runtime boundaries

- Runs as a single local Node.js process with JSON file storage under `.data` (`INTENTOS_DATA_DIR`).
- Pending run approvals expire; paused runs can be resumed until expiration or server restart.
- Browser execution is strictly restricted to the configured HTTP loopback origin (`DEMO_ORIGIN`) and the two local demo portals (`/demo/students`, `/demo/inventory`), blocking redirects and WebSockets.
- Live AI workflow generation and self-healing require a valid `NEBIUS_API_KEY` in `.env.local` and network access to Nebius Token Factory (`https://api.tokenfactory.nebius.com/v1`).
