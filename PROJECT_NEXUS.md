# IntentOS Project Nexus

Nexus adds a permissioned runner for standard HTML forms. The seven Cortex portals keep their original engine, receipts, approval protocol and loopback rules. The separate Nexus contract has no list of industries or predefined field names.

## Try a controlled website

1. Run IntentOS locally with Node 22.13 or newer. Use the configured loopback origin. Install Chromium with `npx.cmd playwright install chromium` and reload the unpacked `extension` folder in Chrome after updating.
2. Open **My Websites** at `/websites`. Enter a name and one exact URL per line, including every landing page and the final form POST destination. Use a single HTTPS host on the standard port, simple paths, and no credentials, query strings or fragments. Supply a separate login path only if needed. Confirm that you have permission.
3. Sign in manually before recording if necessary. On the first authorized page, open the recorder, expand **My Websites**, paste the URLs shown by IntentOS and choose **Allow and record**. Chrome grants host access at origin granularity. The recorder checks exact paths and the original tab. Visiting an unlisted page pauses capture. Chrome grants and local registrations are separate. To revoke both, remove the registration and use **Forget website access** in the extension, which removes all optional HTTPS grants.
4. Demonstrate navigation before entering data. Use non-sensitive sample data. A demonstration on a real form can itself submit real data. Change each desired field, leave the field to commit the change, and use a named submit button with visible text and no HTML name attribute. For a read-only page, stop manually. Export the JSON.
5. Import the website export under My Websites. Upload CSV, XLSX or a JSON array of objects with consistent keys. Use 1–25 rows and up to 32 columns. Use displayed dropdown labels and true/false for checkboxes. Fill in the expected visible confirmation and inspect the mappings. **Generate with Nebius** sends the instruction, labels and headings to the configured provider. It can name and map the demonstrated workflow. It cannot add URLs, selectors, code or extra actions. Keep confidential information out of labels, headers and instructions.
6. Save the workflow, duplicate it or edit its name, bindings, extraction permission and confirmation. To change the recorded actions, record a new demonstration. **Command Prompt** also offers these controls for saved website workflows.
7. **Dry run** validates and displays the exact plan and mapped rows locally. It does not contact the target. If login is required, use **Open manual login** and complete the site's own sign-in in the separate Chromium window. Check that the site accepted the login before approving. Each browser session and approval expires after three minutes if unused. Approval consumes the exact preview once.
8. Check each row's outcome. Each submission must return HTTP 200 and a unique visible status element with the reviewed text. With extraction enabled, a bounded suffix is allowed. A matching DOM status does not independently prove durable remote storage. On an uncertain POST, reconcile with the website owner before further action. The runner retains a pending duplicate claim and has no automatic resubmission or override.

## Deployment boundary

Execution on public sites is off by default. Registration and planning are possible while it is disabled. An operator must enable both `INTENTOS_ENABLE_EXTERNAL_PROFILES=true` and `INTENTOS_NEXUS_ORIGINS` containing a comma-separated list of exact reviewed HTTPS origins, then restart the local process. Do this only for controlled sites after verifying permissions and network isolation. Never put secrets in either setting. The Chromium extension's host prompt is a separate recording permission. Recording access does not authorize Playwright execution.

The browser accepts only the approved main-frame requests. Node pins an approved public IPv4 address, uses TLS with the site hostname, refuses redirects and limits HTML responses to 1 MiB. Script execution, external page resources, frames, WebSockets and service workers are blocked. The runner stops on restricted pages or ambiguous fields. The app uses the existing local JSON origin guard. Preview data and browser handles are process-local. SQLite stores site definitions, workflow metadata and duplicate digests. Removing a registration deletes its saved workflows and invalidates pending previews. Duplicate digests remain to prevent repeated submissions across workflow copies.

Supported workflows visit one or more pages, then optionally fill one standard HTML form and submit it once per row. Fields need a stable name, a unique accessible label and a supported type. An ID change can be repaired only with matching name, type and unique label. The workflow excludes typed values, cookies and login data. Protected sites requiring scripts, external identity providers, redirects, hidden inputs, dynamic controls, multiple forms, payment flows or CAPTCHAs are outside this release. Never remove a site's security measures to make it compatible. Use a local single-process deployment.

## Windows verification

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run test:integration
$env:NEXUS_LIVE = "1"
node --env-file-if-exists=.env.local node_modules/@playwright/test/cli.js test tests/integration/nexus.spec.ts
Remove-Item Env:NEXUS_LIVE
npm.cmd run test:universal
```

The Playwright harness runs IntentOS at port 3185 and starts a separate disposable HTTP server on 127.0.0.1 port 3197. Only this exact fixture origin is allowed by the dedicated lab switch with the test app origin. The harness sets the switch for the test server. Leave it unset in normal use. The synthetic session test opens a short-lived visible Chromium window. Use an authorized provider key for live verification. Run the suites sequentially.
