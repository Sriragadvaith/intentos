# IntentOS · Five-minute jury demo

**Teach once. Automate forever.**

Advaith leads the technical demonstration. Kishan explains the recovery decision. Basheer presents the evidence and keeps the fallback ready.

## Before the session

Install dependencies and Chromium using the [local runtime guide](DEPLOYMENT_GUIDE.md). Work from the reviewed repository root in PowerShell. Keep credentials and the terminal containing private files off the projector. Confirm historical key revocation with the account owner.

Build once, before opening either production server. Check each command succeeds.

```powershell
npm.cmd run build
npm.cmd run check:nebius
npm.cmd run check:models
```

If Nebius is unavailable, go directly to the fallback. Otherwise start the live server in window A using isolated storage and a fresh set of emails for the first batch.

```powershell
$env:DEMO_ORIGIN = 'http://127.0.0.1:3191'
$env:INTENTOS_DATA_DIR = Join-Path $PWD ('.test-data/live-stage-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $env:INTENTOS_DATA_DIR | Out-Null
$first = Join-Path $env:INTENTOS_DATA_DIR 'first.csv'
(Get-Content -LiteralPath public/samples/students.csv -Raw).Replace('@example.test','@first.example.test') | Set-Content -LiteralPath $first -Encoding ascii
$first
npm.cmd run start -- --port 3191
```

Open [dashboard A](http://127.0.0.1:3191/dashboard) and [student form A](http://127.0.0.1:3191/demo/students) in **separate tabs**. Keep the dashboard tab open to retain the CSV and selection. Confirm **Current layout original**. Click **Check Nebius connection** and wait for the validated completion. The configured-model badge alone does not verify authentication.

In Chrome open `chrome://extensions`, enable developer mode, choose **Load unpacked**, select the repository’s `extension` folder and pin the recorder. Reload the portal tab. Keep `first.csv` and `public/samples/students.csv` ready in the file picker. Start the fallback in another PowerShell window before presenting.

## Live script

| Clock | Action and proof |
| --- | --- |
| 0:00–0:35 | Advaith opens the student form. Explain that a person teaches one example and approves each batch. Show the original button and field positions. |
| 0:35–1:15 | On the active form tab choose **Start recording**. Enter **Demo Student**, **demonstration@example.test**, **Design**, **Fall 2026**. Click **Register student**. Wait for the receipt, then choose **Stop recording** and **Export JSON**. The example has a separate email. |
| 1:15–2:00 | On dashboard A use **Import extension JSON** and **Upload CSV** with `first.csv`. Choose **Generate from recording**. Show the three CSV mappings and static academic term. Correct any mismatched binding, **Save mapping**, then **Export workflow JSON**. |
| 2:00–2:40 | Click **Review submissions**, inspect the ten rows, check the approval box and click **Approve and run**. Wait for completion and point out a verified receipt ID in the execution log. |
| 2:40–3:35 | On form A choose **Change portal layout**. Show the new labels and **Confirm enrollment**. On dashboard A replace the CSV with `public/samples/students.csv`. Keep the same workflow. Review the ten fresh addresses and explicitly approve again. Reusing `first.csv` here would skip the changed form. |
| 3:35–4:20 | Kishan expands the latest run. Show the original selector failure and **Recovery decisions**. Explain the candidate, model confidence, portal validation and two-attempt cap. Verify ten receipts, then **Export run log**. |
| 4:20–5:00 | Run the unchanged second CSV again with a new review and approval. Show ten skipped and zero newly verified if confirmed. Basheer shows the saved inventory recovery screenshot, direct `.xlsx` upload & **Auto-map columns**, the third standard-HTML `/demo/facilities` portal, and the [measured results](FINAL_TEST_REPORT.md). |

If uncertain recovery pauses, inspect the form, restore the original layout and check **I approve resuming these submissions** before **Approve and resume**. Label this as operator intervention. If a provider request stalls or fails, switch to window B. Only report a run as successful after checking its final counts and log.

## Window B · provider-independent fallback

This workspace already has a successful live evidence directory. It is private and ignored by Git. On a different machine, use a trusted local copy of that directory or create one during a connected rehearsal with the live suite in the deployment guide. Prepare it **before** any outage.

```powershell
$evidence = Join-Path $PWD '.test-data/final-review-1797001189560/final/live'
$name = 'jury-' + [guid]::NewGuid().ToString('N')
npm.cmd run demo:prepare -- "$evidence" "$name"
if ($LASTEXITCODE -ne 0) { throw 'Fallback preparation failed. Check the live evidence directory.' }
$env:INTENTOS_DATA_DIR = Join-Path $PWD ('.test-data/' + $name)
$env:DEMO_ORIGIN = 'http://127.0.0.1:3190'
$env:NEBIUS_API_KEY = ' '
npm.cmd run start -- --port 3190
```

The whitespace environment override disables provider calls in this shell. Close window B after use. The preparation command checks generated workflows and their ten changed-layout receipts per portal against the sample rows. It copies just the two workflows into a fresh directory. It refuses to overwrite an existing rehearsal.

1. Open [dashboard B](http://127.0.0.1:3190/dashboard). Tell the jury this is live local execution of previously generated workflows. Leave both portals on their original layouts.
2. Select the student **Nebius** entry under **Saved workflow**, upload `public/samples/students.csv`, review and approve. Show the new verified log, then repeat with the inventory entry and `public/samples/inventory.csv`. Both samples contain ten rows. Replay one unchanged batch to demonstrate duplicate prevention.
3. Show `students-changed-form.png`, `students-recovery-dashboard.png` and `inventory-recovery-dashboard.png` from `$evidence` alongside their `*-changed.json` logs. These are prior live decisions. Generation and automatic repair require Nebius.
4. If verified evidence is missing, **Load demo template** can still demonstrate approvals and receipts. Identify it explicitly as a built-in template.

For another full rehearsal, stop the servers with Ctrl+C and repeat the setup using new directories. Existing receipts remain intact.
