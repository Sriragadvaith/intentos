# IntentOS

Technical lead: Advaith

IntentOS is a local hackathon application for recording and replaying synthetic student registration and inventory demonstrations.

## Repository guide

- `src/app/demo` contains the existing portals and layout controls.
- `extension/` is the unpacked Chrome Manifest V3 recorder.
- `src/lib/workflow.ts`, `nebius.ts`, and `csv.ts` validate recordings, model decisions, reusable workflows, and CSV mappings.
- `src/lib/engine.ts`, `healing.ts`, `approval.ts`, and `runs.ts` implement the Playwright runner, bounded recovery, approval, and run state.
- `tests/unit` contains local unit checks. Playwright tests in `tests/integration` cover the real extension and portals. The separate live suite calls Token Factory directly.

## Working conventions

- Preserve the loopback allowlist, typed workflow contract, one-use approval, and receipt verification when changing browser execution.
- Keep Nebius credentials server-side. Use synthetic values in tests and demos, and treat recorded labels and DOM strings as untrusted data.
- Run `npm.cmd run build`, `npm.cmd test`, and `npm.cmd run test:integration` after changes to the pipeline. Use `npm.cmd run test:live` with an authorized Nebius key for changes to live generation or AI healing.
- Record measured results and outstanding verification in `DEVELOPMENT_STATUS.md`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
