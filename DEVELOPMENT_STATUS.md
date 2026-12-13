# IntentOS development status

Technical lead: Advaith · Branch: `nexus-infinity`

## Public showcase preparation · 13 December 2026

The `intentos` Vercel project uses Standard Protection, so generated and preview URLs require Vercel authentication while its production domain can remain public. IntentOS now has a Vercel showcase mode: cinematic pages, explanations, documentation, sample downloads and seven portal layouts remain interactive; submission, automation APIs, SQLite access, Chronos startup and Playwright execution are disabled. The local runner is unchanged when showcase mode is off. Source upload exclusions are listed in `.vercelignore`.

Fresh verification: TypeScript passed; **36/36 unit tests** passed; both local and showcase Next.js production builds passed; the dedicated public Chromium test passed **1/1 in 14.3 seconds** and checked seven read-only portals, playback, blocked APIs, desktop/mobile layout, console errors and absence of a created data directory. The full local Chromium integration suite passed **23/23 in 6.3 minutes**, including Chronos restart persistence, real local submissions and the existing extension. The anonymous production deployment still requires verification after publishing. Google Forms bulk automation remains unverified and unavailable in the public showcase.

Production release follow-up: Vercel deployed the showcase to `https://intentos-five.vercel.app/` with Standard Protection. An anonymous Chromium session loaded the home page and mobile documentation at HTTP 200, used the illustrative playback controls, switched all seven portal layouts, confirmed each public submit button was disabled, and observed HTTP 503 from the private API routes with zero browser console errors. The generated deployment URL redirected anonymous traffic to Vercel authentication while the production domain returned HTTP 200. A screenshot review found low contrast in the portal notice; the style correction is included in this release.

## Project Chronos (`nexus-infinity`) Final Verification

All Project Chronos persistent automation capabilities (`src/lib/chronos.ts`, `src/lib/folder-watcher.ts`, `src/lib/reports.ts`, `src/lib/scheduler.ts`, `src/instrumentation.ts`, `src/components/chronos/automations-view.tsx`, `/automations`, SQLite schema v3) passed clean release verification:

- **`npm.cmd run typecheck` (`tsc --noEmit`)**: Passed (`0` errors).
- **`npm.cmd test`**: **36 passed, 0 failed** (`6,833 ms`, including all 5 Chronos unit suites and directory-bypass security verification).
- **`npm.cmd run build` (`next build`)**: Passed (Next.js 16.5.1 Turbopack, zero warnings).
- **`npm.cmd run test:integration`**: **23 passed, 0 failed** (`7.1 m`), including end-to-end Pharmacy autonomous folder watch, quarantine, `create_and_update` incremental updates, changed-layout self-healing, CSV/XLSX/PDF report downloads, and true two-process OS server restart recovery.
- **`npm.cmd run check:nebius` & `check:models`**: Passed against `reflection/beam` (catalog `7,644 ms`, native JSON schema `1,278 ms`, Zod JSON `2,612 ms`).
- **`npm.cmd run test:universal`**: **7 passed, 0 failed** (`6.3 m`, evidence `.test-data/chronos-univ-ev-eb21a162`): **140 verified receipts**, **41 repaired controls**, **70 duplicate skips** across all 7 industry portals.

See [PROJECT_CHRONOS_REPORT.md](PROJECT_CHRONOS_REPORT.md), [UNIVERSAL_ENGINE_REPORT.md](UNIVERSAL_ENGINE_REPORT.md), [PROJECT_OMEGA_REPORT.md](PROJECT_OMEGA_REPORT.md), [FINAL_TEST_REPORT.md](FINAL_TEST_REPORT.md), and [SECURITY_REPORT.md](SECURITY_REPORT.md).
