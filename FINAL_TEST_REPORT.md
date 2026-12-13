# IntentOS final test report

## Public showcase and local regression · 13 December 2026

| Gate | Fresh result |
| --- | --- |
| TypeScript | Passed |
| Unit tests | 36 passed, 0 failed |
| Local Next.js build | Passed |
| Showcase Next.js build | Passed |
| Showcase browser test | 1 passed in 14.3 seconds: seven read-only portals, playback, blocked APIs, desktop/mobile, no console errors, no created data directory |
| Local Chromium integration | 23 passed, 0 failed, 6.3 minutes |

The public test uses a separate production build with `INTENTOS_PUBLIC_SHOWCASE=true`. Every tested `/api/*` route returned HTTP 503, no public portal submit button was enabled, and its layout control changed only client state. The normal build and full integration suite verified that local Chronos, recording, approvals, receipts, recovery and data processing remain operational. Local screenshots are ignored under `.test-data/public-showcase-*.png`. Anonymous production-domain verification is a separate deployment step.

The first anonymous production check on `https://intentos-five.vercel.app/` returned HTTP 200 for the home page and mobile docs, rendered all seven read-only portals, exercised the explanation playback, returned HTTP 503 for tested private APIs, and logged zero browser console errors. The generated deployment URL redirected to Vercel authentication, consistent with Standard Protection. Screenshot review exposed low contrast in one portal notice; the style correction is included in this release. Evidence is private under `.test-data/production-showcase/`.

## Project Chronos release gates (`nexus-infinity`) — 12 December 2026

| Check | Fresh result |
| --- | --- |
| TypeScript (`npm.cmd run typecheck`) | Passed (`0` errors) |
| Unit tests (`npm.cmd test`) | **36 passed, 0 failed** (`6,833 ms`) |
| Next.js production build (`npm.cmd run build`) | Passed (zero Turbopack warnings) |
| Chromium integration (`npm.cmd run test:integration`) | **23 passed, 0 failed** (`7.1 m`) |
| Nebius authentication (`check:nebius`) | Validated `reflection/beam` completion |
| Model compatibility (`check:models`) | Catalog `7,644 ms`; native JSON schema `1,278 ms`; Zod JSON `2,612 ms` |
| Seven-industry live suite (`npm.cmd run test:universal`) | **7 passed, 0 failed** (`6.3 m`): **140 verified receipts**, **41 repaired controls**, **70 duplicates skipped** (`.test-data/chronos-univ-ev-eb21a162`) |

Chronos integration coverage (`tests/integration/chronos.spec.ts`) additionally verified Chrome MV3 Pharmacy recording, `Enable Future Automation`, autonomous background folder watch & quarantine (`poison-formula.csv` quarantined; `pharmacy-delta.csv` yielding `4` verified including `1` updated quantity + `2` skipped), changed-layout healing (`pharmacy-changed.csv`), CSV/XLSX/PDF report exports, two-process OS server restart persistence (`runsCompleted >= 2` across restarts with duplicate skipping), expired approval rejection (`409`), and post-cancel execution prevention.

---

## Nexus Infinity release gates (prior baseline) — 12 December 2026

| Check | Fresh result |
| --- | --- |
| TypeScript | Passed |
| Unit tests | 31 passed, 0 failed |
| Next.js production build | Passed |
| Chromium integration | 21 passed, 0 failed, 2.7 minutes |
| Nebius authentication | Validated `reflection/beam` completion |
| Model compatibility | Catalog 640 ms; native JSON schema 436 ms; Zod JSON 447 ms |
| Seven-industry live suite | 7 passed, 0 failed, 3.2 minutes |

The seven live tests generated workflows with Nebius and asserted ten original-layout receipts, ten changed-layout receipts, ten replay skips, zero failed rows and the expected number of repaired controls for each industry. Totals: **140 verified receipts, 41 repaired controls, 70 duplicate rows skipped**. The seven industries were Education, Warehouse & Retail, Enterprise Operations, E-commerce, Pharmacy Administration, Logistics and Human Resources. The suite was run against an isolated local test server and storage. No new `INTENTOS_EVIDENCE_DIR` was supplied during this release pass, so earlier private screenshots are the available visual evidence.

