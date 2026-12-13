# IntentOS

**Teach once. Automate forever.**

Advaith leads engineering, Kishan leads research and innovation, and Basheer leads documentation and presentation.

The `nexus-infinity` branch contains the Monolith frontend, Cortex Universal engine, Omega I–III experiences and Nexus website tools. See [Project Nexus](PROJECT_NEXUS.md) for My Websites, the permissioned recorder and the controlled website tests. Public execution is disabled by default. [Omega III](PROJECT_OMEGA_PHASE_III_REPORT.md) describes the optional cinematic explanations. [Development status](DEVELOPMENT_STATUS.md) tracks the Google Forms trial and unfinished bulk workflow.

Start with the [local deployment guide](DEPLOYMENT_GUIDE.md), [five-minute demo and offline fallback](DEMO_GUIDE.md), [test report](FINAL_TEST_REPORT.md) and [security review](SECURITY_REPORT.md). The owner still needs to confirm revocation of the historical credential.

The [public Vercel showcase](PUBLIC_DEPLOYMENT.md) presents cinematic explanations and read-only industry forms. Automation, approvals, storage and provider calls remain in the trusted local application.

IntentOS records how a person completes a local web form, turns that demonstration into a reusable workflow with Nebius Token Factory, and replays approved data with Playwright. **Project Cortex (`cortex-backend`)** adds direct `.xlsx`/`.json`/`.csv` dataset ingestion, hybrid automatic column mapping, SQLite (`node:sqlite`) persistence with workflow versioning and recovery memory, and a centralized orchestrator. **Project Chronos (`nexus-infinity`)** adds persistent future automation (`Enable Future Automation`), the dedicated `/automations` dashboard, timezone-aware recurring scheduling (`Asia/Kolkata`), sandboxed watch-folder dataset detection with quarantine, incremental `create_and_update` receipt sync, boot-time restart recovery, and downloadable CSV/XLSX/PDF execution reports.

See [PROJECT_CHRONOS_REPORT.md](PROJECT_CHRONOS_REPORT.md), [BACKEND_ARCHITECTURE.md](BACKEND_ARCHITECTURE.md), [BACKEND_UPGRADE_REPORT.md](BACKEND_UPGRADE_REPORT.md), [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md), [API_CONTRACTS.md](API_CONTRACTS.md), [SECURITY_BOUNDARIES.md](SECURITY_BOUNDARIES.md), and [WORKFLOW_ENGINE.md](WORKFLOW_ENGINE.md).

## Run on Windows

Use Node.js 22.13 or later, npm, and Chrome or Chromium. From the repository root in PowerShell:

```powershell
npm.cmd ci
npx.cmd --no-install playwright install chromium
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm.cmd run dev
```

