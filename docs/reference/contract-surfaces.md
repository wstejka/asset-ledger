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
- `npm run verify:cloudflare`: lint, Astro diagnostics, deployment configuration and auth tests. Bond calculation tests run separately with `npm run test:bonds` and `npm run test:bonds:workerd`; job tests await job implementation.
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

## Purchase API and valuation snapshots

- S-01 phase 3 was accepted on 2026-11-20. Migration `20261120120000_purchase_valuation.sql` is applied locally and on the fixed preview project. Production migration is a separate release step. It adds nullable submission IDs and first-valuation snapshots without removing legacy purchases. Parameter updates invalidate every snapshot field; owner RLS and anonymous grant restrictions remain active.
- `POST /api/purchases` accepts only `PurchaseInput` plus UUID `submissionId`, with decimal rate strings using a dot. It requires the verified request-scoped user/client, `application/json` and an exact `Origin` equal to `APP_ORIGIN`. The server computes the snapshot. New writes return 201, replay 200, changed parameters under the same key 409; invalid input returns 400, invalid session 401, rejected Origin 403, unsupported content type 415 and unexpected failures a fixed 500 JSON response. An uncertain write response directs the client to retry with the same key.
- `public.create_purchase_with_valuation(p_input jsonb, p_valuation jsonb)` atomically stores the authenticated user's purchase and snapshot. `UNIQUE(user_id, submission_id)` identifies a submission, not a unique set of purchase parameters. A separate SELECT after `INSERT ... ON CONFLICT DO NOTHING` handles concurrent replay. Replay preserves the original snapshot and its date; a new key permits an identical purchase.
- `GET /api/purchases` takes no valuation query parameters and returns `valuationDate`, `serverInstantUtc`, `engineVersion`, `datasetVersion` and `purchases`. It recomputes each valuation from current inputs and CPI without persisting updates. Missing CPI preserves known capital with null interest and `missing_cpi`; invalid historical input remains visible with `invalid_purchase_data`. Read or provider failures return an error, never an empty success list. Responses are private/no-store.
- `public.get_own_purchases()` returns one JSON object with the complete own `purchases` array ordered by `purchase_date DESC, created_at DESC, id DESC`, avoiding the REST row limit. Both RPCs are SECURITY INVOKER with an empty search_path and authenticated-only EXECUTE; owner filters and RLS both apply. Decimal rates and monetary amounts are serialized as strings.
- `src/lib/services/purchases.ts` supplies the shared create/read service; `src/lib/purchase-api.ts` provides handlers with injectable clock/provider dependencies for tests. These are module dependencies, not client-selectable parameters. The application receives only its public Supabase key.
- `npm run test:purchases:unit` passes 15 tests covering API/service contracts and controlled pre-handle startup-failure cleanup. `npm run test:purchases:local` starts an isolated Astro/workerd app using temporary configuration and synthetic accounts, checks concurrent retry, conflict, rollback after an AFTER INSERT exception, snapshot validation/invalidation and a complete 1006-row owner list including 1001 tied legacy rows, then cleans up. `scripts/local-process-supervisor.mjs` bounds startup, execution and shutdown of its child process group. Privileged account setup/cleanup stays in the parent test process; no privileged key is passed to the app.

- `npm run test:purchases:preview` runs the RPC contract in the fixed preview Supabase project. Two synthetic users exercise grants, owner isolation, exact snapshot fields, concurrent retry, atomic rejection of an invalid snapshot and a successful snapshot with missing CPI. The service-role credential is used for temporary user setup/cleanup. The test reaches Supabase directly; the hosted browser flow verifies Cloudflare Access, Google OAuth and the application API.
- `engineVersion` identifies the calculation rules, including calendar, precision and rounding. Change it when calculation semantics change. `datasetVersion` is derived from the immutable CPI observations and rate fixings in the validated manifest. A release pairs the two versions. POST/retry returns the versions recorded in the initial snapshot. GET returns the versions of its current calculation, with date and server UTC instant captured once per response.

## Portfolio dashboard

- `/dashboard` renders the private purchase list through the same service as `GET /api/purchases`. The React form uses the API for saves and refreshes, and retains the submitted body and key after an uncertain write.
- `npm run test:portfolio-ui` checks exact PLN formatting, Warsaw date rollover, refresh ordering, and submission outcomes. Local Chrome checks exercised EDO, ROS and ROD saves and idempotent retry with synthetic data. Missing CPI and the midnight transition were simulated in the browser. Phase 4 was accepted on 2026-11-20.

## Bond calculation reference contract

