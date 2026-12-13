# IntentOS public showcase

The public Vercel site presents IntentOS as a **read-only showcase**. It is separate from the trusted local automation runtime. The Vercel project is `intentos`, with production domain `https://intentos-five.vercel.app/`. Standard Protection applies to generated and preview deployment URLs; the production domain remains accessible to visitors without a Vercel or GitHub account.

## Public behavior

- The Omega cinematic landing page, scene playback, feature explanations, documentation, fourteen synthetic CSV/XLSX samples and all seven industry portal forms remain viewable.
- Each portal can switch between original and changed layouts in the visitor's browser. Public submission buttons are disabled and no receipt is created.
- Operational dashboard, website registration, Chronos schedules and approval controls are replaced with a clear local-runtime notice. Illustrative playback retains its own controls and does not call the backend.
- Every `/api/*` request returns HTTP 503 in showcase mode. A Next.js proxy blocks requests before route handling, and route handlers enforce the same guard. Server instrumentation does not start Chronos. Portal rendering does not open SQLite or the local JSON store.
- `.vercelignore` excludes environment files, private data, browser sessions, generated caches, dependencies and test evidence. The Vercel project has no production environment variables containing a provider credential.

## Runtime and verification

Showcase mode activates with `INTENTOS_PUBLIC_SHOWCASE=true` and automatically on Vercel. The production deploy also supplies the explicit flag at build time and runtime. Vercel builds use `.next` for its Next.js adapter; local showcase builds use `.next-showcase` to avoid the active development server. For a CLI production deploy, include `--build-env INTENTOS_VERCEL_BUILD=true` so the adapter receives its expected manifest. The local application remains fully operational when the flag and Vercel indicators are absent.

On Windows, verify the public build and its isolated browser test:

```powershell
$env:INTENTOS_PUBLIC_SHOWCASE = 'true'
npm.cmd run build
npm.cmd run test:public
Remove-Item Env:INTENTOS_PUBLIC_SHOWCASE
```

`test:public` checks desktop and mobile pages, playback, seven layout controls, disabled submissions, blocked APIs, browser console errors and absence of a created SQLite data directory. Screenshots are saved only under ignored `.test-data/`.

The production release was checked with a fresh anonymous Chromium context. The production domain returned HTTP 200 without Vercel or GitHub sign-in; its generated deployment URL redirected to Vercel authentication under Standard Protection. All seven public portal layout controls worked, every submit button was disabled, tested API routes returned HTTP 503, and mobile documentation rendered without horizontal overflow or browser console errors. Private screenshots are kept under `.test-data/production-showcase/`.

The full Playwright, SQLite, Nebius and Chronos engine remains local. Google Forms batch automation is still unverified and unavailable in the public showcase. A secure cloud backend requires a separate architecture and security review. Do not expose the loopback API with a public tunnel.
