# Running IntentOS locally

IntentOS runs on a trusted operator’s Windows computer. Use one production Next.js process per data directory. The process launches Chromium, holds approvals in memory and writes SQLite state and local backup files on disk. A serverless function, static export, shared public site or replicated service cannot provide those guarantees.

The Vercel-connected production site can host a **read-only public showcase**. Keep browser execution, SQLite, manual login and process-local approval state on a trusted local machine. The Next.js build alone does not establish serverless compatibility for the automation backend. See [Nexus configuration](PROJECT_NEXUS.md) for local website permissions.

## Pull request deployment review

The complete `nexus-infinity` automation backend is **not suitable for Vercel**. API routes import Playwright and `node:sqlite`; the runner writes to a local data directory and holds approval tickets, browser sessions and job state in process memory. [Vercel documents function duration limits](https://vercel.com/docs/functions/configuring-functions/duration) and notes that [function filesystems are not guaranteed to persist between invocations](https://vercel.com/blog/making-every-harness-durable). Those constraints do not provide the single-process, durable local runtime assumed by these features. Do not enable the public runner or expose the loopback API with a tunnel.

The public showcase mode activates when `INTENTOS_PUBLIC_SHOWCASE=true` or when Vercel identifies the deployment. It keeps the cinematic site, explanatory playback, documentation, sample downloads and seven inspectable portal forms. Portal layout changes stay in browser memory; form submission is disabled. A Next.js proxy and per-route guards return HTTP 503 for every `/api/*` request. Server initialization skips the scheduler, and portal pages do not read the local data store. The local runtime remains available when showcase mode is off. `.vercelignore` excludes private environment files, databases, test data, caches and browser artifacts from source uploads. Run `npm.cmd run test:public` after a showcase build to verify this boundary.

Google Forms responder URL registration and metadata-only recording have been tested. The Nexus execution runner still blocks Google Forms, whose JavaScript-driven controls do not satisfy its standard HTML contract. One owner-approved synthetic response was confirmed by the form owner; five-record and 100-record execution, AI workflow generation and Google-specific recovery remain unverified. See [Development status](DEVELOPMENT_STATUS.md).

## Installation

Use Node.js 22.13 or newer, npm, Chrome or Chromium and PowerShell. Start in the reviewed workspace with a placeholder-only `.env.example`. Do not copy the example from historical commits.

```powershell
node --version
npm.cmd ci
npx.cmd --no-install playwright install chromium
if (-not (Test-Path -LiteralPath .env.local)) { Copy-Item -LiteralPath .env.example -Destination .env.local }
git check-ignore .env.local .data/intentos.json .test-data/private.json
```

Edit `.env.local` privately. Keep a single `NEBIUS_API_KEY` assignment with the raw active credential, without a copied prefix or authorization scheme. Do not display the file or put the key in a command line. Inherited shell values can take precedence. Restart after configuration changes.

| Variable | Purpose |
| --- | --- |
| `NEBIUS_BASE_URL` | Use `https://api.tokenfactory.nebius.com/v1`. The client restricts hosts, protocol, credentials and redirects. |
| `NEBIUS_MODEL` | `reflection/beam` was verified. Check the catalog again if provider access changes. |
| `DEMO_ORIGIN` | Exact HTTP loopback origin for the dashboard, forms and automation. Default `http://127.0.0.1:3000`. |
| `INTENTOS_DATA_DIR` | Writable private storage. Default `.data`. Use a fresh directory for a new rehearsal. |
| `INTENTOS_EVIDENCE_DIR` | Optional private output for test captures and final receipt screenshots. Set only when collecting evidence. |

## Build, verify and start

Stop any process using the chosen port first. The two browser suites each start and stop their own production server on port 3185. Run them sequentially. Provider checks and live tests use real requests and can incur charges.

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
npm.cmd run check:nebius
npm.cmd run check:models
npm.cmd run test:integration
$env:INTENTOS_EVIDENCE_DIR = Join-Path $PWD ('.test-data/live-' + [guid]::NewGuid().ToString('N'))
npm.cmd run test:live
$env:INTENTOS_EVIDENCE_DIR
```

Keep the printed directory for the [fallback rehearsal](DEMO_GUIDE.md). Stop on any failure and inspect the result. For a normal production start in a fresh PowerShell window, run

```powershell
$env:DEMO_ORIGIN = 'http://127.0.0.1:3000'
$env:INTENTOS_DATA_DIR = Join-Path $PWD '.data'
npm.cmd run start -- --port 3000
```

Open [the Website](http://127.0.0.1:3000) or [the Command Center](http://127.0.0.1:3000/dashboard) at that exact host. Use **Check Nebius connection** to verify a real completion. Load the `extension` directory unpacked at `chrome://extensions` in developer mode. Reload the extension after changes, then refresh its demo tabs.

## Operation and limits

- Keep the service bound to loopback and use synthetic records only. There is no user login or tenant isolation. The dashboard and manual forms trust local operators. Do not tunnel, proxy to a LAN or expose the API publicly.
- The runner accepts one active batch per process. Review every field and row before approval. CSV limits are 250,000 characters, 32 columns and 250 data rows. The recorder stops at 250 actions.
- Pending previews expire after 10 minutes. Paused runs can resume for up to an hour while that process remains alive. Submission permits last 20 seconds and are single use. Stop with Ctrl+C after a run finishes. After interruption review existing receipts and prepare a fresh preview.
- Receipts deduplicate normalized student email or SKU. A different payload for an existing identity conflicts. Restoring a layout does not clear receipts. Use a new directory or new identities for another demonstration.
- The local store persists `intentos.sqlite` (with automatic `intentos.json.bak.<timestamp>` migration and `intentos.json` mirror) under `INTENTOS_DATA_DIR`. Set `INTENTOS_STORAGE_MODE=json` only as a rollback adapter. Keep filesystem access restricted and never share a writable data directory between processes.
- Scheduled jobs (`src/lib/scheduler.ts`) require the local IntentOS Node.js process to remain running; expired consequential approvals pause automatically rather than silently executing. External website profiles remain disabled (`externalEnabled: false`) unless explicitly enabled after a separate security review.
- A 401 means authentication failed. Check for malformed assignments and shell overrides privately, then verify the active credential in Token Factory. A 403 from IntentOS warrants checking the exact configured host, port and Origin. Keep all allowlists intact.
- Missing Chromium requires running the install command for the same OS account. If generation or recovery is unavailable, use the verified fallback. The Nexus runner can automate approved standard HTML sites only when an operator explicitly enables an exact reviewed origin. It does not bypass sign-ins, CAPTCHA challenges or site restrictions.

See the [security review](SECURITY_REPORT.md) for the outstanding historical credential action.
