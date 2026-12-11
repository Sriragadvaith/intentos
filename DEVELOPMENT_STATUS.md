# IntentOS development status

Technical lead: Advaith

## Live verification on December 11, 2026

Both workflows passed from Chrome recording through live Nebius generation, Playwright execution, layout changes, selector recovery and duplicate replay. The four 10-row batches produced **40 distinct automated receipts**. Replaying the changed-layout batches skipped all 20 duplicates. The two recording demonstrations had separate receipts and are excluded from these totals.

The development server at `http://127.0.0.1:3000` returned HTTP 200 for a validated Beam completion. Browser suites used a production build on the authorized loopback origin `http://127.0.0.1:3185` with isolated JSON storage. The tests recorded synthetic submissions and granted approval for each test batch.

## Measured results

| Final live run | Student registration | Inventory management |
| --- | ---: | ---: |
| Extension recording through JSON export | 10 actions in 738 ms | 13 actions in 876 ms |
| Nebius workflow generation | 3,028 ms | 3,397 ms |
| Original layout, 10 verified receipts | 4,073 ms | 4,071 ms |
| Changed layout, 10 verified receipts | 32,514 ms | 12,236 ms |
| Controls successfully repaired | 5 of 5 | 6 of 6 |
| Recovery requests, including rejected suggestions | 6 | 6 |
| Time in model calls and replacement validation | 28,561 ms | 7,756 ms |
| Replay, 10 skipped and zero new receipts | 464 ms | 457 ms |

These are single-run measurements. Batch elapsed time includes preparation, approval, browser execution and status polling. The original-layout batches used different email addresses and SKUs so that duplicate detection would allow the changed layouts to be exercised. Playwright verified each receipt in the DOM and cross-checked the persisted identifier and field values. A separate audit matched the replay IDs to the existing receipts. [Performance metrics](.test-data/verification/final/metrics.json)

## What changed and what passed

- **Authentication and model access.** The initial credential returned HTTP 401. After the local credential was updated, the previous model returned HTTP 404. I selected `reflection/beam` in the ignored `.env.local` file. The authenticated catalog listed Beam, and the native schema check and Zod-validated completion passed. [Model checks](.test-data/verification/final/model-checks.json)
- **Recorder and generator.** Chromium loaded the unpacked MV3 extension and exported navigation, clicks, text inputs and selections for each portal. The first live mapping proposals failed validation. The generator now constructs a strict JSON schema from the recorded input names and allowed CSV headers. Both subsequent workflows passed Zod validation. The student term and inventory warehouse remained static. [Student workflow](.test-data/verification/final/students-generation.json) · [Inventory workflow](.test-data/verification/final/inventory-generation.json)
- **Self-healing.** The layout controls changed IDs, labels, field order and submit buttons. The tests confirmed that all recorded IDs disappeared. Live Nebius calls selected replacements from sanitized DOM candidates. The engine rejected the first student submit suggestion at 0.20 confidence and validated the second at 0.85 before clicking. Inventory controls passed on their first attempts. Both runs completed without manual replacements. [Student recovery and receipts](.test-data/verification/final/students-changed.json) · [Inventory recovery and receipts](.test-data/verification/final/inventory-changed.json)
- **Storage.** An early inventory replay stopped after seven duplicate checks. The original error log did not preserve the underlying error code. Storage now retries transient file-access errors with bounded backoff and reports filesystem error codes. A concurrent storage test, repeated inventory replay, and the full suites passed afterward.
- **Regression tests.** Production build, TypeScript check, six unit tests, and six local Chromium tests passed. Both live end-to-end tests passed. The suite skipped two fallback recovery probes because the generated workflows had already demonstrated recovery. Both probes had passed independently during diagnosis.

## Evidence

The final live run includes 16 screenshots, recorder exports, model diagnostics, workflow JSON, per-attempt recovery logs, original and changed-layout receipts, and replay logs. The evidence is local and ignored by Git. [Final evidence folder](.test-data/verification/final) · [Student recovery screenshot](.test-data/verification/final/students-recovery-dashboard.png) · [Inventory recovery screenshot](.test-data/verification/final/inventory-recovery-dashboard.png)

No outstanding blocker remains for the two requested demo flows. The runtime uses a single local Node.js process and JSON storage.