The Google Forms trial is separate from these seven industry totals. One approved synthetic response reached the Google confirmation page and the form owner confirmed all five field values and a one-response count increase. A later draft recording exported navigation, four text fields and one custom radio without submitting. Google-specific workflow generation, submit capture, Playwright batch execution and five/100-row processing remain open. The current Nexus runner blocks Google execution. The release PR is for review only: the local Playwright/SQLite runtime is not compatible with the Vercel-connected production backend.

---

## Project Cortex (`cortex-backend`) verification — 11 December 2026

On 11 December 2026 the `cortex-backend` branch passed `tsc --noEmit`, `next build`, **25 unit tests**, **13 Playwright integration tests**, Nebius `check:nebius` and `check:models` checks, and **2 live Nebius workflows** (with 2 conditional recovery probes skipped after primary recovery succeeded).

| Gate | Result |
| --- | --- |
| `npm.cmd run typecheck` | Passed |
| `npm.cmd run build` | Passed (18 static/SSG + 3 dynamic API/portal routes) |
| `npm.cmd test` | **25 passed, 0 failed** (`1,863 ms`) |
| `npm.cmd run check:nebius` | Passed (`reflection/beam`) |
| `npm.cmd run check:models` | Passed (catalog `665 ms`, native JSON schema `533 ms`, Zod `695 ms`) |
| `npm.cmd run test:integration` | **13 passed, 0 failed** (`53.2s`–`1.0m`), covering `.xlsx`/`.csv`/`.json`, `/demo/facilities` generalized recovery & memory reuse, NL planner, SSE, MV3 extension, and 320px/390px/1280px UI |
| `npm.cmd run test:live` | **2 passed, 2 skipped** (`53.1s`); 40 verified batch receipts (`9,105 ms` student changed / `5,904 ms` model, `11,206 ms` inventory changed / `7,292 ms` model) + 20 duplicate skips |

---

## Cinematic frontend branch verification (historical baseline)

On 11 December 2026 the `cinematic-frontend` branch passed the production build, TypeScript, 17 unit tests, 10 integration tests and two live Nebius workflows. Two conditional recovery probes skipped after the primary runs verified recovery. The student and inventory changed-layout batches took 12,130 ms and 13,146 ms for ten records each. Generation took 1,385 ms and 1,548 ms. Both original batches completed ten verified receipts, both changed batches completed ten verified receipts, and each replay skipped ten duplicate rows. All 11 changed controls were repaired. These measurements are stored under `.test-data/cinematic-live` and differ from the earlier baseline below. The UI suite also captured the Website and new routes under `.test-data/cinematic-*.png`.

11 December 2026 · Windows · Node.js 24.22.1 · Next.js 16.5.1 · Playwright Chromium

**The reviewed production build passed local and live verification.** The two live workflows generated 40 distinct verified batch receipts. The two recordings each produced a separate demonstration receipt. Both changed-layout replays skipped all ten rows and produced zero additional receipts.

## Commands and results

| Command | Final observation |
| --- | --- |
| `npm.cmd run typecheck` | Passed, 1.65 s wall time |
| `npm.cmd run build` | Passed, 6.13 s wall time |
| `npm.cmd test` | 17 passed, zero failures or skips, 810 ms test duration |
| `npm.cmd run check:nebius` | Authenticated `reflection/beam` completion validated, 2.34 s wall time |
| `npm.cmd run check:models` | Authenticated catalog 703 ms, native strict JSON schema 455 ms, JSON plus Zod 497 ms |
| `npm.cmd run test:integration` | 8 passed, 26.1 s |
| `npm.cmd run test:live` | 2 passed, 2 conditional probes skipped, 44.9 s |

At 15:13:58 UTC on 11 December, authentication and model checks passed again. The authenticated catalog took 646 ms, native JSON schema took 810 ms, and IntentOS JSON plus Zod took 695 ms. These are later connectivity measurements; the batch timings below come from the final browser suite.

Both browser suites started the production server on `http://127.0.0.1:3185` with isolated local JSON stores. The independent recovery probes skip when the generated workflow has already completed recovery for that portal. No fallback model, template or manual replacement was used in the two live workflows. Unit tests use controlled decisions for deterministic confidence boundary checks. Those tests do not contribute to the live totals.

## Live evidence

| Final measured stage | Student registration | Inventory management |
| --- | ---: | ---: |
| MV3 start through JSON export | 8 actions, 959 ms | 10 actions, 1,349 ms |
| Nebius generation | 895 ms | 1,036 ms |
| Original layout, ten verified | 4,142 ms | 5,111 ms |
| Changed layout, ten verified | 9,240 ms | 9,147 ms |
| Repairs validated on first attempt | 5/5 | 6/6 |
| Sum of timed recovery decisions | 5,391 ms | 5,216 ms |
| Replay, ten skipped | 466 ms | 466 ms |

