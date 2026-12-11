# IntentOS Hackathon Demo Guide

**Tagline:** *Teach once. Automate forever.*  
**Technical lead:** Advaith

This guide walks through presenting IntentOS live to the hackathon jury—from recording a real browser demonstration to generating an AI workflow, running an approved batch, mutating the UI live to trigger AI self-healing, and proving idempotent duplicate protection.

---

## 1. Pre-flight Setup (Before Going on Stage)

1. **Verify `.env.local`** in the project root contains your valid `NEBIUS_API_KEY` and `NEBIUS_MODEL=reflection/beam` (never display `.env.local` on screen).
2. **Start the production server** (recommended for fastest demo performance) or dev server from PowerShell:
   ```powershell
   npm.cmd run build
   npm.cmd run start
   ```
   Or for dev mode:
   ```powershell
   npm.cmd run dev
   ```
3. **Verify Nebius connectivity** before the demo:
   ```powershell
   npm.cmd run check:nebius
   ```
   Expected output: `Token Factory returned a validated completion from reflection/beam.`
4. **Load the Chrome MV3 Extension**:
   - Open `chrome://extensions`
   - Enable **Developer mode**
   - Click **Load unpacked** and select the repository's `extension/` folder.
5. **Open the Dashboard** at `http://127.0.0.1:3000`.
   - Confirm the top status pill shows a green dot with `Nebius model reflection/beam`.
   - Optionally click **Check Nebius connection** on stage to show live Token Factory health.

---

## 2. Live Jury Walkthrough (5-Minute Script)

### Step A — Record a Human Demonstration (45 sec)
1. Click **Student portal** in the top navigation bar (`http://127.0.0.1:3000/demo/students`).
2. Ensure the portal is in its **original** layout (if it says `Current layout changed`, click **Restore original layout**).
3. Open the **IntentOS Recorder** extension from the Chrome toolbar and click **Start**.
4. Fill out the form with a single synthetic demonstration record (use a distinct email so it stays separate from the 10-row batch, e.g., `demo-stage@example.test`):
   - **Full name:** `Demo Student`
   - **Email address:** `demo-stage@example.test`
   - **Program:** `Design`
   - **Academic term:** `Fall 2026`
5. Click **Register student**, verify the green receipt banner appears, then click **Stop** in the extension and **Export JSON**.

> **Talking point:** *“Notice the recorder captures semantic actions—not fragile XPaths—and automatically filters out sensitive/credential fields and paused actions.”*

### Step B — Generate a Typed AI Workflow (45 sec)
1. Return to the **Dashboard** (`http://127.0.0.1:3000`).
2. Under **1. Recordings**, click **Import extension JSON** and upload the exported `.json` file.
3. Under **2. CSV data**, download **Student sample · 10 records** (or upload `public/samples/students.csv`).
4. Under **3. Workflows**, click **Generate from recording**.
5. Point out:
   - Nebius `reflection/beam` generates a Zod-validated workflow in ~1–1.5 seconds.
   - **Field mapping** automatically binds `name`, `email`, and `program` to CSV columns while keeping `term` static (`Fall 2026`) from the demonstration.

> **Talking point:** *“Nebius never sees raw CSV data or HTML—only sanitized control metadata and CSV headers. The output is strictly validated by Zod before it can execute.”*

### Step C — Explicit Human Approval & Batch Execution (45 sec)
1. Click **Review submissions** to open the **Approve 10 submissions** preview table.
2. Check **I approve submitting these records to the local portal.** and click **Approve and run**.
3. Watch **Execution and recovery history** update live: `10 verified, 0 skipped, 0 failed` in ~4 seconds.

### Step D — Break the UI Live & Watch AI Self-Healing (90 sec)
1. Navigate to **Student portal** (`/demo/students`) and click **Change portal layout**.
   - Point out that **every field ID, label, field order, and submit button text changed** (e.g., `Full name` → `Student name`, `Register student` → `Confirm enrollment`, `#students-name` → `#entry-name-students`).
2. Return to the **Dashboard**, upload a fresh 10-row CSV (e.g., modified emails so they aren't skipped as duplicates), click **Review submissions** → check approval → **Approve and run**.
3. Expand the run in **Execution and recovery history**:
   - Show the warning logs where `#students-*` selectors failed.
   - Show **Recovery decisions** where Nebius `reflection/beam` matched all 5 changed controls with confidence scores (`>= 75%`), validated each against the portal contract, and completed all **10 verified** submissions without human intervention.
   - *(Mention safety fallback)*: If confidence is `< 0.75` or ambiguous, the engine pauses and asks the operator to confirm a replacement control.

### Step E — Prove Idempotent Duplicate Protection (30 sec)
1. With the same 10-row CSV still loaded, click **Review submissions** → **Approve and run** a second time.
2. Point out that it finishes in **< 500 ms** with `0 verified, 10 skipped, 0 failed`—every existing receipt is preserved without duplicate writes.

---

## 3. Key Architecture & Safety Points for Q&A
- **Security:** Strict HTTP loopback allowlist (`DEMO_ORIGIN`), no redirects or WebSockets, one-time approval permits, server-side Nebius credentials, and secret-pattern filtering in recordings and CSVs.
- **Resilience:** Bounded AI recovery (max 2 attempts per control, `>= 0.75` confidence + `matchingLocator` DOM contract check) with automatic pause for human-in-the-loop approval when uncertain.
- **Verification:** Backed by 9 unit tests, 7 Playwright integration tests (including Chrome MV3 extension and desktop/mobile UI checks), and 2 live Nebius end-to-end tests.
