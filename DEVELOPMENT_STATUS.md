# IntentOS development status

## Project Monolith branch update

The `cinematic-frontend` branch now has a dedicated Website, procedural WebGL Intent Core, responsive navigation, 15 operational routes, quality preferences and session-preserved workflow selections. The existing demo portals and automation contracts remain in place. The production build, 17 unit tests, 10 integration tests and two live Nebius workflows passed. The two separate probes skipped because the main live tests exercised recovery. See [FRONTEND_DESIGN_REPORT.md](FRONTEND_DESIGN_REPORT.md) for visual scope and remaining limitations. Current live evidence is in `.test-data/cinematic-live`. The historical results below describe the earlier main branch.

11 December 2026 · Advaith, technical lead · Kishan, research and innovation · Basheer, documentation and presentation

## Verified build

The existing dashboard, two local portals, Chrome MV3 extension and Playwright engine passed production-build verification. TypeScript and the build passed, followed by 17 unit tests, 8 local browser tests and 2 live Nebius workflows. Two redundant recovery probes skipped after the main runs verified recovery.

- `reflection/beam` passed authentication, catalog, native JSON schema and Zod checks. A stray prefix caused the initial 401. The corrected credential was verified and saved in ignored `.env.local`.
- The live suite verified 10 original and 10 changed-layout receipts per portal, 40 distinct automated receipts overall. Both demonstrations were separate. All 11 changed controls were repaired and validated. Replaying the last two batches skipped 20 duplicates and created no new receipts.
- The production fallback reused both validated workflows with the provider disabled. It began with an empty store and verified 20 separate records. This fallback demonstrates local replay and approval. New generation and automatic recovery require Token Factory.
- Dashboard, portal and recorder coverage includes narrow viewports, secret filtering, paused input, loading and error handling, approval, duplicate refusal, receipt logs and manual resume. The existing visual design and local origin restrictions remain in place.

See [final results and timings](FINAL_TEST_REPORT.md), [security review](SECURITY_REPORT.md), [jury script](DEMO_GUIDE.md) and [runtime instructions](DEPLOYMENT_GUIDE.md). Current private evidence is under `.test-data/final-review-1797001189560/final`. Earlier measurement sets remain separate.

## Changes and remaining work

The recorder now tracks trusted edits, and generation uses canonical portal metadata. Stronger credential and prompt checks, generic validation errors, safe import handling and mapping export safeguards are covered by tests. The first new error test matched the route announcer as well as the application alert. The corrected test and both browser suites passed.

**Outstanding security action** — the owner must confirm revocation of the old credential exposed in both reachable commits and review provider usage. The staged example is a placeholder. No Git history was rewritten or pushed.

This is a single-process loopback tool for synthetic data. There is no multi-user access control, encrypted storage or persistent approval queue. Keep evidence private and prepare the fallback on the presentation computer before the event. Provider latency and model decisions can vary. The timed jury script still needs a human dress rehearsal.
