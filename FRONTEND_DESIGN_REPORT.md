# IntentOS · Project Monolith frontend

## Omega Phase II

The reusable [feature explorer](src/components/omega/feature-explorer.tsx) adds a physical console and technical pathway explanation to Execution, Self-Healing and Docs. Play, pause, replay, forward and backward controls change only the explanatory sequence. The command example is labeled conceptual because there is no connected free-form command prompt in this checkout. Execution and healing display current run counts from the local API when available. The underlying forms, logs and documentation remain accessible. The written Phase II brief was available, but the two referenced videos were not attached for direct visual comparison.

11 December 2026 · Branch `cinematic-frontend`

## Design and architecture

The Website at `/` now introduces IntentOS through a dark architectural composition. The palette uses obsidian, graphite, platinum, warm ivory and muted sage. Large editorial type, restrained lighting and procedural geometry carry the visual hierarchy. A separate route at `/dashboard` retains the working operational controls. The two controlled portals remain compatible with the recorder and automation runner.

The Intent Core is a procedural Three.js sculpture with an icosahedral nucleus, optical material, four metallic orbital rings and twelve fragments. It renders through a client component, caps pixel ratio, pauses when offscreen or when the tab is hidden, and disposes geometry and materials on unmount. A CSS sculpture remains visible when WebGL is unavailable. Pointer movement changes its position slightly. Scroll linked CSS motion adds depth to the story chapters where supported. Reduced motion and the lightweight preference disable the WebGL loop.

The Website contains an opening hero, six explanatory chapters, applications, team and final launch. The six chapters explain intention, observation, understanding, execution, adaptation and verification. The ASCII fields are generated from restrained glyph patterns and remain decorative. The verification chapter labels its 40 receipts, 11 repairs and 20 duplicate skips as historical controlled results.

## Routes

The shared shell links to the Website, Command Center, Recorder, Workflow Studio, Execution Center, Self-Healing Lab, Demo Portals and documentation. All requested public routes exist. The operational pages share the established API and scoped controls, with distinct headings and supporting detail views. The Recorder exposes saved action timelines. Analytics shows counts from the current local store separately from historical measurements. System Health shows provider configuration without credentials. Settings stores quality preference in local storage. Presentation Mode reads local run state periodically. The two demo portals retain their fields, IDs, labels, layout mutation and receipt behavior.

The operational workspace stores the selected recording, workflow, bindings and synthetic CSV in session storage to survive page navigation. This browser storage is local to the tab and cleared when the session ends. Do not upload private production data to this local demo.

## Verification

The current branch passed TypeScript, production build, 17 unit tests, 10 integration tests and 2 primary live Nebius tests. Two conditional recovery probes skipped after the primary workflows demonstrated recovery. The live suite verified 40 distinct receipts, 11 repaired changed controls and 20 skipped duplicate rows. Current branch measurements are in [FINAL_TEST_REPORT.md](FINAL_TEST_REPORT.md). Browser tests covered all 15 new operational routes, desktop and mobile Website rendering, lightweight mode, no horizontal overflow and state persistence. Screenshots are under `.test-data/cinematic-*.png` and live recovery evidence is under `.test-data/cinematic-live`.

## Remaining limitations

- The opening uses a direct hero reveal. A separate skippable cinematic introduction is not implemented.
- Chapter motion uses CSS scroll timelines when supported. The 3D scene itself remains in the hero, final scene and Command Center rather than persisting through all chapters.
- Several dedicated operational routes reuse scoped Command Center controls. They have genuine actions and data, though further visual differentiation and richer workflow diagrams remain possible.
- Presentation Mode reads live run state but delegates approvals to Execution Center. It does not contain a separate auditorium approval dialog.
- No measured frame rate or GPU benchmark is claimed. The user can select lightweight rendering for reliable demos.

The existing security boundaries, provider client, approval workflow, receipt verification and browser engine remain in place. The old key in Git history still requires owner confirmation of revocation.