- S-01 phase 2 was accepted on 2026-11-20. `src/lib/bonds/calculate.ts` exports the pure `calculatePurchase(input, valuationDate, resolveCpi)` and `ENGINE_VERSION = "bonds-v1"`; shared types live in `src/types.ts`. Exact BigInt fractions preserve intermediate precision. `selectValuationDate` selects Europe/Warsaw from an injectable instant, and the CPI resolver uses the manifest's explicit rate fixings. `test:bonds` passes 57 tests, including all 36 F-01 valuations and 12 date cases; `test:bonds:workerd` checks the same 48 reference cases in a local-only Worker. Purchase storage and API were accepted locally in S-01 phase 3. The dashboard and purchase form were accepted locally in phase 4. The owner accepted phase 5 on preview and confirmed separate PKO passes for principal and interest. Evidence is in the [S-01 verification report](../../context/archive/2026-11-19-add-purchase-with-current-interest/verification.md).

- F-01 supplies [bond-calculation-rules.md](bond-calculation-rules.md), [bond-calculation-cases.json](bond-calculation-cases.json) with `schemaVersion: 1`, and the [verification report](../../context/archive/2026-11-19-verified-bond-calculation-rules/verification.md) as inputs to S-01. This is reference material; the production engine, UTC conversion and cyclic ingestion are not implemented or tested by F-01.
- The rules registry maps each issue and its sale window to a stable group ID: `edo-annual-capitalized-10`, `ros-annual-capitalized-6` or `rod-annual-capitalized-12`. Its three Markdown tables use named columns under `Scope and coverage`, `Sources` and `Rule groups`; the validator reads columns by name. Preserve source IDs and case IDs. Recheck future issues before assigning a group. The 2026-11-19 inventory covers 389 issues and explicitly records EDO1125's cache-only source limitation and the owner-approved ROS1022 interpretation D6.
- `cases` contains 36 valuation inputs with `id`, `ruleGroupId`, `bondType`, `issue`, `purchaseDate`, `valuationDate`, `quantity`, `firstYearRate`, `margin`, `inflationObservations`, `expected`, `evidence` and `tags`. Dates are calendar strings `YYYY-MM-DD`, quantity is a positive integer, rates are decimal strings in percentage points, CPI `index` is a decimal string with year-on-year base 100, and monetary strings are PLN with two decimal places.
- `expected.capitalPln` is face value `100 PLN × quantity`, excluding interest even after maturity. `expected.interestPln` is total accumulated gross interest, including capitalized interest. `expected.status: "available"` requires a monetary string, including `"0.00"`; `"unavailable"` requires `null`. Missing CPI never means zero interest, and capital remains known.
- Each CPI observation retains `dataMonth`, `publicationDate`, `index` and `sourceId`. The earliest required data month is `2015-09`. Select the publication used to fix the annual period's rate; later revisions must not overwrite those inputs or the fixed rate. D8 documents why the current monthly CSV alone cannot reconstruct all historical periods. Historical ingestion in S-01 and cyclic ingestion in S-05 need dated GUS publications or confirmation of announced rates in official tables. `synthetic: true` marks invented scenario observations only in `synthetic-derived` evidence; it is not a production ingestion field.
- Valuation uses annual capitalization with full intermediate precision and actual calendar days in each 365/366-day period, with period start included and valuation date excluded. Round the final nonnegative value per bond using decimal HALF_UP, then multiply by quantity. Freeze gross interest at planned maturity. S-01 must preserve these semantics from the rules document.
- `dateSelectionCases` contains 12 inputs with `id`, `instantUtc`, `timeZone: "Europe/Warsaw"`, `expectedValuationDate` and `tags`. UTC instants end in `Z`; expected values are calendar dates. They cover winter/summer midnight, both DST transitions, the repeated autumn hour and the year boundary. Interest uses the selected day's beginning, not the capture hour.
- `evidence.kind` distinguishes `official-table` from `synthetic-derived`; source IDs, locators and derivations explain expected values. Public fixtures contain no owner's purchase data. Private PKO inputs and detailed results remain outside the repository; the public report records only anonymous checks and separate capital/interest verdicts.
- `npm run validate:bond-references` runs `scripts/validate-bond-reference-cases.mjs` locally without network, database, secrets or the current clock. It checks schema, registry references, nominal capital and declared coverage. It does not calculate expected interest or prove UTC conversion. S-01 must run `cases` against the actual engine and `dateSelectionCases` against the actual conversion, also under workerd. PKO acceptance remains at most 0.1% error separately for capital and interest, with exact zero for a zero reference.
- Changes to schema meaning require an explicit version increment and consumer updates. F-01's final acceptance and archive process are separate from creating the artifacts; readiness is derived from the roadmap after closure. S-05 implements automatic refresh through the jobs Worker later.