Open the [IntentOS Website](http://127.0.0.1:3000) and choose **Launch IntentOS** for the [Command Center](http://127.0.0.1:3000/dashboard). The Website introduces the product with an optional WebGL Intent Core. Recorder, intelligence, workflows, datasets, execution, healing, approvals, history, analytics, demos, health, documentation, settings and presentation each have dedicated routes. Put your Token Factory key in `.env.local` and restart the app for generation and AI recovery. Keep the dashboard URL consistent with `DEMO_ORIGIN`.

| Environment variable | Default or purpose |
| --- | --- |
| `NEBIUS_API_KEY` | Token Factory key for authenticated requests |
| `NEBIUS_BASE_URL` | `https://api.tokenfactory.nebius.com/v1` |
| `NEBIUS_MODEL` | `reflection/beam`, configurable to a chat model enabled for your account |
| `DEMO_ORIGIN` | `http://127.0.0.1:3000` |
| `INTENTOS_DATA_DIR` | `.data` |

Run `npm.cmd run check:nebius` to make an authenticated chat completion and validate the response. The dashboard has the same check. Run `npm.cmd run check:models` to check the model catalog, native JSON-schema support, and IntentOS JSON validation. It probes Beam first, then eligible alternatives if needed. The command reports the selected model ID for `NEBIUS_MODEL`. The [Nebius Token Factory cookbook](https://dev.nebius.com/cookbook/beam-reflection-token-factory) documents the endpoint and Beam model ID.

## Record, generate, and run

1. Open `chrome://extensions`, enable **Developer mode**, and use **Load unpacked** to select the repository’s `extension` folder.
2. Open the student or inventory portal from the dashboard. Restore the original layout if needed. Start the recorder from the Chrome toolbar, complete the form with a synthetic record, and submit it. Pause, resume, stop, and reset are available in the recorder.
3. Stop recording and export JSON. Import the file in the Recorder or Command Center. Upload the matching 10-row sample CSV in Datasets or the Command Center, then select **Generate from recording** in AI Intelligence.
4. Inspect the generated mapping. The student sample supplies name, email and program. The demonstration supplies the academic term unless you map a column to it. Use a different email or SKU in the demonstration to keep its own receipt separate from the batch.
5. Select **Review submissions**, inspect the normalized values, and explicitly approve the run. The dashboard shows live progress, verified receipts, duplicate skips, errors, and recovery decisions. Use **Export run log** to save the full history.
6. To exercise recovery, change the portal layout after generating the workflow and before running it. Use rows with fresh identities so deduplication does not skip the changed form. The runner reports a selector failure, asks Nebius to choose among live controls, and validates the chosen element before using it. When a control remains uncertain after up to two attempts, the run pauses for operator input. Verify the layout or select a replacement control, then explicitly approve resuming.

**Load demo template** loads a built-in workflow for validating approvals, CSV replay, and receipts without a Nebius key. The dashboard identifies workflows by their source.

## Enable Future Automation (Project Chronos)

1. Run any approved workflow cleanly on [Command Center](http://127.0.0.1:3000/dashboard) until receipts verify.
2. Click **Enable Future Automation** next to the completed run or under **Workflows** (or open [Automations](http://127.0.0.1:3000/automations) directly).
3. Select the execution mode (`manual`, `once`, `daily`, `weekly`, `monthly`, `interval`, `dataset_watch`, or `workflow_chain`), timezone (default `Asia/Kolkata`), operation policy (`create_only` or `create_and_update`), and bounded approval limits (`maxRecordsPerRun`, expiry window).
4. For folder-triggered automation, place `.csv`, `.xlsx`, or `.json` datasets inside `INTENTOS_DATA_DIR/watch/<folderName>` (or drop them in the `/automations` folder monitor panel). Valid datasets run autonomously without re-recording while malformed or formula-tainted files move to `quarantine/`.
5. Monitor active, scheduled, paused, and completed runs in `/automations`, use `Pause`/`Resume`/`Edit`/`Run now`/`Cancel`, and export verification reports as `.csv`, `.xlsx`, or `.pdf`.

## Tests and evidence

Build before running the Chromium suites. The test server runs on loopback port 3185 with isolated storage.

```powershell
npm.cmd run build
npm.cmd run typecheck
npm.cmd test
$env:INTENTOS_EVIDENCE_DIR = Join-Path $PWD '.test-data/evidence'
npm.cmd run test:integration
npm.cmd run check:models
npm.cmd run check:nebius
npm.cmd run test:live
```

The local integration suite uses Chromium, forms and storage with the provider unconfigured to verify the pause path, plus redesigned UI responsiveness and console checks. The live suite loads the key from the environment or `.env.local` and requires actual Token Factory responses. For each portal it records a new demonstration, generates a workflow, submits 10 rows on the original layout, changes the controls, submits 10 fresh rows and replays the latter batch. A separate recovery probe runs only when the main flow has yet to verify recovery. When the evidence directory is set, tests save screenshots, recording exports, timings, receipts, and recovery decisions there. Use a fresh evidence directory to keep results from different runs separate.

See [DEMO_GUIDE.md](DEMO_GUIDE.md) for the live hackathon presentation walkthrough and [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) for measured verification results.

## Runtime boundaries

- The app runs as one local Node.js process. SQLite persists workflow and execution state; a legacy JSON mirror remains for migration compatibility. Pending approvals expire. A paused run can be resumed until it expires or the server restarts.
- The seven-industry engine allows only the configured HTTP loopback origin and approved demo routes. Nexus has a separate permissioned runner for reviewed standard HTML websites and remains disabled for public sites by default. The extension can request narrowly scoped recording access; recording permission does not authorize execution.
- Generation uses the recorded action order, canonical portal descriptions and CSV headers. Recovery uses sanitized compatible control names and types. CSV values, page HTML and API credentials stay outside the model prompt. Zod schemas allow only supported actions and data bindings. The runner verifies that replacement controls belong to the intended field.
- The run preview binds approved values to a short-lived, single-use submission permit. Email and SKU serve as idempotency keys. A matching duplicate reuses the existing receipt. Conflicting values for an existing key cannot overwrite it.
