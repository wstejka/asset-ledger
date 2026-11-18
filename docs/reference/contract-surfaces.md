# Contract surfaces

Registry of load-bearing names and contracts.

## Deployment targets

- Production app: `asset-ledger`, root `wrangler.jsonc`, default environment. During Builds bootstrap workers_dev=false and preview_urls=false; public activation is a separate reviewed release.
- Preview app: `asset-ledger-preview`, root `env.preview`, selected with `CLOUDFLARE_ENV=preview` during the Astro build.
- Production jobs: `asset-ledger-jobs`, `workers/jobs/wrangler.jsonc`, default environment.
- Preview jobs: `asset-ledger-jobs-preview`, jobs `env.preview`, selected with Wrangler `--env preview`.
- Temporary preview bootstrap: `workers/maintenance/wrangler.jsonc` targets the same `asset-ledger-preview` Worker with a plain HTTP 503 maintenance response and no bindings. Use it only to establish the Worker before configuring Access; it does not create another Worker or implement the application.
- Production branch: `master`. Cloudflare Workers Builds is the planned automatic deployment runner; GitHub Actions is disabled.

## Environment configuration

- `APP_ENV`: `local`, `preview` or `production`. A missing/unknown app environment fails with HTTP 503.
- `APP_ORIGIN`: canonical app origin. Production is `https://asset-ledger.wstejka-936.workers.dev`; preview is `https://asset-ledger-preview.wstejka-936.workers.dev`.
- `EXPECTED_SUPABASE_PROJECT_REF`: production `kiruoobulahahucgdkgy`; preview `uuzarnpwhugwbqymxxoz`. The app checks these against the fixed deployment targets and `SUPABASE_URL`.
- `SUPABASE_URL`: server-only runtime value. Local development uses a loopback URL; hosted environments must use their exact Supabase project URL.
- `SUPABASE_KEY`: server-only publishable or legacy anon key. A secret/service-role key is rejected by the app configuration guard. This is a key-type check; Supabase validates credential authenticity, user sessions and RLS separately.
- App configuration uses `astro:env/server` runtime-only fields. The `access: "secret"` schema setting keeps values server-side; `APP_ENV`, `APP_ORIGIN` and `EXPECTED_SUPABASE_PROJECT_REF` remain non-secret Workers variables.
- `JOBS_ENABLED`: jobs-only flag. Both environments stay `"false"` with empty cron lists. The scheduled entrypoint is a disabled scaffold; it throws if enabled before job implementation.
- Job privileged capability and secrets remain unprovisioned until reviewed. The app never receives job credentials.

## Local verification

- `npm run test:deployment`: environment isolation, public-key guard and disabled-job checks.
- `npm run verify:cloudflare`: lint, Astro diagnostics and the current deployment tests. Domain calculation/job tests will be added when those features exist.
- `npm run check:worker-build -- production` or `-- preview`: verify the generated Worker/account/vars/Version URLs match the requested release and no extra KV/Images bindings are provisioned. Run after each separate build, before upload.
- `npm run smoke`: local-only password auth fixture. It creates a synthetic user in disposable local Supabase.
- `session: false` and adapter `imageService: "passthrough"` avoid provisioning unused Astro KV sessions and Cloudflare Images. Supabase auth uses its own cookies.
- `.env` and `.dev.vars` contain local development values and are ignored. Named remote environment secret files are never committed.
- The adapter copies `.dev.vars` into ignored `dist/server` for local preview. It is not a static asset or bundled module. Publish the generated Worker artifact and `dist/client` through Wrangler, not a whole `dist` archive.

## Authentication

- `GET /api/auth/google` begins Google PKCE on APP_ORIGIN. No query parameters or user-controlled redirect destinations are accepted.
- `GET /auth/callback` exchanges the code using the request-scoped SSR client and always redirects to `/dashboard` on success. Error messages are fixed strings; raw provider errors are not reflected.
- Version URL login starts on the stable preview origin before setting PKCE cookies. Per-alias OAuth is not configured.
- Hosted signin uses Google. Password signin/signup endpoints return 404 outside local mode; signup/confirmation pages redirect to signin.
- Supabase auth cookies are HttpOnly, SameSite=Lax, path `/`, and Secure outside local mode. SSR responses apply private/no-store plus Supabase refresh response headers.
- `npm run test:auth` verifies OAuth input and error-message handling. Local smoke additionally checks OAuth failures and the PKCE cookie; Google round-trip testing requires the hosted preview and owner browser.

## Portfolio storage and isolation checks

- `public.purchases` stores user-owned ROS/EDO/ROD purchases. Rates are percentage points, dates begin at 2014-11-15, and face value remains 100 PLN per bond as specified in the PRD. Valuations and jobs are not implemented by this migration.
- Migration `20261117190000_create_purchases.sql` enables RLS and defines separate authenticated SELECT/INSERT/UPDATE/DELETE policies using auth.uid(). UPDATE checks both existing and resulting ownership. Anonymous/PUBLIC grants are revoked; authenticated users receive CRUD grants.
- `scripts/test-rls.mjs` tests both directions of two-user isolation through Supabase REST, forged ownership, upsert takeover, anonymous CRUD denial and intact data after denied writes. Test users are created/deleted by a process-local admin client; row operations use ordinary user clients.
- `scripts/with-short-local-tokens.mjs` owns temporary local TTL changes and restores them. `scripts/test-session-refresh.mjs` exercises the built app under workerd using separate cookie jars. Neither script accepts a production target.

- Fresh-checkout verification runs astro sync before lint/type checks. Cloudflare build variables pin Node 26.13.0 and skip automatic dependency installation so the configured npm ci runs once. packageManager pins npm 11.20.0.
