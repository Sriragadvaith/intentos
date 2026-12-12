# IntentOS security verification

The `nexus-infinity` branch preserves the server API, typed workflow validation, strict loopback origin checks, one-use approval, receipt verification and security headers through Monolith, Cortex, Omega and Nexus. The Website sends no credential to the frontend. The historical credential action below remains open.

## Release scan · 12 December 2026

The release audit enumerated all 423 reachable Git objects and pattern-scanned their text blobs up to 2 MiB without printing candidate values. No private paths (`.env.local`, `.data`, `.test-data`, `.next`, `node_modules` or browser sessions) are tracked. The current `.env.example` contains placeholders only. Current pattern matches were synthetic test fixtures and a documented whitespace override that disables the provider. Historical `.env.example` blobs still contain the previously reported exposed credential. The account owner must confirm revocation; this release does not rewrite Git history. Pattern matching cannot prove that every possible encoded or unfamiliar secret is absent.

Google Forms responder registration and metadata-only recording do not grant execution. The Nexus runner still denies the JavaScript-driven Google form. One synthetic submission received Google's confirmation and the owner verified its five values in the Responses tab. No five-record or 100-record batch has run. Keep the local API bound to loopback and do not deploy the Playwright/SQLite runner to the Vercel-connected public site.

11 December 2026 · Local demonstration scope

## Open incident — historical credential

**The account owner must confirm revocation of the exposed key in Nebius Token Factory.** If it is still active, revoke it and review usage and billing since exposure. Record the action and timestamp privately. Do not send the key, screenshots of it or credential fragments to the team.

Both reachable commits, `13e6ec4` and `e8017e6`, contain the historical credential in `.env.example`. The staged and working examples contain a placeholder. A clean example does not remove earlier copies. The active local key differs from the exposed value. Authentication succeeded after correcting a malformed local assignment. Neither a working replacement nor a prior HTTP 401 proves revocation. The old key was never used for a request during this review. No history was rewritten or pushed. See [GitHub’s guidance on exposed secrets](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository).

## Verification scope

- Added Project Cortex controls documented in [SECURITY_BOUNDARIES.md](SECURITY_BOUNDARIES.md): SSRF/private-IP/DNS-rebinding guards in `src/lib/profiles.ts` (external websites disabled by default), `.xls`/`.xlsm`/formula/macro/external-link blocking in `src/lib/datasets.ts`, per-minute AI provider call budgets in `src/lib/nebius.ts`, and `optional_host_permissions` in `extension/manifest.json`.
- Verified `.env.local` remains Git-ignored (`.gitignore:3:.env*`) and confirmed zero live API credentials exist in any Git-tracked file (`git ls-files` scan returned only the synthetic test fixture in `tests/unit/security.test.ts`).

- Compared both credentials in memory against all files in both locally reachable commits, the index and working files. Also checked common key, token and private-key patterns. The only historical credential match was `.env.example`. Test fixtures and placeholder text triggered pattern checks but contained no matching credential. Pattern scans cannot rule out arbitrary encoded secrets, private forks or copies outside this checkout.
- Git ignores `.env.local`, `.data/`, `.test-data/`, Playwright results and reports. Test and presentation evidence belongs in those private directories. Git ignore rules do not prevent filesystem access or cloud synchronization.
- Verified the production responses for `/`, both demo routes and `/api/intentos`. They carry `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`. The tested responses omit `X-Powered-By`. This CSP limits framing only.
- The recorder checks tab, origin, frame, path, form and typed controls. Trusted edits are required before capture. Resume discards pending edits from the paused interval. Browser tests exclude passwords, a synthetic key, bearer text and paused input. The extension and server share tested patterns for common secrets. Heuristics can miss novel formats. Use only synthetic records.
- Generation sends validated CSV headers and the recorded action order with canonical field descriptions. Values, raw recorded labels and IDs stay local. Healing sends the intended name and type plus names, types and indexes of filtered live candidates. It never offers HTML or field values. Tests reject instruction-like metadata, malformed labels, arbitrary destinations and unsupported steps. Text filtering is incomplete by nature. Typed output, fixed actions, portal checks and approval constrain what a model can do.
- The provider client restricts HTTPS destinations and refuses redirects. Credentials remain in the server environment. Invalid authorization formatting fails before sending. Provider failures and validation errors omit raw request bodies.
- Mutations require exact Host, matching Origin and JSON. The browser engine restricts navigation to the chosen local form, limits assets and submission requests, and blocks redirects, service workers and WebSockets. Only a prepared, approved batch can launch. The server issues one-use, row-bound, portal-bound permits lasting 20 seconds. A repeated approval is rejected. Matching receipts are skipped, conflicting data is rejected.
- Recovery requires a unique, visible, enabled control with the correct type and portal field or submit marker. Confidence must reach 0.75. The engine allows at most two model calls per failed row and step before pausing. Manual choices undergo the same portal validation.

## Runtime boundary

The local UI has no account authentication. Direct manual form submissions intentionally work without runner permits. Origin checks and approval gates cannot protect against another process controlling the same computer. Local data is plaintext. Keep the service on trusted loopback with synthetic records and a single operator. See [final measurements](FINAL_TEST_REPORT.md) and [runtime limits](DEPLOYMENT_GUIDE.md).