These are individual measurements. Batch time includes preparation, approval, browser execution and polling. Recovery time is part of the changed batch. The test checked the original controls were present before the layout switch and absent afterward. It required a logged selector failure, validated every replacement and checked exact CSV values, persisted receipt IDs, visible browser receipts and replay identity sets. The two live runs used distinct identifiers between original and changed batches.

| Student control | Confidence | ms | Inventory control | Confidence | ms |
| --- | ---: | ---: | --- | ---: | ---: |
| Full name | 0.85 | 2,043 | SKU | 0.97 | 1,028 |
| Email address | 0.95 | 481 | Product name | 0.95 | 479 |
| Program | 0.90 | 683 | Quantity | 0.92 | 1,236 |
| Academic term | 0.95 | 711 | Category | 0.95 | 741 |
| Register student | 0.85 | 1,473 | Warehouse | 0.95 | 714 |
| | | | Add inventory | 0.95 | 1,018 |

Confidence is the model’s estimate. The runner still checks the portal contract. In the preceding live rehearsal the student submit proposal scored 0.20 and was rejected. The second proposal passed at 0.90. These earlier decisions are in `.test-data/final-review-1797001189560/live/students-changed.json` and are excluded from the final totals.

## Local behavior and fallback

- Browser checks covered recording start, pause, resume, stop, export and reset, including navigation, clicks, typing, native selection events and excluded sensitive or paused values. Both forms produced actual receipts on both layouts.
- The dashboard exercised file import and export, both sample downloads, CSV removal, field mapping, save and workflow export, approval and cancellation of previews, connection check, live generation, progress, logs, recovery, operator resume and run-log export. Missing or repeated approval was rejected. No receipt appeared before required approval.
- The UI test checked desktop 1280×800 and mobile 390×844 on the dashboard and both portals, plus dashboard width 320. No horizontal page overflow or console or page errors occurred in the normal UI test. The separate error test held and then released a real CSV request to verify loading, disabled controls and recovery from invalid uploads.
- Without a provider the changed selector paused after 434 ms with zero submissions. After restoring the layout, the explicit dashboard resume verified one receipt in 1,123 ms.
- The fallback rehearsal started another production process on port 3190 with provider access disabled, two previously generated workflows and zero stored receipts. Chromium downloaded both samples and approved each ten-row batch through the dashboard. Student execution took 3,202 ms and inventory 3,199 ms from approval to observed completion. All 20 persisted IDs matched exported logs. These separate offline results are excluded from the 40 live receipts.

## Failures and remediation

1. The initial catalog and chat checks returned HTTP 401. A malformed local assignment included a stray prefix. A real completion verified the corrected value before the ignored file was updated. Both checks then passed. The exposed historical credential is different and still requires [owner confirmation of revocation](SECURITY_REPORT.md).
2. Submit-time form scanning could capture edits made during a pause. The recorder now requires trusted edits and clears pending edits on start or resume. Native keyboard selection exercises this path in Chromium.
3. Invalid CSV replacements could leave old data selected, malformed JSON could reveal excerpts, and export could omit unsaved mapping changes. The dashboard now clears stale selection, reports a safe error and requires saving changed mappings before export.
4. The new error-state test initially selected the dashboard alert and Next.js route announcer together. It now targets the nonempty alert. The full integration suite passed twice afterward.

## Evidence directory

The final credential scan found neither known key in 60 indexed files, 63 non-ignored working files, 14 static build assets or 66 evidence files. Both reachable commits contain the historical key in the old example file. The fallback preparation command also refused an existing workspace and a directory without live workflow evidence.

`.test-data/final-review-1797001189560/final` contains 45 PNG screenshots and 21 JSON files kept outside Git. `metrics.json` summarizes the final run. The `live` folder contains the capture and recording JSON, provider checks, generated workflows, mapping screenshots, changed forms, recovery dashboards and original, changed and replay logs with receipts. `local` holds UI and pause evidence. `fallback` contains offline screenshots, exported logs and timings.

Run the [deployment checks](DEPLOYMENT_GUIDE.md) for fresh evidence. Timings depend on the host and provider. The verified target is a single-operator local demonstration.
