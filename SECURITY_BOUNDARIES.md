# IntentOS Security Boundaries

## Enforced Controls
1. **Loopback & Same-Origin Enforcement (`src/lib/origin.ts`, `src/lib/http.ts`):** `DEMO_ORIGIN` must be `http://127.0.0.1[:port]` or `http://localhost[:port]`. Mutations verify exact `Host`, `Origin`, JSON `Content-Type`, and body size (`<= 3.2 MB`).
2. **HTTP Security Headers (`next.config.ts`):** `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`.
3. **Browser Sandbox (`src/lib/engine.ts`):**
   - Only `GET` to the approved `startUrl` and `/_next/static/` assets (`script`, `stylesheet`, `font`), plus `POST` to `submitUrl` with a 20-second single-use `x-intentos-approval` permit.
   - All 3xx redirects are aborted (`maxRedirects: 0`); service workers and downloads are disabled.
   - Production blocks all WebSockets; dev mode allows only `${wsOrigin}/_next/hmr` on the configured loopback origin.
4. **Prompt Injection & Secret Redaction (`src/lib/privacy.ts`, `extension/content.js`):**
   - Redacts `Bearer`, `Basic`, `v1.*` Nebius keys, `sk-`/`ghp-`/`AKIA`/JWT/PEM keys, and high-entropy secrets while avoiding false positives on UUIDs and uppercase/lowercase hyphenated SKUs/slugs.
   - Strips control characters, HTML tags, URLs, and prompt-injection patterns (`ignore previous instructions`, `system:`) in `safeText()`.
   - Nebius receives only sanitized field names/headers (never raw CSV values, HTML, or credentials), and AI outputs are strictly validated with Zod + independent DOM verification.
5. **Spreadsheet Safety (`src/lib/datasets.ts`):** Blocks legacy `.xls` (OLE2), macro-enabled `.xlsm` (`vbaProject.bin`), external links (`xl/externalLinks`), formula cells (`=SUM(...)`), >2 MB archives, >12 sheets, >32 columns, and >250 rows.
6. **Profile & SSRF Guards (`src/lib/profiles.ts`):** External website profiles are disabled by default (`externalEnabled: false`). When flagged in test/review, non-HTTPS URLs, private/CGNAT/link-local/metadata IPs (`169.254.169.254`, `10.*`, `172.16-31.*`, `192.168.*`), and DNS resolutions to private/loopback IPs are rejected.
7. **Chrome Extension Permissions (`extension/manifest.json`):** Permanent host permissions remain scoped to `127.0.0.1` and `localhost` demo routes; broader hosts use `optional_host_permissions` only.

## Explicit Non-Goals & Limitations
- Local operator model without multi-user login or session auth on `/api/intentos`.
- Plaintext local storage in `.data/intentos.sqlite`, `.data/intentos.json`, and `.env.local`.
- Never expose IntentOS on a public network interface without adding authentication, TLS, and workspace isolation.
