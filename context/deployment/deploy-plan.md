---
project: AssetLedger
created: 2026-11-16
status: in-progress
platform: Cloudflare Workers
production_branch: master
deployment_provider: Cloudflare Workers Builds
approved_at: 2026-11-16
approved_by: project owner, explicit approval in chat
first_production_deployment: bootstrap-private-no-public-release
---

# Cloudflare integration and deployment plan

This plan follows [infrastructure.md](../foundation/infrastructure.md), [tech-stack.md](../foundation/tech-stack.md) and [prd.md](../foundation/prd.md). It authorizes no deployment by itself. Review and explicit approval come before implementation and remote mutations. Writing this plan does not activate billing, create resources, configure integrations or deploy code.

Keep the locked Astro/React/TypeScript/Supabase stack and Cloudflare Workers. The approved change makes Workers Builds own automatic preview deployment after each update to `master`. The owner releases the same accepted SHA to production manually. GitHub Actions is limited to the advisory [PR checks](../../docs/github-workflow.md#kontrole-pr-do-master) for review-ready PRs targeting `master`. A successful check confirms validation only. Use the Cloudflare build log and release receipt for deployment evidence. See phase 6 for the cutover and the execution record for the previously verified production connections.

## Progress and evidence

Current status is summarized here and in the latest dated verification sections. Earlier execution records describe the state at that time; they are not additional pending tasks when a later record explicitly supersedes them. Conditional integration-support checkboxes are troubleshooting procedures, not mandatory release work.

Check a task only after its acceptance condition passes. Record the date, commit SHA and evidence under its phase. If blocked, leave it unchecked and add the blocker, owner and next step. Never put secrets, session cookies or portfolio values in evidence.

- [x] Phase 0: inspect local configuration and prepare this plan.
- [x] Phase 1: approval, accounts, repository, credentials and owner notification destination recorded. Alert-service configuration and delivery tests remain phase 4 acceptance.
- [x] Prerequisites within phase 1: configure CLIs, start local Supabase and verify hosted-project access.
- [x] Phase 2: prepare local Worker configurations and environment isolation. Preview and private production bootstrap resources are provisioned; both production Builds connections deployed successfully on 2026-11-18.
- [ ] Phase 3: preview OAuth, session refresh and purchases RLS complete; job/valuation schema and production verification remain open.
- [ ] Phase 4: implement and verify inflation ingestion and the scheduled Worker.
- [ ] Phase 5: pass local release checks and rehearse an isolated preview.
- [x] Earlier phase 6 infrastructure checkpoint: both production Builds, branch isolation, failing-test gate, rapid pushes and coordinated rollback/recovery verified.
- [ ] Phase 6 preview cutover: verify scoped credentials, close the shared S-07 rehearsal, pause and drain both production connections, then verify the first merge to preview.
- [ ] Phase 7: perform the first production deployment and verify it.
- [ ] Phase 8: verify a real scheduled run, rehearse recovery and close the handoff.

The first hosted application and a production-ready MVP are separate checkpoints. A restricted infrastructure smoke deployment may precede completed product features. Bootstrap with a maintenance page, then verify authentication behind Access using the isolated preview project. Keep jobs disabled and use no portfolio data until schema and RLS checks pass. Do not call it an MVP release until phases 3–8 pass.

## Phase 0: verified starting point

Local inspection on 2026-11-16 found:

- The project is in `asset_ledger/`, on local branch `main`. `git remote -v` returned no remote. Project files are currently untracked; preserve them and review the initial commit before publishing.
- Node is 26.13.0. The foundation records Astro 7.4.4, Cloudflare adapter 14.4.3 and Wrangler 4.156.0. Preserve `package-lock.json` and recheck installed versions during execution.
- `astro.config.mjs` uses SSR and the Cloudflare adapter. Its optional server secret schema contains `SUPABASE_URL` and `SUPABASE_KEY`.
- `wrangler.jsonc` names `10x-astro-starter`, uses `nodejs_compat`, compatibility date `2026-05-08`, and enables observability. It has no environment isolation or scheduled handler.
- `.github/workflows/ci.yml` checks `master`, with no deployment job. Its smoke job uses local Supabase and a password signup/signin flow. That script creates users and must not run against production.
- The starter implements password authentication, not Google OAuth. Portfolio migrations, GUS ingestion, calculation implementation and the separate jobs Worker are absent.
- `src/lib/supabase.ts` applies cookies but does not consume the SSR library's second `setAll` argument containing response headers. Address this before shipping authentication.
- Local Wrangler help confirmed `deploy`, `versions upload`, `rollback`, `--secrets-file` and scheduled-event testing syntax. Initial Supabase CLI help failed because its startup tried to create `~/.supabase` outside the writable sandbox. During the prerequisites update, setting `SUPABASE_HOME` to a writable temporary directory allowed version and help checks to pass for the installed CLI 2.122.0. Authentication and service startup remain unverified.

No remote state, existing account entitlement or integration configuration has been verified. No build or application test was run while preparing this document.

## Phase 1: approval and owner setup

- [x] Owner approves this plan in chat. Approved on 2026-11-16 with "I approve the plan. Let's start with the prerequisites and go through the Cloudflare and Supabase setup step by step." Approval covers the specified provisioning, additive migrations, integration setup and first release; destructive actions and primary-secret rotation remain manual owner operations.
- [x] Choose the Cloudflare account. Verified the owner's sole account `936a9645b96bf09e856bc35ab042e058` through authenticated CLI/API reads on 2026-11-16.
- [x] Owner verifies and activates Workers Paid. Owner explicitly confirmed activation of the USD 5/month plan on 2026-11-16. Billing status is owner-confirmed because the current OAuth login cannot read account subscriptions. Supabase, domain, build usage and optional services remain additional; retain execution limits and cost monitoring.
- [x] Owner selects GitHub account `wstejka` and requests a new private repository. Created `https://github.com/wstejka/asset-ledger`, renamed the unborn local branch to `master`, configured HTTPS `origin`, and pushed reviewed baseline commit `f89752c` on 2026-11-16. Verified remote visibility `PRIVATE`, default branch `master` and zero active Actions workflows. Local secret files and generated output were excluded; no force-push was used.
- [x] Create separate production and non-production Supabase projects. Owner confirmed Free for both; CLI inventory verified both belong to organization `asset-ledger`, ID/slug `tzffjfdhzdsfndepmbib`, and are `ACTIVE_HEALTHY` on PostgreSQL 17.12.0.000. Preview reference `uuzarnpwhugwbqymxxoz` is in Frankfurt; production reference `kiruoobulahahucgdkgy` is in Ireland. CLI inventory does not expose the billing tier, so Free remains owner-confirmed. Never rely on background traffic to prevent Free-project pausing.
- [x] Accept actual project regions. On 2026-11-16 the owner confirmed that the dashboard offered a continent selector and accepted automatic placement: production stays in Ireland, `eu-west-1`, and preview stays in Frankfurt, `eu-central-1`. Both satisfy the European-hosting requirement. No relocation or recreation is needed.
- [x] Initialize and record the Cloudflare `workers.dev` subdomain. Owner supplied `wstejka-936.workers.dev`; authenticated subdomain API returned HTTP 200 and `subdomain: wstejka-936` on 2026-11-16. Planned app origin is `https://asset-ledger.wstejka-936.workers.dev`. Production Worker was subsequently bootstrapped on 2026-11-18 with its public address disabled. A custom domain remains optional follow-up.
- [x] Owner creates/selects Google Cloud project. Owner supplied project name `AssetLedger`, project ID `assetledger-514919` and project number `390526905470` on 2026-11-16. These identifiers are owner-confirmed; no Google Cloud API access has been configured for the agent.
- [x] Configure separate production/non-production OAuth clients and provider settings in `assetledger-514919`. Consent and test user are configured. Owner confirmed correction of the production Google client and Supabase URLs and supplied a distinct preview Client ID on 2026-11-17. Owner has confirmed both providers and exact app URL allowlists. Preview sign-in passed on 2026-11-17; production sign-in remains in phase 3 after deployment. Client secrets go directly into the matching Supabase provider settings.
- [x] Create deployment credentials using native resource scopes. Verify actual Cloudflare token granularity; do not claim a token is limited to one Worker if only account-level Workers access is supported. Exclude DNS and billing permissions. Use a reviewed Workers Builds deployment token for each production build connection and separate credentials for manual preview uploads; use separate accounts if account-level access would otherwise expose unacceptable production access.
- [x] Record owner notification destination: wstejka@gmail.com, using the existing personal Google account already exercised by successful hosted preview sign-in. Selected when the owner delegated completion of phase 1 on 2026-11-18, following the proposed address in chat; no separate explicit address confirmation is claimed. No alerting service was added, no message was sent and delivery is not yet tested. Configure independent missed-run monitoring, build-failure delivery and test receipt in phase 4 before public release. Any new service, credentials and cost require the review already specified by this plan.

Exit evidence: approval reference, repository URL, account ID, project references, tiers, chosen public origin and notification destination. Record identifiers only.

### Resolved URL inputs for integration setup

These are configuration inputs; app origins become live only after the corresponding Workers are deployed.

- Production app origin: `https://asset-ledger.wstejka-936.workers.dev`.
- Initial preview app origin: `https://asset-ledger-preview.wstejka-936.workers.dev`.
- Production app OAuth callback for the production Supabase redirect allowlist: `https://asset-ledger.wstejka-936.workers.dev/auth/callback`.
- Initial preview app OAuth callback for the preview Supabase redirect allowlist: `https://asset-ledger-preview.wstejka-936.workers.dev/auth/callback`.
- Production Google OAuth authorized redirect URI, pointing to Supabase: `https://kiruoobulahahucgdkgy.supabase.co/auth/v1/callback`.
- Preview Google OAuth authorized redirect URI, pointing to Supabase: `https://uuzarnpwhugwbqymxxoz.supabase.co/auth/v1/callback`.

Use separate Google web OAuth clients for production and preview. Their client secrets belong in their respective Supabase provider settings. Start Google verification on the stable preview Worker origin. Version URL aliases need their own approved app callback allowlist entries and must preserve the same hostname through the PKCE round trip; they are not configured by these initial URLs.

### Google sign-in setup

Before each Supabase dashboard change, check the project header and reference. Production is `asset-ledger-production`, `kiruoobulahahucgdkgy`; preview is `asset-ledger-preview`, `uuzarnpwhugwbqymxxoz`. Earlier completion reports were initially assigned to preview, but the owner clarified on 2026-11-17 that both provider and URL edits were actually made in production. The checklist below records the corrected state.

- [x] Record Google Cloud project `assetledger-514919`, project number `390526905470`, named `AssetLedger`.
- [x] Configure Google Auth Platform consent and test user. Owner confirmed consent setup and addition of `wstejka@gmail.com` on 2026-11-16. The setup instructions specify app name `AssetLedger`, the owner's support/contact email, External audience, Testing status and only basic identity scopes, `openid`, email and profile. These dashboard settings are owner-reported and still require a working sign-in test after deployment. [Google consent configuration](https://developers.google.com/workspace/guides/configure-oauth-consent).

- [x] Create the initial Google web OAuth client. Owner supplied Client ID `390526905470-rq98vh2kiivf3k64eoilke9f99er08pm.apps.googleusercontent.com`. It was initially named/instructed as preview but its ID and secret were saved in production Supabase. Reuse it as the production client after correcting its Google settings; a second production client is not needed.
- [x] Correct the existing Google client for production. Owner confirmed on 2026-11-17: name `AssetLedger Production`, JavaScript origin `https://asset-ledger.wstejka-936.workers.dev`, and authorized redirect URI `https://kiruoobulahahucgdkgy.supabase.co/auth/v1/callback`; initial preview entries replaced, same Client ID and secret retained. Live OAuth verification remains pending. [Supabase Google setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).
- [x] Configure the production Supabase Google provider with the existing Client ID and secret. Owner confirmed these changes were made in `asset-ledger-production`, with Google enabled, nonce checks retained and users without email disallowed. Configuration is owner-confirmed; a live OAuth round trip still requires the deployed application and callback implementation.
- [x] Correct production Supabase Site URL to `https://asset-ledger.wstejka-936.workers.dev` and allow `https://asset-ledger.wstejka-936.workers.dev/auth/callback`. Owner confirmed the corrected production addresses and removal of the mistaken preview callback on 2026-11-17. This is owner-confirmed dashboard configuration; live OAuth verification remains pending.
- [x] Create a separate `AssetLedger Preview` Web application client in `assetledger-514919`. Owner supplied the new Client ID `390526905470-vnceh4d6j6muh579jut5vt18b8f6edm7.apps.googleusercontent.com` on 2026-11-17. Expected JavaScript origin is `https://asset-ledger-preview.wstejka-936.workers.dev` and Google redirect URI is `https://uuzarnpwhugwbqymxxoz.supabase.co/auth/v1/callback`. Preview settings were subsequently verified by provider API checks and the owner's successful Google round trip.
- [x] Configure the preview Supabase Google provider with the new preview client's ID and secret. Owner confirmed save in `asset-ledger-preview`, reference `uuzarnpwhugwbqymxxoz`, on 2026-11-17. Instructions specified Google enabled, nonce checks retained and users without an email disallowed. Configuration is owner-confirmed; live OAuth verification remains pending. The secret was entered directly in Supabase.
- [x] Configure preview Supabase Site URL to `https://asset-ledger-preview.wstejka-936.workers.dev` and allow `https://asset-ledger-preview.wstejka-936.workers.dev/auth/callback`. Owner confirmed these settings saved in preview `uuzarnpwhugwbqymxxoz` on 2026-11-17. Preview Google login subsequently passed on 2026-11-17.
- [x] Verify actual preview OAuth round trip. On 2026-11-17 the owner completed Google sign-in through Access and confirmed Dashboard with the expected account email. Preview version `40069ffe-61fc-4a38-adbd-9f506212bb01`, source `faf80a9`.
- [ ] Verify production OAuth round trip after production application deployment. Revisit publishing status before opening the MVP to users beyond the approved test audience.

## Prerequisites: CLI and Supabase setup

Complete this checklist within phase 1, after approval and before phase 2 implementation. Commands below are setup instructions, not a record of actions already performed. Run them from `/Users/wojciech.stejka/Documents/repos_priv/asset_ledger` unless stated otherwise. Browser login, installation, account creation and real credential entry are owner steps; the agent can verify versions and configuration afterward.

### 1. Install and verify local tools

- [x] Verify Git and the required Node toolchain. Checked 2026-11-16: Git 2.54.0, Node 26.13.0, npm 11.20.0; `npm ci` passed and installed the locked dependencies. No Node version manager is installed, but the existing Node matches `.nvmrc`, so setup can proceed without installing one. For future version switching, follow the official [nvm installation instructions](https://github.com/nvm-sh/nvm#installing-and-updating), reopen the terminal and confirm `command -v nvm` works. The `nvm` commands below apply only after that optional installation.

```sh
cd /Users/wojciech.stejka/Documents/repos_priv/asset_ledger
nvm install
nvm use
node --version
npm ci
npm ls astro @astrojs/cloudflare wrangler supabase --depth=0
npx wrangler --version
npx supabase --version
git --version
```

Expected locked tools at plan preparation are Node 26.13.0, Wrangler 4.156.0 and Supabase CLI 2.122.0. Both CLIs are already project dependencies; `npm ci` installs them. Do not run another starter, `supabase init`, or a global/latest CLI installation over this project. Existing `supabase/config.toml` must be preserved. [Supabase CLI installation](https://supabase.com/docs/guides/local-development/cli/getting-started).

- [x] Install and start a Docker-compatible container runtime. Verified 2026-11-16: existing Docker Desktop 4.99.0 and Docker Engine 29.9.3 respond successfully. Initial inspection found no containers or volumes, so no existing local Supabase data needed preservation. [Docker Desktop for Mac](https://docs.docker.com/desktop/setup/install/mac-install/) remains the reference if reinstalling. Confirm the server responds, not just the client executable:

```sh
docker version
docker info
```

- [x] Verify GitHub CLI installation. Existing `gh` 2.89.0 verified on 2026-11-16. Use its [official installation instructions](https://github.com/cli/cli#installation) if reinstalling. Do not install Homebrew solely to install the project-local Wrangler or Supabase CLI.
- [ ] If Supabase reports `EPERM` for `~/.supabase`, use the documented `SUPABASE_HOME` directory override in that terminal. For sandbox-only verification, this writable temporary location was tested with the installed CLI:

```sh
export SUPABASE_HOME=/private/tmp/asset-ledger-supabase-cli
mkdir -p "$SUPABASE_HOME"
chmod 700 "$SUPABASE_HOME"
npx supabase --version
```

For normal owner use, prefer the default OS credential store and home location. A temporary CLI directory is disposable and may contain fallback credentials after login; do not commit, share or upload it. Keep the same override for all commands in that setup session. Never change `HOME` to work around permissions. [Supabase login and credential storage](https://supabase.com/docs/reference/cli/supabase-login).

### 2. Authenticate Cloudflare and GitHub

- [x] Owner signs into the intended Cloudflare account in the browser, then performs local CLI login and verifies the resulting account ID. Verified on 2026-11-16 using the standard callback flow and OS keychain; account `936a9645b96bf09e856bc35ab042e058` is the sole available account.

```sh
npx wrangler login
npx wrangler whoami
```

If the browser cannot reach the local OAuth callback, the installed Wrangler also supports `npx wrangler login --device`. If an injected `CLOUDFLARE_API_TOKEN` is already present, verify which credential/account Wrangler actually uses before deploying. Local owner OAuth is separate from the scoped token used by Cloudflare Workers Builds. Do not copy local OAuth credentials into build settings. [Wrangler authentication commands](https://developers.cloudflare.com/workers/wrangler/commands/general/).

- [x] Owner authenticates GitHub CLI and configures HTTPS Git authentication. Browser authentication completed as `wstejka` on 2026-11-16; HTTPS Git protocol configured and authenticated profile verified through the GitHub API. Ignore injected `GITHUB_TOKEN`/`GH_TOKEN` for these owner-session commands.

```sh
gh auth login --hostname github.com --git-protocol https --web
gh auth status
gh auth setup-git
```

Use the intended repository owner account. For an organization, complete any required SSO authorization. Authentication alone does not create a repository or push files; complete those approved phase 1 steps separately. [GitHub CLI login](https://cli.github.com/manual/gh_auth_login).

### 3. Configure and start local Supabase

Local Supabase runs on the Mac and does not require a hosted Supabase account or `supabase login`. Hosted authentication and project linking are separate tasks below.

- [x] Review `supabase/config.toml` before starting. Set local `project_id` to `asset-ledger` on 2026-11-16 after confirming no containers/volumes existed. This ID identifies local containers, not a hosted project reference.
- [x] Change local `[auth]` URLs from the starter's port 3000 to the actual app origin. Set `site_url = "http://localhost:4321"` and `additional_redirect_urls = ["http://localhost:4321/auth/callback"]` on 2026-11-16. Keep the browser on `localhost` throughout OAuth. The local Supabase API itself can still use `127.0.0.1:54321`.
- [ ] Keep the configured PostgreSQL major version, currently 17, aligned with hosted projects. Preserve the local email-confirmation behavior needed by the starter smoke tests; it is separate from production Google-only auth. Do not enable unrelated providers or services to make a check pass.
- [x] Start the existing local stack. Completed successfully on 2026-11-16; local app smoke confirms the API and auth service are reachable.

```sh
npx supabase start
npx supabase status
```

The first start downloads container images and can take several minutes. Inspect status privately because it may print local API keys and database credentials. Expected defaults are API `http://127.0.0.1:54321`, Studio `http://127.0.0.1:54323` and database port 54322; use the actual reported addresses if the config differs. No real portfolio data belongs in this stack. [Local Supabase workflow](https://supabase.com/docs/guides/local-development/cli/getting-started).

- [x] Populate ignored `.dev.vars` from `.env.example`. Created `.dev.vars` and `.env` on 2026-11-16 with the local API URL and anon key; confirmed both are ignored and have mode 600. No hosted or privileged credentials were copied into the app inputs. Removed temporary raw startup/status files after extracting local app values.
- [x] Verify the local app connection and starter auth flow. On 2026-11-16, the production build passed, the local production preview started on port 4321, and all eight `npm run smoke` checks passed against the disposable local database. This verifies starter password auth, not Google OAuth, portfolio RLS or daily jobs. `ASTRO_TELEMETRY_DISABLED=1` avoids a sandbox-only write to Astro's global preferences directory; route Wrangler logs to an allowed local path when running within the sandbox.
- [ ] Stop local services with `npx supabase stop` when finished. For repeat work, start them again from the same project. `db reset` and `stop --no-backup` can discard local test state; use them only deliberately against disposable local data.

If startup fails, first check `docker info`, container health, free disk/memory and whether another project occupies ports 54320–54327. Stop the conflicting local stack or change this project's ports consistently; do not kill unrelated containers. Keep Studio and database ports on the local machine. A hosted project cannot fix a missing local container engine.

### 4. Create/select and link hosted Supabase projects

- [x] Select the organization and setup tier. Owner chose Free for both projects; organization `asset-ledger` created and verified by CLI on 2026-11-16, ID/slug `tzffjfdhzdsfndepmbib`. No paid plan was enabled.
- [x] Create `asset-ledger-preview` and `asset-ledger-production` in organization `asset-ledger`. Owner reports both on Free. Verified on 2026-11-16: preview `uuzarnpwhugwbqymxxoz`, Frankfurt `eu-central-1`; production `kiruoobulahahucgdkgy`, Ireland `eu-west-1`; both `ACTIVE_HEALTHY`, PostgreSQL 17.12.0.000. Both match local PostgreSQL major 17. Owner accepted the actual regions after continent-based automatic placement; database passwords remain with the owner. No paid upgrade was enabled by the agent.
- [ ] For each project, copy its Project URL and publishable/anon key from the project's connection/API key settings into the corresponding secure setup inputs for phase 2. Keep the project reference, database password, user access token and API keys distinct. The first identifies a project, the second authenticates database administration, the third authenticates CLI management operations, and the app key works with user sessions and RLS. Privileged job access is configured separately.
- [x] Owner authenticates the Supabase CLI. Verified on 2026-11-16 as `wstejka`; authenticated account, project and organization queries succeeded. Initial inventory returned no organizations or hosted projects. Do not pass a literal token as a command-line argument:

```sh
npx supabase login
npx supabase projects list
```

The default Management API request initially returned a transport error. This environment successfully completed read-only queries with the following per-command settings, without disabling TLS verification:

```sh
SUPABASE_API_MAX_RETRIES=0 NODE_USE_SYSTEM_CA=1 npx supabase whoami --output-format json --dns-resolver https
SUPABASE_API_MAX_RETRIES=0 NODE_USE_SYSTEM_CA=1 npx supabase orgs list --output-format json --dns-resolver https
SUPABASE_API_MAX_RETRIES=0 NODE_USE_SYSTEM_CA=1 npx supabase projects list --output-format json --dns-resolver https
```

Use the working system-CA/resolver settings for subsequent setup commands in this environment. Retry limits were set to zero for diagnosis; decide bounded retry behavior explicitly before write operations rather than repeating project creation blindly. The successful combined settings do not establish whether DNS, certificate trust or a transient network condition caused the initial failure. [Supabase transport-error troubleshooting](https://supabase.com/kb/troubleshooting/supabase-cli-transport-error-antivirus-firewall-tls-interception).

Confirm both intended project references are visible. A future automated migration runner could use an injected `SUPABASE_ACCESS_TOKEN` instead of interactive login; this plan keeps migrations in the owner-controlled setup/release session. This management credential is never the app's `SUPABASE_KEY`.

- [x] Link preview first. `supabase link` succeeded on 2026-11-16 for `uuzarnpwhugwbqymxxoz`. Verified the exact reference in ignored `supabase/.temp/project-ref`; a fresh project list reports preview `linked: true` and production `linked: false`. No migrations were applied. This verifies Management API linkage, not direct SQL/password connectivity, RLS or Google OAuth.

```sh
export SUPABASE_PROJECT_REF=uuzarnpwhugwbqymxxoz
npx supabase link --project-ref "$SUPABASE_PROJECT_REF"
```

Enter the database password only through the CLI's secure prompt or protected environment injection. Linking does not create tables, migrate data or configure Google OAuth. A checkout has one active link: before production work, explicitly relink to the production reference and verify it again. Use a separate clean setup session for each environment. Never infer the linked target from the local `project_id`.

- [ ] Run `npx supabase db push --dry-run` only after migrations exist and the target is verified. Apply migrations in phase 3 for preview and phase 7 for production. Do not use `supabase db pull` to replace this project's planned schema unless adopting an existing remote schema is an explicit reviewed change.
- [ ] Configure hosted Auth settings separately in each project: set the environment's Site URL and exact `/auth/callback` allowlist, enable Google, and paste that environment's Google Client ID/Secret into the provider configuration. Copy Supabase's provider callback to Google Cloud's authorized redirect URI. Follow phase 3 for exact URL distinctions and PKCE implementation. Local `config.toml` edits do not automatically update hosted dashboard settings; do not push all local auth settings to production.
- [ ] For optional Google login against local Supabase, add `[auth.external.google]` to local `config.toml` with `enabled = true` and client ID/secret references such as `env(SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID)` and `env(SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET)`. Put those values in the ignored CLI `.env` input or securely injected environment, never in TOML. Add `http://127.0.0.1:54321/auth/v1/callback` to the development Google OAuth client and `http://localhost:4321/auth/callback` to local auth redirects. Restart the local stack after configuration changes and verify the pinned CLI loads the secret inputs. Never reuse the production OAuth secret for local testing.

Exit evidence: tool versions, working Docker server, confirmed Cloudflare/GitHub identities, local API/Studio reachability, passing local app connection, hosted references and verified preview link. Record only pass/fail and non-secret identifiers. Leave incomplete prerequisite checkboxes open.

## Phase 2: Worker configuration and secrets

Local configuration completed on 2026-11-17. Preview Access and build-token provisioning subsequently completed, with successful hosted deployments on 2026-11-18. Alert delivery remains open. Remote execution evidence is recorded in the dated checkpoints below.

- [x] Configure app Workers `asset-ledger` and named `asset-ledger-preview` in root `wrangler.jsonc`. Production Version URLs are disabled; preview Version URLs are enabled. Account, assets, compatibility date/flag and observability are explicit. Both generated build targets were checked.
- [x] Add `workers/jobs/index.ts` and its separate `wrangler.jsonc` with targets `asset-ledger-jobs` and `asset-ledger-jobs-preview`. Both have no public route, empty crons and `JOBS_ENABLED=false`. This is a disabled scheduled-handler scaffold, not implemented daily ingestion/calculation; it throws if enabled prematurely.
- [x] Configure each environment's variables and bindings. Add runtime app environment/origin/project-reference checks and `check:worker-build` validation of generated target/name/account. Reject preview using production URL/ref, production configuration on a preview host and privileged/malformed app keys. Unknown/missing app configuration returns HTTP 503 without exposing credentials.
- [x] Preserve `astro:env/server` and document `SUPABASE_KEY` as publishable/legacy anon. App runtime configuration is validated before auth handling. Remote secrets are not installed by this local change.
- [x] Keep the Supabase HTTPS client for the app; no direct PostgreSQL driver, Hyperdrive, D1, KV or R2 was added. The disabled jobs scaffold has no database client/capability yet; HTTPS job access remains phase 4 work.
- [x] Disable unused adapter defaults through `session: false` and `imageService: "passthrough"`. Generated production and preview configs have no KV namespaces or Images binding. Existing Supabase cookie auth still passes the local smoke.
- [x] Preserve ignored secret patterns and add value-free `.dev.vars.example` files for the app/jobs. Local app `.env`/`.dev.vars` now explicitly use `APP_ENV=local` and retain local Supabase credentials, mode 600. Local inputs were not retargeted to hosted projects.
- [x] Document environment names, project references and commands in `docs/reference/contract-surfaces.md`, README and agent guidance. Add deployment guard tests and the build-artifact verification command.

Verification: lint, Astro diagnostics and all eight deployment tests passed. Separate production/preview app builds and all four app/jobs dry-runs passed. Generated preview artifacts fail production target verification as intended. All eight local starter auth smoke checks passed. Local workerd invoked the disabled scheduled entrypoint successfully. No local app key was found in bundled code, static assets or dry-run upload artifacts. Astro copies `.dev.vars` to ignored `dist/server/.dev.vars` for local preview; this input is outside client assets and was restricted to mode 600. Do not publish whole build-directory archives as static assets.

Credential placement:

- App Workers receive only their own `SUPABASE_URL` and public/anon `SUPABASE_KEY` as runtime Workers Secrets. User cookies and RLS authorize portfolio operations.
- Jobs Workers receive their own `SUPABASE_URL` and a narrowly scoped job capability. Prefer a reviewed database role/RPC grant restricted to ingestion, run records and valuation publication. Prove its authentication path under workerd before adopting it. If the MVP requires a Supabase secret/service-role key, name it `SUPABASE_JOB_KEY`, document that it bypasses RLS and grants broader access, and require owner acceptance before provisioning. It must exist only in the jobs environment and a protected setup context.
- Google client secrets live in the corresponding Supabase provider configuration. They do not belong in the browser bundle, app source or Cloudflare build variables.
- Cloudflare Workers Builds uses its configured deployment API token. Review the generated token or supply a scoped custom token in Cloudflare build settings. Keep runtime app/job secrets in Workers Settings > Variables & Secrets, separate from Settings > Build > Build Variables and Secrets. Migration credentials, including `SUPABASE_ACCESS_TOKEN` and `SUPABASE_DB_PASSWORD`, stay in the owner-controlled migration session. No production credentials are stored in GitHub Actions secrets or issued to PR builds.
- Local app secrets use ignored `.dev.vars`; job secrets use ignored `workers/jobs/.dev.vars`. Local integration tests use disposable Supabase values; trusted manual preview tests use isolated preview values. Cloudflare build checks must not require privileged runtime or migration credentials. Application runtime secret values must not be embedded into static assets.

For first creation, use Wrangler's supported `--secrets-file` with a temporary JSON file supplied through a protected setup process, with file permissions restricted to the executing user. JSON avoids dotenv interpolation surprises. Do not paste values into shell arguments or logs. Remove temporary files after the command, including on failure. Keep the required production values in Workers Secrets for subsequent releases. Ordinary secret-put operations can deploy a version; treat them as release mutations, not harmless configuration reads. [Workers Secrets](https://developers.cloudflare.com/workers/configuration/secrets/).

Named app environments must be selected while building. `CLOUDFLARE_ENV=preview npm run build` selects preview; setting the variable only at deploy/preview time does not retarget an existing build. Inspect `.wrangler/deploy/config.json` and its referenced generated config for the expected name and bindings before every upload. [Cloudflare environments](https://developers.cloudflare.com/workers/vite-plugin/reference/cloudflare-environments/).

Exit evidence: reviewed config diff, ignored secret paths, resolved names and project-reference checks for both environments.

## Phase 3: Supabase and Google integration

- [x] Create the additive purchases migration `20261117190000_create_purchases.sql`. Table `public.purchases` enables RLS with separate authenticated SELECT/INSERT/UPDATE/DELETE policies. Ownership defaults to auth.uid(); both UPDATE conditions protect ownership. Anonymous/PUBLIC grants are revoked. Applied locally and to preview on 2026-11-17.
- [ ] Add and test job-run, inflation and valuation tables/grants with phase 4 implementation. Their isolation is not proved by purchase-policy tests; no job capability, view or RPC was introduced here.
- [x] Apply the purchases migration to the initially empty local public schema, then preview after an explicit dry-run. Verify user A, user B and anonymous CRUD directly through Supabase REST. Twenty-five checks passed locally and twenty-five on preview, including forged inserts, ownership transfer, upsert takeover and intact data after denied mutations. Preview migration history matches `20261117190000`; RLS and four policies independently confirmed in PostgreSQL. Future job/RPC/view grants remain a separate review.
- [x] Implement Google OAuth initiation and `/auth/callback` with PKCE code exchange through the existing per-request SSR client. Use a fixed `/dashboard` success destination, reject return-path parameters, handle denial/unverifiable codes and preserve session cookies through the redirect. Implemented 2026-11-17; preview Google round trip passed by owner confirmation. Production round trip remains pending; local and hosted-preview expiry-refresh verification subsequently passed.
- [x] Configure Google's authorized redirect URI as `https://<supabase-project-ref>.supabase.co/auth/v1/callback`, copied from that project's provider page. This URI is different from the app's `/auth/callback`. Add the corresponding local Supabase callback only to the development client when testing the local stack. [Google provider setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).
- [x] Configure production Supabase Site URL to the exact production origin, and Redirect URLs to `<production-origin>/auth/callback`. Configure preview separately with exact approved preview aliases and local callback URLs. Prefer explicit aliases over broad wildcard access; never add preview hosts to production auth configuration. [Supabase redirect configuration](https://supabase.com/docs/guides/auth/redirect-urls).
- [x] Keep OAuth on the stable preview hostname so the PKCE verifier cookie is present. Login initiated on a Version URL redirects to APP_ORIGIN before setting cookies; callback returns to the same stable origin. Owner completed this round trip through Access. Per-alias callbacks remain unconfigured.
- [x] Apply cookie and cache response headers from the installed `@supabase/ssr` callback API. Local workerd integration verifies real expired-token refresh, rotation, two-user identity isolation, failed-refresh recovery and private/no-store response headers. Hosted Google logout passed by owner confirmation. Owner subsequently confirmed hosted Secure cookie attributes and post-idle Google session refresh on 2026-11-18. Do not cache personalized HTML or `Set-Cookie` at Cloudflare. [SSR session and caching guidance](https://supabase.com/docs/guides/auth/server-side/advanced-guide).
- [x] Decide the starter password endpoints' final behavior. Google is the hosted sign-in UI. Password signin/signup APIs return 404 outside local mode; signup pages redirect to signin. Password fixtures remain local-only and the smoke script rejects non-loopback hosts.
- [x] Validate server identity through request-scoped getUser() and enforce purchases ownership with RLS. Concurrent refresh checks preserve two independent identities; no single-session restriction was introduced. Cross-device Google usage and future portfolio API routes still require their own acceptance checks.

Migration sequence after local validation, in a clean setup context with environment-specific credentials injected securely:

```sh
npx supabase link --project-ref "$SUPABASE_PROJECT_REF"
npx supabase db push --dry-run
npx supabase db push
```

Before the final command, compare the linked reference with the intended environment, review pending SQL and confirm a recovery path appropriate to the chosen tier. Do not use `db reset` remotely. Use the same reviewed migration set in preview and production, without production seed data. [Supabase CLI](https://supabase.com/docs/reference/cli/supabase-db-push).

Exit evidence: redacted provider URL configuration, successful Google round trip, refreshed/logged-out session checks and passing cross-user RLS cases.

## Phase 4: daily jobs, GUS and calculation safeguards

- [ ] Implement a separate `scheduled` handler. Share calculation/domain modules with the app. The Astro fetch entrypoint cannot run the daily task by adding a cron expression alone.
- [ ] Fetch the user-selected [GUS monthly table](https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-pot-inflacja-/miesieczne-wskazniki-cen-towarow-i-uslug-konsumpcyjnych-od-1982-roku/). Verify its current downloadable format and redirects from Cloudflare egress. Select only `Analogiczny miesiąc poprzedniego roku = 100`. Keep the final source URL, fetched timestamp, dataset version/hash and publication information when available. Do not substitute month-to-month CPI or assume the page remains parseable.
- [ ] Validate month coverage for supported purchases from 2014-11-15, uniqueness, numeric precision and index-to-inflation conversion before publication. Handle decimal commas, revised observations, absent months, schema changes, HTML error responses, timeouts and unexpected content types. Preserve the last valid dataset on any error and expose unavailable/incomplete results according to the PRD.
- [ ] Set explicit fetch timeouts and bounded retries with backoff for transient network errors, 429 and 5xx responses; respect Retry-After where available. Avoid retrying malformed datasets as if they were valid. Record failed attempts and alert the owner when retries exhaust.
- [ ] Run production valuations at 02:00 UTC with recovery slots at 03:00 and 04:00 UTC. Derive the valuation date from the invocation's scheduled time in `Europe/Warsaw`. Never derive it from the UTC date substring. Preview retains its single 02:00 UTC trigger. [Cron configuration and propagation](https://developers.cloudflare.com/workers/configuration/cron-triggers/).
- [ ] Cover the local-midnight gap through stale-date detection on reads and immediate recalculation after add/edit. If the current date cannot be calculated, retain the purchase but mark its interest unavailable and the total incomplete. Do not label yesterday's values as today's.
- [ ] Persist run ID, scheduled/start/end timestamps, source-check success, dataset version, algorithm version, Warsaw valuation date, counts and completion/failure state. Use database-backed overlap control with expiry, idempotent writes and revision checks so a batch cannot overwrite a more recent purchase edit. Publish complete results transactionally or through a staged version switch. Never present a partial batch as complete.
- [ ] Test realistic batch sizes in workerd and measure CPU, memory, subrequests and duration. Split work into bounded batches if needed; document resumption/checkpoints and retry behavior. Do not add Queues or another service without updating this plan and reviewing its cost.
- [ ] Resolve PRD calculation acceptance before enabling production jobs: relevant ROS/EDO/ROD rules, publication-month selection, leap day, anniversary/maturity, deflation, half-grosz rounding, purchase today and missing CPI. Compare capital and interest separately against PKO within 0.1%, with exact 0.00 when PKO is zero.
- [ ] Configure independent missed-run detection in S-08 without GitHub Actions. Owner selects a cron/uptime monitoring service and notification destination in phase 1. Give it a status-only HTTPS endpoint or heartbeat that contains no portfolio data and uses a dedicated monitor credential if needed. By 04:30 UTC, it must detect a missing completed daily run/current Warsaw valuation date, and alert the owner. Test a deliberately missing heartbeat and notification delivery. Until this integration is configured, record monitoring as blocked; a second cron in the same Worker is not independent detection of a platform/scheduler outage.
- [ ] Record the 24-hour freshness limit honestly. Daily polling can approach 24 hours before processing even starts; an outage or missed schedule can exceed it. Preserve daily polling as approved, alert on a missed check and provide a controlled retry. If a strict maximum is required under failures, block full MVP acceptance until the owner approves a more frequent check/recovery mechanism or a revised guarantee. Do not silently claim retries make a once-daily schedule a hard SLA.

Local scheduled-handler test, using only disposable/local Supabase credentials:

```sh
npx wrangler dev --config workers/jobs/wrangler.jsonc --env preview --test-scheduled --port 8788
```

In a second terminal:

```sh
curl --fail 'http://localhost:8788/__scheduled?cron=0+2+*+*+*'
```

Assert database completion and duplicate-invocation behavior; an HTTP 200 alone is insufficient. Use the same invocation path with controlled times for date-boundary cases. The Astro app continues to use `npm run dev` and `npm run preview`.

Exit evidence: fixture results, PKO comparison, CPU measurements, source retrieval from preview, completed and failed run records, alert delivery and repeat-run safety.

## Phase 5: local validation and isolated preview

- [ ] Use the stable preview origin behind Cloudflare Access. The preview test should check the dashboard, purchase API and OAuth callback without a session, confirm Version URLs are disabled, and verify Google OAuth and a synthetic purchase with the owner. Coordinate any shared preview mutation through the lock in phase 6.
- [ ] Use the locked toolchain and run the checks below. Local Supabase requires Docker. Fix failures before proceeding; do not upgrade dependencies merely to follow newer examples.

```sh
nvm use
npm ci
npx wrangler --version
npx astro sync
npm run lint
npx astro check
```

- [ ] Start disposable local Supabase and configure ignored app/job development secrets. Run `npm run build`, then `npm run preview -- --port 4321`. While that server runs, execute `BASE_URL=http://localhost:4321 npm run smoke`. Keep this existing password-flow smoke confined to local Supabase while adapting it to the final Google-only app. Add targeted OAuth/session, RLS and job verification; the starter smoke does not cover them.
- [ ] Build preview in a clean workspace, inspect the generated target and dry-run the app bundle. Separately dry-run the job configuration:

```sh
CLOUDFLARE_ENV=preview npm run build
npx wrangler deploy --dry-run
npx wrangler deploy --config workers/jobs/wrangler.jsonc --env preview --dry-run
```

- [x] Bootstrap a maintenance-only preview Worker so Access can be configured before functional code. On 2026-11-17, deployed `workers/maintenance/wrangler.jsonc` to `asset-ledger-preview` with no bindings/secrets and Version URLs disabled. Version `e89880c0-a823-400e-bcb4-0ac73b8c4650`; live HTTPS check returned the exact maintenance response, HTTP 503 and `Cache-Control: no-store`. This is not an application or MVP deployment.
- [x] Owner completes Zero Trust organization onboarding. Access login redirects independently identify `gentle-mountain-cb73.cloudflareaccess.com`. Owner was instructed to select Zero Trust Free; billing has not been independently queried.
- [x] Owner configures Worker-level Cloudflare Access on `asset-ledger-preview`, All traffic. Anonymous HTTPS requests return 302 to the account's Access login. Owner confirmed successful authentication and the expected maintenance response on 2026-11-17. Recheck stable and Version URLs after application deployment. [Worker Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/).
- [x] Deploy the authentication-only preview app behind verified Access. Published commit `faf80a9` as version `40069ffe-61fc-4a38-adbd-9f506212bb01` on 2026-11-17. Runtime secrets are only the preview Supabase URL and publishable key; temporary input removed. Stable home, signin and callback anonymously redirect to Access. Owner Google round-trip, browser reload persistence and logout/protected-route denial passed on 2026-11-17. Expired-token refresh subsequently passed locally and on hosted preview, as recorded below.
- [ ] Confirm the preview Supabase reference, Access protection, OAuth redirect, RLS isolation, assets, refresh behavior and failure states. Use synthetic data in shared preview and separate projects for incompatible branch rehearsals.
- [ ] Rehearse preview job execution without a public job endpoint. Follow the [S-05 preview rehearsal](#s-05-preview-cron-rehearsal) for the temporary schedule, the same-day recovery and the empty-schedule readback.

Historical rehearsals below recorded both the stable hostname and Version URLs that were available at the time. The new pipeline uses the stable hostname with Version URLs disabled. [Version URLs and Access](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/)

Exit evidence: green local checks, preview version/URL, project-reference assertion, denied anonymous preview access, successful provider round trip and recovery rehearsal.

### S-01 preview release, 2026-11-20

- Candidate `e017025` contains the portfolio dashboard, purchase API and valuation engine. Build the candidate in a clean checkout with `CLOUDFLARE_ENV=preview npm run build`. Confirm `npm run check:worker-build -- preview` and dry-run Wrangler with `--config dist/server/wrangler.json`. The generated file already selects the preview environment.
- Baseline verified before release. The fixed Supabase project `uuzarnpwhugwbqymxxoz` has migration `20261117190000`, owner RLS enabled and four owner policies. The database dry-run lists one migration, `20261120120000_purchase_valuation.sql`, and zero seeds or roles. Review nullable snapshot columns, the per-owner unique submission key, the snapshot invalidation trigger and both authenticated RPCs.
- The stable Worker `asset-ledger-preview` serves version `afa6067a-598e-431c-a939-d819e7bbf189` at 100% before release. Its two runtime secrets are named `SUPABASE_URL` and `SUPABASE_KEY`. Anonymous requests to the stable dashboard and API return HTTP 302 to Cloudflare Access.
- After owner release approval, apply the reviewed migration to the verified preview link. Re-read migration history, grants and RLS. Run `npm run test:rls:preview` and `npm run test:purchases:preview` with synthetic accounts. Deploy the verified app bundle on the stable preview Worker using its generated configuration and the existing runtime secrets. Re-read active version and Access on the stable origin and the new Version URL. Record the outcome in the [S-01 report](../archive/2026-11-19-add-purchase-with-current-interest/verification.md). [Cloudflare configuration and secrets](https://developers.cloudflare.com/workers/wrangler/configuration/#secrets)
- For code recovery, roll back the preview Worker to `afa6067a-598e-431c-a939-d819e7bbf189` using the same verified preview configuration. Confirm the active version, Access and the sign-in flow after rollback. Keep the additive schema in place so legacy code can keep using its existing columns and owner policies. If the CPI dataset is at fault, deploy a compatible Worker build with the prior verified dataset and check the dataset version returned by GET. Existing first-valuation snapshots retain their versions. [Cloudflare rollback procedure](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
- The owner approved the preview-only release on 2026-11-20. Preview migration `20261120120000` passed schema readback, 25 RLS checks and 14 RPC checks. Deployment `e1f21621-ce37-4652-9a25-42df569fbaaa` serves commit `e017025` as version `91c61514-14f5-40d0-8a5b-6c3cb548fed2` at 100%. Anonymous dashboard, API and sign-in requests reach Access on both preview hostnames. The owner accepted the browser flow on two devices and confirmed separate PKO passes for principal and interest in the [S-01 report](../archive/2026-11-19-add-purchase-with-current-interest/verification.md). A push or merge to `master` triggers the two production Builds connections and has its own release procedure.

### Wspólny odbiór preview i wydanie produkcyjne S-01 i S-02

Właściciel odebrał wspólny przebieg na preview dla `8a3724a`: zapis zakupu oraz aktualizację listy i podsumowania. Dowód odbioru, sprawdzone warunki startu i kolejność działań zapisano w [planie wydania S-01 i S-02](s01-s02-production-release.md).

## Phase 6: Cloudflare-managed deployment after push to master

Workers Builds connects `master` to `asset-ledger-preview`. In the dashboard, Cloudflare calls this the production branch of the connected preview Worker. The separate `asset-ledger` and `asset-ledger-jobs` production Build connections stay paused after the cutover. The [configuration template](cloudflare-builds-config.template.json) shows all connections paused so the operator can review each before switching. [Cloudflare branch control](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/)

### Preview cutover checklist

1. Record the current Build settings, queued and running builds for each connection, active Worker version IDs, Access, Version URLs, schedules and the migration history of both Supabase projects. Compare after cutover with the same sources.
2. Rehearse the hosted credential and read path on an existing trusted non-`master` branch with `npm ci` and `npm run probe:preview-release`, after setting `PREVIEW_PROBE_BRANCH` to that branch. Review the temporary connection and token scopes before running. The native Builds user token and the two individual Wrangler tokens must have no production write access. Grant the latter only to the existing preview app and preview jobs Workers respectively. The probe performs dry-runs and readback of the existing targets. If Builds accepts only a token that can write production, stop before enabling the connection. [Build token settings](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/#api-token)
3. Coordinate with S-05 and S-07 before taking over shared preview. Wait until the catalog rehearsal is finished, its synthetic-state cleanup and hosted evidence are recorded, and its migration files and catalog-aware app and jobs code are in the release SHA on `master`. The database already includes S-07 migration timestamps `20261121180000` through `20261121180003`. A checkout lacking those files must fail the migration gate, even if its build succeeds. Compare the existing S-07 Worker and the catalog-aware pair before and after cutover. The catalog Worker's deployment and schedule belong to S-07. [S-05 rehearsal](#s-05-preview-cron-rehearsal)
4. Pause the two production Build connections **before pushing or merging this change to `master`**. Read back that both are paused and wait for every queued or running build to become terminal. Snapshot both production versions and migration history again after draining. Leave those connections paused during later recovery as well. [Prior pause and drain evidence](#coordinated-rollback-verified-paused-checkpoint-2026-11-18)
5. Load the preview Session pooler connection for port 5432 into `PREVIEW_SUPABASE_DB_URL` from protected storage and run `npm run lock:preview-release -- bootstrap` once as the migration operator for preview. Confirm `npm run lock:preview-release -- status` returns `null`. The bootstrap schema is confined to the preview database and sits outside the application migration directory.
6. Set the paused preview connection to the template, then configure `PREVIEW_SUPABASE_DB_URL`, `PREVIEW_APP_CLOUDFLARE_API_TOKEN`, and `PREVIEW_JOBS_CLOUDFLARE_API_TOKEN` as Build secrets. Use a repository-read credential in `ASSET_LEDGER_GITHUB_READ_TOKEN` only if the runner cannot read the private repository's live `master` through Git. Keep all production credentials local to the release operator. Recheck preview Access and verify Version URLs are disabled for both Workers. After the probe and catalog prerequisites are confirmed, enable automatic builds for the preview connection alone and confirm the first merge triggers it.
7. Check the build log for `PREVIEW_RELEASE_RECEIPT`. Record its full SHA, Cloudflare build ID, both version IDs, migration filenames and Access result. Compare both preview Worker IDs and tags with live readback. Compare production with the pre-merge snapshot. Run the owner browser checks on the stable preview origin and read the active preview pair before and afterwards.

The deploy command acquires a durable lock before resolving the live branch head and checking Supabase history. It checks the history prefix and exact dry-run, applies only reviewed migration files, verifies the schema and reads both Workers before publication. Jobs publish before app. A skipped obsolete build emits no release receipt. Retry the current SHA after reconciliation. The importer and other manual preview operations must hold the same lock until changes and readback are complete.

### Historical production Builds setup

The following checklist records the earlier bootstrap and acceptance. Phase 6 above defines the current cutover procedure.

Cloudflare Workers Builds is the only automatic deployment runner. Each push to `master` triggers a build, including a direct push and a merged PR. A failing build must stop that Worker's deployment. [Cloudflare production branch controls](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/).

- [x] Before publishing the initial repository, disable the starter `.github/workflows/ci.yml` so it does not start GitHub Actions runs. Moved it to `.github/disabled-workflows/ci.yml` on 2026-11-16, preserved local check scripts and updated README/agent guidance. At that checkpoint there was no active GitHub Actions workflow directory. The starter remains disabled.
- [x] Owner installs/configures the Cloudflare Workers & Pages GitHub App for `wstejka/asset-ledger`. Owner confirmed repo access on 2026-11-17 after instructions to use Only select repositories and this repository only. This is owner-confirmed and does not establish a build connection.
- [x] Authorize the owner's GitHub identity when connecting the repository from Cloudflare. Owner confirmed Cloudflare Workers and Pages is listed under Authorized GitHub Apps on 2026-11-18. This is separate from app installation; `gh auth login` alone does not connect Cloudflare. Organization-owned repositories may also require organization approval. [GitHub integration setup](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/github-integration/).
- [x] Bootstrap `asset-ledger` and `asset-ledger-jobs` for Builds with public ingress disabled, no production Supabase secrets, and jobs disabled. Then open each Worker's Settings > Build, connect `wstejka/asset-ledger`, and select `master`. Owner explicitly requested push-triggered checks/deployments on 2026-11-18; this pipeline checkpoint precedes public MVP activation. Public app activation and cron remain gated by phase 7.
- [x] Set the root directory to the directory containing this app's `package.json`. Use `/` if `asset_ledger` is the repository root; use `asset_ledger` only if the repository contains the parent workspace. Verify the actual remote layout. Both Worker connections use this same package root so shared modules and the lockfile are available.
- [x] Pin Node 26.13.0 through `.nvmrc` and, if needed, `NODE_VERSION=26.13.0` in build variables. Verify the first build log reports the intended version. Use the repository's pinned Wrangler. [Build image version settings](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/).
- [x] Add the initial `verify:cloudflare` npm script: Astro sync, lint, Astro diagnostics, deployment-isolation tests and OAuth validation tests. Both hosted builds passed it for 95f3be5.
- [ ] Extend verification with calculation fixtures and job behavior tests alongside phase 4 implementation before full MVP release. Keep Docker-based local Supabase, RLS and session smoke checks outside Workers Builds; lint/build results do not replace them.
- [x] Configure the `asset-ledger` connection with build command `npm ci && npm run verify:cloudflare && npm run build && npm run check:worker-build -- production` and deploy command `npx wrangler deploy`. Leave `CLOUDFLARE_ENV` unset. Verify generated deployment config selects `asset-ledger` and the production Supabase reference before publishing.
- [x] Configure the `asset-ledger-jobs` connection with build command `npm ci && npm run verify:cloudflare && npx wrangler deploy --config workers/jobs/wrangler.jsonc --env "" --dry-run` and deploy command `npx wrangler deploy --config workers/jobs/wrangler.jsonc --env ""`. Verify Cloudflare uses this explicit config and the Worker name matches the connection. The cron remains disabled until phase 7 acceptance.
- [x] Review each connection's deployment token and build-only variables. Runtime Supabase secrets stay attached to the corresponding Worker; do not copy the job key, Google secret or database password into build variables. If the Astro build genuinely needs a Supabase URL/public key, use the intended non-privileged pair and inspect the output for unintended embedding. [Workers Builds settings](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/).
- [x] Disable automatic preview builds on both production connections. This preserves the reviewed separate preview Worker/Supabase design. Publish trusted previews manually through phase 5 commands for now. Do not accept default `wrangler preview` behavior or use production settings for branch code without a separate review of isolation.
- [x] Initially trigger both connections on every `master` push. Add watch-path filtering only after verifying shared modules, migrations, lockfile and configuration changes trigger every affected Worker.
- [x] Keep migrations manual and reviewed before pushing code that depends on them. Apply additive migrations to preview and then production using phases 3 and 7. Do not run database migrations independently in both build connections. Record the required migration version and make incompatible application readiness fail clearly.
- [x] Treat the two connections as independent releases with no guaranteed order or atomicity. Each may succeed while the other fails. Require app/jobs compatibility across old and new versions, use staged schema/algorithm changes, and compare both deployed SHAs before declaring a release complete. For a change requiring strict ordering, temporarily suspend automatic deployments and perform a reviewed CLI release; do not imply Cloudflare coordinates the two builds.
- [x] Review rapid-push behavior in the actual account. Test that an older in-flight build cannot leave production on an older commit; cancel obsolete builds and verify both deployed SHAs after recovery. During rollback, suspend automatic triggers so an in-flight build cannot immediately restore the faulty version, then push a reviewed fix/revert before re-enabling them.
- [x] After safe bootstrap and connection review, enable the connections and verify a harmless `master` push starts both builds and updates the recorded commit/version IDs. During pipeline setup, both public ingress and jobs remain disabled; this is not public MVP activation. Verify a feature-branch push does not deploy production and a failing verification script leaves that Worker's previous version active. A manual Cloudflare dashboard deploy alone does not prove push-triggered deployment works.

Use Cloudflare build details/logs as release evidence. Cloudflare's GitHub check runs report build status without using GitHub Actions. Record build IDs, commit SHA, both Worker versions, migration set and post-deploy health. Do not require GHA-specific check names or assume production-branch builds block a merge before that merge occurs.

Exit evidence: GitHub App access, both `master` connections and exact commands, disabled automatic previews/GHA, observed push-triggered deployment, failed-build behavior, deployed SHA comparison and separate local integration-test evidence.

## Phase 7: first production deployment

### Record preview acceptance

Copy the `PREVIEW_RELEASE_RECEIPT` JSON from the successful Workers Builds log. Before and after testing on the stable preview origin, read the active app and jobs versions and compare them with the receipt. If either version changes during testing, restart acceptance with the new receipt. After testing, the repository owner posts one fenced `json` block in a comment on the related pull request. Save the build log link in the PR description or a separate comment. Later preview deployments can proceed while this accepted SHA is being prepared for production.

```json
{
  "result": "accepted",
  "receipt": {
    "environment": "preview",
    "sha": "<full-checkout-sha>",
    "buildId": "<preview-build-uuid>",
    "appVersionId": "<preview-app-version-uuid>",
    "jobsVersionId": "<preview-jobs-version-uuid>",
    "migrations": ["<exact-ordered-filenames-from-the-build-receipt>"],
    "access": "passed"
  },
  "before": { "appVersionId": "<preview-app-version-uuid>", "jobsVersionId": "<preview-jobs-version-uuid>" },
  "after": { "appVersionId": "<preview-app-version-uuid>", "jobsVersionId": "<preview-jobs-version-uuid>" }
}
```

### Publish the production sign-in page

This release opens only the application at `https://asset-ledger.wstejka-936.workers.dev`. Google sign-in and first-time registration are available to external users. Portfolio data still requires a session and may be stale until the separate S-06 rollout. Keep Cloudflare Access on `asset-ledger-preview.wstejka-936.workers.dev` and leave production jobs disabled.

Before applying the release, check the following. Stop if any check fails.

1. Confirm the production hostname is outside all Cloudflare Access policies, including wildcard matches. Do not remove protection from preview. Run `npm run test:rls:local` against local Supabase and confirm the preview login and cross-user checks with synthetic data.
2. Verify that the production Google client allows external users beyond the test list. Its authorized redirect URI must be `https://kiruoobulahahucgdkgy.supabase.co/auth/v1/callback`.
3. Check that the production Supabase project allows signup and Google sign-in, its Site URL is the production origin and the redirect allowlist includes the exact production URL ending in `/auth/callback`. Keep existing Auth methods and verify the app has the expected Supabase secret names.
4. Confirm the owner approved publishing the accepted SHA. The application deployment enables the public hostname immediately.

### Review and apply the production preflight

1. Check that both production Builds connections are paused, their queues are terminal and no other production release is underway. Pausing prevents new automatic builds and leaves existing builds in the queue. Recheck the queues just before applying the preflight. [Cloudflare Builds API](https://developers.cloudflare.com/workers/ci-cd/builds/api-reference/)
2. Use a clean checkout of the accepted SHA with the pinned Node version and dependencies installed through `npm ci`. Load the production project connection as `PRODUCTION_SUPABASE_DB_URL` and the local Cloudflare token as `PRODUCTION_CLOUDFLARE_API_TOKEN`. Give the local Cloudflare token access to read routing and deploy the production pair. If it lacks Workers Builds access, supply the local management credential separately as `PRODUCTION_BUILDS_API_TOKEN`. The preflight uses `ASSET_LEDGER_GITHUB_READ_TOKEN` to read the PR comment. Authenticate Git separately for the private repository. Use the preview Worker tokens `PREVIEW_APP_CLOUDFLARE_API_TOKEN` and `PREVIEW_JOBS_CLOUDFLARE_API_TOKEN` for historical version readback. Keep production credentials local.
3. For a wholly untagged current production pair, read both active version IDs with `wrangler deployments status` from their explicit production targets. Find the successful native Builds record and log for each exact active version. Check that each log identifies that version and both builds show the same full GitHub SHA. Record `sha`, `appVersionId`, `jobsVersionId`, `appBuildId` and `jobsBuildId` in a JSON file outside the checkout. Pass it on both commands as `--baseline /path/to/baseline.json`. Retain the two Builds links with the release evidence. The preflight compares the IDs with live readback and uses the checked Builds SHA for ancestry. Later tagged releases read their baseline SHA from Cloudflare.
4. Copy the URL of the owner comment, including its `#issuecomment-…` fragment, into `APPROVAL_URL`. Run the preflight and review the saved JSON. Verify the current Worker pair can run with the post-migration schema and use the recorded version IDs for rollback. For a candidate carrying S-07 migrations, assess compatibility of the catalog-aware app and valuation Worker before releasing. Coordinate any catalog import separately. Run the apply command only after approving the first actual production deployment.

```sh
asset_ledger_preflight=$(mktemp)
npm run --silent release:production -- "$APPROVAL_URL" > "$asset_ledger_preflight"
npm run --silent release:production -- "$APPROVAL_URL" --apply "$asset_ledger_preflight"
```

The first command verifies the owner’s comment, preview version IDs and SHA tags, the candidate’s ancestry on GitHub `master` and the active production pair. It builds the production targets, runs both Wrangler dry-runs and reads the validated production Supabase migration plan. Apply repeats those checks and compares the resulting preflight with the reviewed JSON before writing. It applies the exact pending migrations, verifies the resulting schema and deploys jobs before app. Save the successful JSON with the SHA, active Worker version IDs and applied migration set. Review `appWorkersDevBefore` even if neither version ID changed. The app can start closed or open. Its address must stay in the reviewed state through the jobs deployment and must be enabled after app deployment. Neither Worker may have extra routes, custom domains or Version URLs. Only jobs has a trigger, exactly `0 2,3,4 * * *` UTC. The jobs Worker must keep its workers.dev address disabled. [Worker versions and deployments](https://developers.cloudflare.com/workers/versions-and-deployments/)

### Verify Google sign-in and close the app on failure

1. Without cookies or following redirects, request `/`, `/auth/signin`, `/dashboard`, `/api/purchases` and `/auth/callback` on both hosts. Preview must redirect to Cloudflare Access on every path. Production must never do so. Expect a working home page, HTTP 200 on sign-in, a dashboard redirect to `/auth/signin`, HTTP 401 on purchases and no session from the callback without a code.
2. Use a fresh browser session and a new Google account outside the former test list. Check the return to the production dashboard, refresh, sign out, verify denied access and sign in again. Compare distinguishable synthetic data with a separate account to confirm isolation. Keep only the test outcomes, time, SHA and version IDs outside the checkout. Exclude identities, cookies, OAuth codes and portfolio values.
3. On failure after publication, disable the workers.dev address of **asset-ledger** only in Cloudflare Workers settings under Domains & Routes. Verify the app is unreachable, Version URLs remain disabled and preview still redirects to Access. Keep automation paused. For partial deployments follow [production recovery](#production-acceptance-and-recovery). A new deployment reopens the hostname, so repeat preflight and approval before retrying.

### Production refresh jobs

Production refresh was activated independently of the remaining S-06 acceptance checks. The application and valuation Worker share a source tag. The catalog Worker is deployed separately. Keep automatic production Builds paused and keep the preview environment unchanged.

| Worker | Daily UTC | Enabled variable | Scoped secret |
| --- | --- | --- | --- |
| asset-ledger-jobs | 02:00, 03:00, 04:00 | JOBS_ENABLED | SUPABASE_JOB_JWT |
| asset-ledger-catalog | 06:00 | CATALOG_ENABLED | SUPABASE_CATALOG_JWT |

The last two valuation slots recover failed or missed runs. The database refuses a new claim while a lease is active or after publication for the Warsaw date. If all slots fail, inspect the run history before manual recovery.

Keep both Workers private with no routes, custom domains, workers.dev or Version URLs. Each needs its own scoped role token plus the production SUPABASE_URL and public SUPABASE_KEY. Renew both tokens before 2027-03-30 16:09 UTC. Never send the signing secret to Workers.

Check active versions and schedules after deploying. Confirm publication in portfolio_jobs.portfolio_job_runs and data coverage in bond_catalog.import_runs, bond_catalog.import_results and bond_catalog.import_coverage. A completed discovery run can still contain rejected documents. Check any new layout against the official terms and formula glyphs before accepting a new signature. See [catalog recovery](../../workers/catalog/README.md).

To pause one job, remove only that Worker's triggers and deploy the matching disabled flag on that production target. Record the last good version before changing it. Keep the release guard in sync with any intentional pause. Do not roll back published records automatically.

Optional custom domain: owner configures DNS/domain ownership separately, verifies TLS, updates the fixed targets in `src/lib/deployment-config.ts` together with `APP_ORIGIN` and the build verification expectations, Supabase Site URL/redirect allowlist and any Google origin configuration, then tests the complete OAuth round trip before switching users. Retain the previous origin as a deliberate temporary recovery path; remove obsolete allowlist entries after acceptance.

Exit evidence: deployment timestamp, SHA, both version IDs, live origin, applied migrations, installed secret names, smoke evidence and configured cron. Status remains `deployed-awaiting-scheduled-verification` until phase 8 completes.

## Phase 8: operations, recovery and handoff

### Preview lock and partial deployment

1. Pause the preview connection and read back all pending or running builds until terminal. Confirm any manual preview procedure has finished and its operations have landed. Inspect `npm run lock:preview-release -- status` for the owning build UUID and the source SHA.
2. Read Supabase migration history and dry-run for the relevant SHA. Compare the active app and job Worker IDs, tags, bindings, schedules and Access with the last verified pair. Keep applied additive migrations and the current portfolio/catalog data. Determine whether the current `master` can finish deployment or whether the separately verified compatible pair must be restored first.
3. After reconciling the preview database and both preview Workers, release the exact holder with `npm run lock:preview-release -- release <holder-uuid>`. For an operator-run rehearsal or recovery, acquire the same lock with `npm run lock:preview-release -- acquire <operator-uuid> <full-sha>`. Retain ownership through all writes and readback, including temporary schedules and test cleanup. Release after safe terminal state is documented.
4. Resume or retry the current `master` preview build and verify both active preview versions and Access. Keep production automation paused. An interrupted build may leave one newer Worker active. The script reuses a verified same-SHA Worker that it previously deployed and publishes its missing partner.

### Production acceptance and recovery

If a production release fails after starting migration or deployment, keep both native production Builds connections paused and preserve the reviewed preflight. Read back migration history and both active versions, their tags, bindings, routes and schedules. A mixed or partially tagged pair stops the ordinary preflight. Verify the previously active pair in the reviewed preflight against the current schema and CPI/catalog data before rolling back Workers. Keep the applied migrations. After restoring a compatible pair, run and review a fresh preflight for the same accepted SHA, which accounts for any already applied migrations. If the old pair cannot serve the current schema, reconcile the release with a reviewed forward recovery before publishing anything else. [Worker rollback limits](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)

- [ ] Observe one real production scheduled run and its complete persisted result. Compare its Warsaw date, dataset version and values with the app. Verify stale/incomplete display on an injected preview failure, then successful recovery. Do not mark this step complete from configuration or logs alone.
- [ ] Verify the independent missed-run check and owner notification from S-08. Review CPU, errors, Supabase capacity and actual billing after the first representative workload. Record limits and the point at which batching or paid Supabase capacity needs review.
- [ ] Rehearse code rollback on preview with two known compatible versions. Capture both production Worker IDs for each release. A first deployment has no earlier version; retain a reviewed maintenance build as the initial fallback.
- [ ] Stop job writes through a reviewed configuration deployment before recovering bad calculation behavior. Already-running work must also check `JOBS_ENABLED` between batches or be blocked by the database run-state mechanism. Identify affected run IDs before changing any data.
- [ ] Roll back only to a known compatible Worker version. Example production commands, substituting the recorded IDs:

```sh
npx wrangler rollback <APP_VERSION_ID> --name asset-ledger --yes
npx wrangler rollback <JOBS_VERSION_ID> --name asset-ledger-jobs --config workers/jobs/wrangler.jsonc --yes
```

- [ ] Recheck runtime bindings, secrets, routes and trigger configuration separately after rollback. Database migrations and calculated rows need an independent recovery procedure. Restore compatible code first, then use a reviewed corrective migration or idempotent recalculation. Primary-secret rotation, database deletion and project deletion remain owner-operated. [Worker rollback limits](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/).
- [ ] Capture runtime/build diagnostics using the commands below. Enable retained Workers Logs and document the actual retention on the chosen tier. Log run IDs, dates, durations and safe error categories; redact credentials, auth codes, cookies and financial data.

```sh
npx wrangler tail asset-ledger --format json
npx wrangler tail asset-ledger-jobs --config workers/jobs/wrangler.jsonc --format json
```

- [ ] For build failures, open the affected Worker's Settings > Build and inspect the failing build ID, step and commit. Keep Cloudflare build log URLs alongside the runtime evidence; `gh run view` is not the log source for this deployment runner.
- [ ] Update this plan's frontmatter to `deployed-verified` only after all required checks pass. Record which services/secrets are wired, unresolved limits, support owner and recovery evidence. Put later scope changes in a new active document; never edit `context/archive/`.

## Integration support steps

### OAuth fails or the login session disappears

- [ ] For `redirect_uri_mismatch`, compare Google's URI character-for-character with the Supabase provider callback, including scheme and project reference. Then separately check Supabase's app callback allowlist. Do not fix one by widening the other.
- [ ] For a redirect to localhost or the wrong environment, inspect Site URL, `redirectTo`, canonical origin and generated Worker target. Verify the preview project has no production callback entries.
- [ ] For a missing PKCE verifier, start and finish on the same host/browser, inspect the verifier cookie and confirm Access did not send the callback to a different alias. Retry a fresh login after configuration repair.
- [ ] For Google access denial, check test-user membership, app audience/publishing status and consent configuration. Use minimal identity scopes. Do not bypass the restriction with another provider or privileged key.
- [ ] For repeated refresh/logout failures, inspect `Set-Cookie` and cache headers, cookie domain/path and duplicate callbacks. Verify server identity checks and apply the installed SSR library's header contract.

### Supabase or deployment cannot connect

- [ ] If a `master` push starts no Cloudflare build, check that the commit reached the connected remote, production branch is explicitly `master`, automatic builds are enabled, repository access is granted to the Cloudflare GitHub App, and watch-path filters did not exclude the change. Inspect both Worker connections separately. GitHub Actions status does not diagnose this trigger.
- [ ] If a build starts but targets the wrong Worker, check the selected package root, explicit jobs `--config` path and Astro's generated deployment config. Ensure `CLOUDFLARE_ENV=preview` is absent from production build variables. Fix the configuration before retrying; do not override Worker names blindly.
- [ ] If only one Worker deploys, compare both build IDs and SHAs, keep compatible code running and retry only the failed connection after diagnosis. Pause both triggers before an ordered recovery or rollback; verify a pending build cannot overwrite that recovery.
- [ ] For 401/403, confirm the URL and key belong to the same environment and distinguish missing session from denied RLS. Test with anon/user credentials first; never replace the app key with a service-role key to make access pass.
- [ ] For unavailable/paused Supabase, owner resumes the project and checks its tier/limits. Display a retriable service error and keep private routes protected. Retry bounded transient failures; preserve existing data.
- [ ] For migration failure, stop deployment, inspect migration history and linked project reference, and compare expected/current schema. Do not reset or use `--include-all` as a generic repair.
- [ ] For Supabase CLI startup `EPERM` on `~/.supabase`, use the verified `SUPABASE_HOME` override described in prerequisites, or run setup in the owner's writable terminal. Do not repurpose `HOME`, loosen global permissions or assume that a failed help call applied migrations.
- [ ] For a missing Worker or denied Cloudflare API operation, verify account ID, token permissions and exact environment name. Re-run dry-run checks after fixing the target. Never broaden the token to DNS/billing merely to resolve deployment access.

### CPI, scheduling or calculation is wrong

- [ ] If GUS returns a challenge, timeout or changed HTML/file layout, preserve the last validated data and failed source-check record. Reproduce retrieval from preview/workerd, inspect the official downloadable resource and update parser fixtures before retrying. No silent fallback source.
- [ ] If the cron never appears, check the deployed jobs config, scheduled export, enabled flag and propagation delay. Confirm that the app Worker was not deployed in place of the jobs Worker.
- [ ] If no daily completion exists, inspect run state for timeout/overlap, then use the owner-invoked recovery procedure. A retry must use a deliberate Warsaw valuation date and must not overwrite a newer purchase revision. Keep stale-data messaging visible until publication completes.
- [ ] If CPU or duration fails, reduce batch size and resume from a persisted checkpoint. Compare measured limits with the actual plan. Do not keep retrying the entire portfolio indefinitely.
- [ ] For wrong dates, incomplete totals or changed results, compare scheduled time, Warsaw date, source month, dataset version, purchase revision and algorithm version. Stop publication if validity cannot be established; repair in preview before production recalculation.

## Execution record

- Plan approval: approved by the project owner in chat on 2026-11-16; prerequisite setup started.
- Repository / production branch: private `https://github.com/wstejka/asset-ledger`, created on 2026-11-16; local `master` tracks `origin/master`. Baseline `f89752c` pushed; remote default `master`, privacy and zero active Actions workflows verified.
- Cloudflare GitHub App repo access: confirmed by owner on 2026-11-17. Cloudflare Builds app/jobs connections, build IDs and tested push SHA remain pending.
- Starter GitHub Actions workflow disabled: complete, preserved under `.github/disabled-workflows/ci.yml`.
- Cloudflare account / app URL: account `936a9645b96bf09e856bc35ab042e058`, verified CLI login; `wstejka-936.workers.dev` independently verified by the authenticated subdomain API. Production Worker exists; its planned URL `https://asset-ledger.wstejka-936.workers.dev` remains disabled during Builds bootstrap. Workers Paid USD 5/month activated and confirmed by the owner on 2026-11-16.
- Supabase organization: `asset-ledger`, ID/slug `tzffjfdhzdsfndepmbib`, created 2026-11-16.
- Supabase preview: `uuzarnpwhugwbqymxxoz`, `eu-central-1`, `ACTIVE_HEALTHY`, PostgreSQL 17.12.0.000; local checkout linked and reference verified.
- Supabase production: `kiruoobulahahucgdkgy`, `eu-west-1`, `ACTIVE_HEALTHY`, PostgreSQL 17.12.0.000; not linked. Ireland placement explicitly accepted by the owner on 2026-11-16; preview remains in Frankfurt.
- Supabase tiers: Free for both, confirmed by owner; project inventory does not include billing-tier fields.
- Google Cloud project: `AssetLedger`, ID `assetledger-514919`, number `390526905470`, confirmed by owner. Consent configured and test user `wstejka@gmail.com` added, confirmed by owner.
- Production Google OAuth Client ID: `390526905470-rq98vh2kiivf3k64eoilke9f99er08pm.apps.googleusercontent.com`, named `AssetLedger Production`. Owner confirmed the corrected Google origin/redirect URI, production Supabase provider, Site URL and callback allowlist on 2026-11-17. Client ID and secret were retained. Production OAuth is configured according to the owner's confirmations; live sign-in remains unverified until app deployment.
- Preview Google OAuth Client ID: `390526905470-vnceh4d6j6muh579jut5vt18b8f6edm7.apps.googleusercontent.com`, named `AssetLedger Preview`, supplied by owner on 2026-11-17. Distinct from production. Owner confirmed the matching Google provider saved in preview Supabase `uuzarnpwhugwbqymxxoz`. Owner confirmed preview Site URL and exact callback allowlist saved on 2026-11-17. Live preview Google login passed by owner confirmation on 2026-11-17. Session reload/logout and token-expiry refresh are tracked separately. No Google client secret has been received or stored by the agent.
- Last verified baseline SHA / migration set: `f89752c`; no application migrations exist or have been applied to hosted databases.
- Preview maintenance Worker version: `e89880c0-a823-400e-bcb4-0ac73b8c4650`, deployed 2026-11-17; no runtime secrets/bindings, HTTP 503 verified. Worker-level Access is enabled. Anonymous requests redirect to `gentle-mountain-cb73.cloudflareaccess.com`; owner verified authenticated maintenance access on 2026-11-17. GitHub repository access is already confirmed and does not need repeating.
- Authentication preview app: version `40069ffe-61fc-4a38-adbd-9f506212bb01`, commit `faf80a9`, deployed 2026-11-17 at `https://asset-ledger-preview.wstejka-936.workers.dev`. Previous maintenance version `e89880c0-a823-400e-bcb4-0ac73b8c4650` is the recorded rollback target; rollback execution remains unrehearsed. Production app and disabled production jobs were subsequently bootstrapped on 2026-11-18 without public ingress or runtime secrets. Preview purchases migration is applied; production migrations and preview jobs remain pending.
- First completed production run / valuation date: pending.
- Alert destination / tested delivery: pending.
- Freshness guarantee decision and remaining blockers: pending.

### Prerequisite execution notes, 2026-11-16

- `npm ci` completed with the locked dependency tree. Node 26.13.0, npm 11.20.0, Wrangler 4.156.0, Supabase CLI 2.122.0, Git 2.54.0 and GitHub CLI 2.89.0 verified. A Node version manager is absent; the existing Node matches the project.
- Docker Desktop 4.99.0 / Engine 29.9.3 verified. Started local Supabase with local project ID `asset-ledger`. API `http://127.0.0.1:54321`, Studio `http://127.0.0.1:54323`. Initial image pulls encountered transient ECR 429/EOF errors, recovered through CLI retries and completed without changing image versions.
- Local production build and all eight starter auth smoke checks passed. Local preview and Supabase remain running for setup. Ignored app secret files have mode 600; raw startup/status credential files were removed.
- GitHub CLI login verified as `wstejka`; new private repository created at the owner's request. An injected `GITHUB_TOKEN` interferes with CLI authentication, so setup commands use `env -u GITHUB_TOKEN -u GH_TOKEN` to select the owner's keychain credential without changing global token configuration.
- Cloudflare device login timed out despite reported browser authorization. Standard browser callback login succeeded with OS-keychain storage; `wrangler whoami --json` confirmed account `936a9645b96bf09e856bc35ab042e058`. No Cloudflare Worker, build connection or paid-plan change has been made.
- Cloudflare prerequisite API reads initially found no `workers.dev` subdomain. After the owner's dashboard setup, authenticated API verification returned `wstejka-936`. Account subscriptions returned 403 with the existing OAuth permissions; do not widen the deployment credential solely to inspect billing. Owner subsequently confirmed activation of Workers Paid at USD 5/month. `default_usage_model: standard` is recorded only as a configuration value, not independent proof of the subscription.
- Supabase CLI defaults to agent JSON output in this environment, which cannot display interactive login prompts. Use `supabase login --agent=no --output-format text` when a new owner browser login is required. Owner completed authentication; verified `whoami` as `wstejka`. Cancelled the obsolete pending login prompt after confirming the stored credential works.
- Local lint and Astro diagnostics passed with zero errors, warnings or hints. A filename-only credential-pattern scan found no matches among the 61 publishable file candidates; ignored local `.env`/`.dev.vars` files were excluded.
- Hosted Supabase CLI authentication is verified as `wstejka`. Created organization `asset-ledger`, ID/slug `tzffjfdhzdsfndepmbib`. Owner created two projects and confirmed Free. CLI metadata verified both healthy on PostgreSQL 17.12.0.000; preview is Frankfurt and production is Ireland. Owner explicitly accepted both actual regions after continent-based automatic placement. Linked preview and confirmed both the ignored local reference and API `linked` flag. Hosted migrations, direct database verification and Google provider settings remain pending. Local app `.env` and `.dev.vars` still target disposable local Supabase.

### Local Worker preparation, 2026-11-17

- Prepared both app targets and both disabled job targets locally. Subsequently published only the separate maintenance entrypoint to the preview Worker, with no secrets/bindings, to allow Access setup. No functional app, job, hosted migration or runtime secret was deployed.
- Added `APP_ENV`/origin/project guards, public-key type checks, HTTP 503 on invalid runtime configuration, generated-artifact target verification and eight passing deployment tests. Lint and Astro diagnostics passed. Both app builds, four dry-runs, the eight-step local auth smoke and a local disabled scheduled-event invocation passed.
- Removed automatic KV/Images provisioning. App uses Supabase cookies; jobs remain unimplemented and disabled.
- Local production preview was stopped after testing. Local Supabase was left running. The final default build is production; every real upload must rerun the relevant build/target check in a clean release context.
- At maintenance bootstrap, Google provider and Site URL/allowlist setup was owner-confirmed separately for both environments; the successful preview login is recorded below. Owner confirmed Cloudflare GitHub App access restricted to `wstejka/asset-ledger`. Published and checked maintenance-only preview version `e89880c0-a823-400e-bcb4-0ac73b8c4650`. Worker-level Access covering All traffic passed anonymous and authorized-owner checks. Build connections, alert delivery and runtime credentials remain pending.

Technical references were checked on 2026-11-16 and relevant adapter/build documentation rechecked on 2026-11-17. Recheck version-specific behavior at execution time if the lockfile or platform behavior changes. This document is the deployment checklist and evidence record, not a claim that any remote configuration already exists.

### Preview authentication preparation, 2026-11-17

- Google initiation and PKCE callback implemented with Zod validation and fixed success/error redirects. Login starts on the canonical app host. Version URL login redirects to the stable preview origin before creating the verifier cookie; per-alias OAuth is not enabled.
- One SSR Supabase client per request applies cookie and library cache headers. Auth responses use private/no-store; cookies are HttpOnly, SameSite=Lax and Secure outside local mode. Owner browser checks passed for reload persistence and logout on 2026-11-17. Refresh after token expiry remains unverified.
- Preview provider API verification returned Google enabled and an authorization redirect using the distinct preview client and `uuzarnpwhugwbqymxxoz` Supabase callback. This confirms provider configuration, not a completed user login.
- Lint, Astro diagnostics, eight deployment tests, four OAuth validation tests and fourteen local workerd smoke steps passed. Local smoke includes signup/signin/logout, private responses, denied/malformed/unverifiable callbacks, rejection of injected redirect targets and an HttpOnly PKCE cookie. Use canonical `http://localhost:4321` for local OAuth, matching APP_ORIGIN.
- Security maintenance exception: updated locked Astro 7.4.4 to exact 7.4.12 within the existing major/minor line before publishing authentication. This includes the [dynamic-tag XSS fix](https://github.com/advisories/GHSA-mh32-jxcr-mh9f). Direct Zod 4.6.7 supports the repository's input-validation convention.
- Unresolved dependency gate before production: `npm audit --omit=dev` reports 15 high affected packages, all tracing to [picomatch extglob ReDoS](https://github.com/advisories/GHSA-fc5q-39xc-vjpf). The advisory lists no patched version as of 2026-11-17. Current app code accepts no user-supplied glob patterns, which limits the apparent exposure but does not prove all transitive paths safe. Keep preview behind Access, recheck upstream remediation/reachability before production, and do not apply npm's suggested Astro major downgrade automatically.

- Authentication release checks: production and preview builds, generated-target assertions and both app dry-runs passed. No local/preview runtime key was found in shipped modules or assets. The ignored `dist/server/.dev.vars` remains a local preview input only. No unused KV/Images bindings were added.

- Hosted preview authentication deployment: version `40069ffe-61fc-4a38-adbd-9f506212bb01`, source commit `faf80a9`, created `2026-11-17T18:11:42.371962Z`. API metadata confirms only assets, identity vars and secret-text bindings named SUPABASE_URL/SUPABASE_KEY; no privileged app credential or job binding. Temporary JSON input removed. Stable root, signin and callback still return anonymous HTTP 302 to Access. Owner completed the Google round trip and confirmed Dashboard with their expected email. Owner confirmed browser reload persistence and logout followed by protected-route denial on 2026-11-17. Token refresh after expiry has not been tested.

- Version URL protection verified from the API-returned preview suffix: `https://40069ffe-asset-ledger-preview.wstejka-936.workers.dev` returns anonymous HTTP 302 to the same Access organization. Both stable and version hosts are protected after functional deployment.

### Preview browser session checks, 2026-11-17

- [x] Owner completes Google login and sees Dashboard with the expected email.
- [x] Owner confirms Dashboard reload preserves the authenticated session. Confirmed on 2026-11-17 after signing in again. This is a page-reload test, not proof of refresh after token expiry.
- [x] After Sign out, direct navigation to `/dashboard` redirects to the Google signin page. Owner confirmed the Google signin screen on 2026-11-17. The initial starter homepage was the expected signout destination `/`; protected-route denial was verified separately.
- Removed the hosted homepage's Sign Up link, which pointed to a local-only password fixture. Hosted signin remains Google-only. Local signup remains available.

- Homepage navigation correction deployed to preview as version `afa6067a-598e-431c-a939-d819e7bbf189`, source commit `edbb228`, on 2026-11-17. Lint, Astro diagnostics, twelve existing automated checks, preview build and generated-target verification passed. Authentication logic and the signout destination remain unchanged. Previous authentication version `40069ffe-61fc-4a38-adbd-9f506212bb01` remains recorded for recovery.

- Post-correction API verification confirms both Supabase secret-text bindings remain present. Anonymous stable and current Version URL requests still redirect to Access. Production and jobs were not deployed.

### Next setup checkpoint

This historical checkpoint is superseded by the successful Builds evidence dated 2026-11-18; the dependency issue remains a public-release gate.

- [x] Preview browser acceptance: Google login, reload persistence and logout/protected-route denial confirmed by the owner on 2026-11-17.
- [x] Complete local workerd token-expiry refresh and two-user purchase RLS verification locally and on hosted preview. See the evidence below. This does not complete job/valuation security checks or constitute a full MVP release.
- [x] Prepare the private production app/disabled-jobs bootstrap and configure both Cloudflare Builds connections. Preview remains manually deployed under the approved plan.
- [ ] Resolve the recorded dependency exposure before public production publication. Hosted npm ci on 2026-11-18 reported 27 vulnerabilities, including 19 high; this is an installation warning, not a reviewed exploitability assessment. Reassess dependencies before public release; do not apply an unreviewed force upgrade.
- [x] Enable and prove automatic private-bootstrap deployment from master. Both production connections deployed 95f3be5 and recovery 50b94f9; negative-case verification is recorded below. GitHub Actions remains disabled. Public MVP activation remains a separate release gate.

### Expired-token and purchases RLS verification, 2026-11-17

- [x] Added migration `20261117190000_create_purchases.sql` matching PRD purchase inputs. Public schema was empty before local application. No database reset or destructive schema operation was used. Preview dry-run listed only this migration; application and migration-history checks succeeded. Production was not modified.
- [x] `npm run test:rls:local` and `npm run test:rls:preview`: 25 passing API assertions per environment. Two synthetic authenticated users can create/read/update/delete only their own purchases. Direct foreign-ID reads/updates/deletes expose or change no rows; ownership spoofing, reassignment and upsert takeover fail. Anonymous CRUD is denied by table grants. Subsequent owner reads prove denied writes left data intact.
- [x] Preview PostgreSQL independently confirms RLS enabled and four policies. Post-test counts were zero purchases and zero `security-test-...@example.com` users. The owner account was never used as a fixture.
- [x] `npm run test:session:local`: 24 passing assertions against the built app under workerd and real local Auth. Issue actual 60-second JWTs for two separate cookie jars, verify Auth accepts them, wait past expiry, verify Auth rejects them, then make concurrent protected requests. Both identities stay separate; access tokens are replaced, refresh tokens rotate and Auth independently accepts the replacements. An expired session with an invalid refresh token is denied and stale cookies are removed. Private/no-store, Expires, Pragma and HttpOnly/SameSite=Lax refresh cookies are verified.
- [x] Lint, Astro diagnostics, eight deployment tests and four OAuth validation tests passed. No application refresh-code fix was needed; tests exercise the existing request-scoped SSR integration.
- [x] Owner observes hosted HTTPS preview response cookies with Secure, HttpOnly and SameSite=Lax on 2026-11-18, after the requested idle interval. Two chunked session cookies were reported. Owner previously confirmed Cache-Control: private, no-store. Only attributes are recorded here.
- [x] Owner confirmed on 2026-11-18 that the post-idle refresh kept Dashboard accessible without another Google login. Together with reported refreshed cookies and HTTPS attributes, the hosted browser refresh checkpoint passed. Local natural-expiry/rotation assertions remain separate evidence.
- Test setup credentials stay only in process memory. Local credentials come from CLI status; preview uses the existing legacy service_role only to create/delete its own synthetic users. All purchases assertions use ordinary authenticated/anonymous clients. No admin key was installed in a Worker or build variable, no secret was rotated, and no production target is accepted by the scripts.
- Harness corrections: the first preview fixture attempt received Invalid API key for the listed modern secret, so the test setup uses the existing usable legacy setup credential. The initial expiry predicate assumed HTTP 401 and a particular message shape; the final check requires prior successful validation, elapsed signed exp and actual Auth rejection with HTTP 401/403. No altered or forged JWT substitutes for natural expiry. Initial failed runs were cleaned up and the complete final suites passed.
- Re-run integration commands outside Cloudflare Builds. Docker/privileged setup access must not become a build dependency. If interrupted before cleanup, restore local jwt_expiry to 3600 and restart local Supabase without resetting data; remove only this run's synthetic identities in the correct non-production project.

- Cleanup independently verified: config file and running local Auth both use 3600-second tokens, local purchase/test-user counts are zero, and no local app preview process remains. Local Supabase stays running. The final generated app artifact is the default production build used only for local workerd testing; rebuild and recheck the intended target before any upload.

- Implementation and integration-test source: commit `b40c70f`. Remaining owner-browser hosted verification does not require changing Supabase token lifetime or exposing session cookies.

- Hosted preview JWT lifetime independently checked through one synthetic session: 3600 seconds. The synthetic identity was removed. Owner requested to leave a Google-authenticated Dashboard idle for 65 minutes, then verify successful refresh plus private/no-store and Secure/HttpOnly/SameSite=Lax response cookies in DevTools. This browser checkpoint is pending; Cloudflare Builds has not been configured or enabled.

### Hosted response-cookie evidence, 2026-11-18

- [x] Owner reported Set-Cookie response headers with Path=/, HttpOnly, Secure and SameSite=Lax. Multiple cookie chunks are expected for a larger Supabase SSR session. Cache-Control: private, no-store was previously reported.
- [x] Owner confirmed post-idle Dashboard access without repeating Google sign-in on 2026-11-18. Hosted browser refresh checkpoint is complete.
- [x] Owner confirmed signing out of AssetLedger and signing in again on 2026-11-18 after inadvertently sharing session-cookie values in chat. No cookie values, decoded tokens or personal session payloads have been copied to repository files, tools or test fixtures. Existing signout uses Supabase's default global scope, revoking refresh tokens; existing access tokens expire separately. This is owner-confirmed; no token value was used to test revocation. [Supabase signout semantics](https://supabase.com/docs/guides/auth/signout).

- Acceptance closure, 2026-11-18: local actual-expiry refresh and failure handling passed, purchases RLS passed locally and on preview, and owner-hosted idle-session refresh plus HTTPS cookie attributes passed. Cloudflare Builds is still unconfigured; production, future job/valuation policies and the dependency release gate remain separate pending work.

### Cloudflare Builds setup checkpoint, 2026-11-18

Owner requested step-by-step Cloudflare-managed checks and deployments on master, without GitHub Actions. This checkpoint prepares automated Worker deployments before public MVP activation. It does not waive the recorded dependency, calculation, job, monitoring or production-data release gates.

- [x] Authenticated inventory initially found only `asset-ledger-preview`. Preview remains the tested app and is not connected to automatic Builds.
- [x] Prepare root production config with workers_dev=false and preview_urls=false. Generated-artifact verification rejects public production ingress during pipeline bootstrap. No production custom domain/routes are configured. Production runtime Supabase secrets remain absent; jobs keep JOBS_ENABLED=false and empty crons.
- [x] Run credential-free checks and production build/dry-run in a clean exported checkout with no .env, .dev.vars or pre-generated Astro types. Dependencies were reused through a local node_modules symlink; this is not proof of Linux/npm-ci installation, which the first hosted build must establish. Added astro sync before lint so Astro-generated environment declarations exist on fresh checkout. Twelve tests and zero Astro diagnostics passed.
- [x] Keep Node 26.13.0 in .nvmrc and pin npm 11.20.0 through packageManager. Build variables for each connection: NODE_VERSION=26.13.0, SKIP_DEPENDENCY_INSTALL=true, ASTRO_TELEMETRY_DISABLED=1. The explicit npm ci command owns installation. Do not add CLOUDFLARE_ENV or runtime Supabase credentials to build variables. [Build image overrides](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/).
- [x] Owner created token `AssetLedger Builds` on 2026-11-18. Reviewed dashboard Summary and JSON show only Workers Editor and Account Settings Read, scoped to account `936a9645b96bf09e856bc35ab042e058`, no expiry and no IP filter. The new UI uses permission policies and marks Workers Scripts as Legacy. User Details/Memberships reads were omitted after checking Wrangler's explicit account_id path; actual deployment authorization was subsequently proved by both successful hosted builds. Scope is account-wide for Workers. This original account-owned token was superseded by the user token registered later; see the credential checkpoint below. [Current Workers roles](https://developers.cloudflare.com/workers/authorization/workers/).
- [x] Bootstrap both production Worker resources from source `5667780` on 2026-11-18. App version `abea4bc1-bec7-4df2-873c-463c75658cbc`; disabled jobs version `fddb0591-bbd6-4730-9692-f434a36ea721`. Wrangler reported No targets deployed for both. API confirms workers.dev and Version URLs disabled and no secret-text bindings. Jobs schedules API returns an empty list. No production Supabase migration or runtime credential was provisioned.
- [x] Connect app Builds: root /, branch master, build `npm ci && npm run verify:cloudflare && npm run build && npm run check:worker-build -- production`, deploy `npx wrangler deploy`, reviewed token and the build variables above. API readback now confirms production master and disabled preview builds; see the final gate checkpoint below.
- [x] Connect jobs Builds: root /, branch master, build `npm ci && npm run verify:cloudflare && npx wrangler deploy --config workers/jobs/wrangler.jsonc --env "" --dry-run`, deploy `npx wrangler deploy --config workers/jobs/wrangler.jsonc --env ""`, same reviewed token/variables. API readback confirms master-only production triggers, disabled preview builds and the reviewed variables. Jobs remain disabled.
- [x] Observe first hosted builds, then a real master push, and compare both build IDs/SHAs/deployed versions. Check failed-build and branch controls before declaring automation verified. No hosted build is claimed from local checks.
- [ ] Re-enable production workers_dev and update check-worker-build expectations only in the reviewed public release. Until then, absence of a public production URL is expected; deployment success is verified through Cloudflare version/build metadata. The unpatched picomatch advisory was rechecked on 2026-11-18 and remains a public-release gate.

- Bootstrap evidence: clean checkout production build/dry-run and separate jobs dry-run passed before upload. The app upload contained only static assets and identity variables; jobs contain only identity variables and JOBS_ENABLED=false. Preview was not redeployed. Production Worker resources now exist solely to connect Builds, with no public activation.

- Token setup UI clarification: Start from scratch opens the permission-policy editor; the Entire Account policy exposes account permission groups. Owner-selected Workers Editor can update/deploy existing Workers without creating/deleting them, which fits the pre-provisioned app/jobs resources. These selected names were confirmed in the review Summary. Do not insist on legacy Workers Scripts or additional user reads as a prerequisite to trying the current reviewed token. Builds currently documents user tokens; ownership/type and successful use will be checked when registering the custom credential in the connection, not inferred solely from its name or account-scoped resource JSON.

### GitHub connection redirect troubleshooting, 2026-11-18

- [x] Repository installation is visually confirmed as Only select repositories with wstejka/asset-ledger. Disabled GitHub Save reflects unchanged settings; do not ask for installation or scope selection again.
- [x] Owner separately confirmed the app is present under Authorized GitHub Apps. Account membership API confirms Super Administrator - All Privileges. Worker inventory and disabled public routes are correct.
- [x] Resolve the Cloudflare dashboard connect flow, which repeatedly returns to GitHub installation settings after login and a hard refresh. This is observed behavior, not proof of a specific upstream bug. A similar [reported redirect problem](https://github.com/cloudflare/developer-platform/issues/24) exists, but account-specific diagnosis is not established. Do not uninstall/reinstall or recreate Workers as a default remedy.
- [x] Prepare API fallback configuration in cloudflare-builds-config.template.json. GitHub REST verifies account ID 19823433, repo ID 1460446633 and branch master. Authenticated Cloudflare reads verify app tag 03ba67f6913145d39b9c6d70f13c681e and jobs tag 6ef734ba44bd4902a1e8f4fc0ecbe948. Template contains no credential; registered build-token UUID is deliberately unresolved.
- [x] Authenticate the official Builds API and inspect state before registering the deployment token or connecting Workers. Existing Wrangler OAuth received HTTP 403 from read-only Builds endpoints; this is a credential limitation, not evidence that the user's GitHub role or repository access is wrong. A replacement user token subsequently passed verification and was registered, as recorded below. The Builds API requires a user-scoped management credential, distinct from the deployment build token. [Builds API](https://developers.cloudflare.com/workers/ci-cd/builds/api-reference/).
- Temporary local token handoff, if needed: owner enters the existing token through a hidden terminal prompt into an exclusively created mode-600 temporary file. Share only its path, never the token. Agent uses the token only in Authorization headers/in-memory setup payloads, excludes it from logs and repository files, and removes the temporary input after setup or a failed authorization check. Verify user-token compatibility and actual API permissions before any mutation; do not infer these from the token name.

### Builds API credential check, 2026-11-18

- [x] Owner supplied an exclusively created mode-600 temporary input path. Read the token only in process memory and Authorization headers; no token value was printed or added to repository files. The temporary input was removed after checks.
- [x] Confirmed the supplied credential is an account-owned token. Account token verification returned HTTP 200, status active, and Workers inventory returned HTTP 200 with the expected three Workers. User token verification returned HTTP 401 and both Builds reads returned HTTP 403. This proves a token-type compatibility problem. The separate GitHub connection failure was diagnosed and resolved later.
- [x] Obtain a user-scoped setup credential for Builds. The replacement user token with Workers Builds Configuration Edit passed user-token verification (HTTP 200, active) and Builds token inventory (HTTP 200). The existing account-owned token cannot serve this API setup.
- Correction to the earlier UI review: selected permissions and the account resource were reviewed, but token ownership was not established before creation. Future handoffs must distinguish cfut_ user tokens from cfat_ account tokens before attempting Builds API configuration; a masked prefix/type confirmation is sufficient, never share a full value.

### Builds repository API checkpoint, 2026-11-18

- [x] Register the user-owned deployment credential as build token `AssetLedger Builds User`, UUID `249741e6-bd7e-4a67-bf66-e55b835b4baa`. No credential value is stored here. The temporary input was removed after loading it into the setup process.
- [x] Inspect both Workers: no Builds configuration was present. The combined worker-configuration endpoint rejected the prepared payload with HTTP 400; use the documented repository connection and trigger endpoints instead.
- [x] Repair the GitHub account connection. `PUT /accounts/{account_id}/builds/repos/connections` with the verified GitHub account/repository IDs returned HTTP 404, code `8000008`, reporting a disconnected Git account. This is separate from token authorization, which passed. Owner was asked to revoke only the GitHub user authorization and reconnect from Cloudflare; leave the existing repository installation and scope intact. Resolved by owner reauthorization and successful dashboard connections; see the owner-connected checkpoint.
- [x] Repository connection and both production triggers were configured through the owner dashboard instead of the API fallback. Both master builds deployed successfully. Independent settings readback remains a separate verification item.
- [x] Push a reviewed tracking commit and verify two successful hosted builds and deployments with matching commit SHA. Public production ingress and jobs remain disabled; preview is unchanged.

### Owner-connected Builds checkpoint, 2026-11-18

- [x] Owner completed GitHub reauthorization and reached Cloudflare's repository connection dialog. No reinstall or Worker recreation was needed.
- [x] Owner reports connecting both asset-ledger and asset-ledger-jobs to master using the reviewed commands, build variables, user build token, root path / and preview builds disabled. Successful hosted runs and API settings readback are independently verified below. The app preview-build setting was found enabled during the probe and corrected afterward.
- [x] Jobs connection screen says a push is required for its first build. Its suggested name is already present in workers/jobs/wrangler.jsonc. Keep root wrangler.jsonc named asset-ledger; jobs commands explicitly select the separate config with --config workers/jobs/wrangler.jsonc --env "". Do not merge an automatic PR that renames the app configuration to the jobs Worker.
- [x] Push tracking commit 95f3be5 to master and inspect both Cloudflare check runs. Both completed successfully and reported deployed Worker version IDs. No GitHub Actions were used.

### First push-triggered Builds verification, 2026-11-18

- [x] App: Cloudflare check `Workers Builds: asset-ledger` completed with success for commit `95f3be5`. Build ID `0ac9e6d0-dafd-41f8-9229-fb0fb0891717`; deployed version `1af1dcbe-12ed-4a6d-8a83-3287ac720e41`.
- [x] Jobs: Cloudflare check `Workers Builds: asset-ledger-jobs` completed with success for the same commit. Build ID `5dc38565-ad3f-4550-a9f5-58efc32fddfe`; deployed version `a4268bd9-3c56-4e8a-82ea-b93d295ced59`.
- [x] Verified through GitHub check-runs API that a push to master triggers both Cloudflare runners and completes deployments. The existing user build token was sufficient for these deployments despite the dashboard's broad missing-permission notice; do not add unrelated product permissions to silence it.
- [x] Read back branch, variables, commands and preview settings for both connections. App preview builds were enabled and were subsequently disabled. The controlled master failure preserved both deployed versions. See the final non-master probe below. Public ingress, production database setup and actual scheduled-job activation remain separate release gates.

### Deployment gate verification in progress, 2026-11-18

- [x] Read current deployed versions using authenticated Wrangler deployments inventory before probes: app `1af1dcbe-12ed-4a6d-8a83-3287ac720e41`, deployment `9f16bc16-3dcb-4bc6-af0a-f083e2ff4b1b`; jobs `a4268bd9-3c56-4e8a-82ea-b93d295ced59`, deployment `4fc67dd9-116d-466f-8cbd-83ffe520a5de`.
- [x] Push probe commit `5e5a334` to `verify/build-deployment-gates-20261118`. It adds one explicitly labelled temporary failing assertion to the deployment test suite. Local execution passed eight real tests and failed only the intentional probe with exit 1.
- [x] Investigate unexpected app build `84e44c8a-e7d6-416c-bfab-58f3b745d9b6` after the non-master push. API confirmed previews_enabled=true for the app and false for jobs. Both production triggers already included only master. Patched app previews_enabled=false, then read back false for both connections. No existing branch Preview resources were listed. No Worker recreation, new token or permission expansion was needed.
- [x] Controlled master probe b496132 produced two failed Cloudflare checks: app build e9798410-de8b-4d2c-b885-e47ba9a0144a and jobs build e3ac21e9-5dfb-429d-84a3-7874c7b9d0ce. The only code change was an explicit failing node:test assertion, independently reproduced locally. After both hosted failures, authenticated deployment inventories were identical to the baseline, including deployment IDs and version IDs. No new deployment occurred for either Worker. Hosted logs were independently retrieved on 2026-11-18: both reach the node:test suite, pass the eight existing tests and fail only ASSETLEDGER_DEPLOYMENT_GATE_PROBE_20261118. Both stop at the build command; no deploy event follows. Logs also confirm Node 26.13.0 and npm 11.20.0.
- [x] Remove the temporary failing assertion from master. All eight deployment tests pass locally again.
- [x] Both recovery builds for master commit `50b94f9` completed successfully: app build `ca32008c-8a7c-4b54-b915-c3954e2e8d1b`, version `0b51f04d-3761-4c10-b98b-54bf88bcd368`; jobs build `73490597-843a-40c7-a8a0-0a5bba0bf864`, version `5398ad94-3afe-43ed-979b-740c3bf2b33d`. The final application/test/config diff against pre-probe commit 95f3be5 is empty; only deployment-plan documentation differs.

The initial probe branch intentionally contained a failing assertion. Follow-up commit b131f4c removes it and passes all eight deployment tests locally. No PR was opened. Token/settings readback and the passing non-master probe are complete. The probe branch head has no intentionally failing test. Keep it separate from master; no merge is needed.

### Final Builds gate checkpoint, 2026-11-18

- [x] Verify both connections through the Builds API: repository wstejka/asset-ledger; production branch master; auto_build_enabled=true; previews_enabled=false; root /; path_includes=["*"]; no exclusions; exact reviewed app/jobs commands; registered build token 249741e6-bd7e-4a67-bf66-e55b835b4baa. Build variables are only NODE_VERSION=26.13.0, SKIP_DEPENDENCY_INSTALL=true and ASTRO_TELEMETRY_DISABLED=1, all non-secret. CLOUDFLARE_ENV and runtime Supabase credentials are absent.
- [x] Record trigger UUIDs: app 0d57e704-6ba1-4aeb-8b33-b12b50053e2d; jobs 4a4aab6e-145d-495c-ac0d-59c30207eeb7. Both production branch_includes arrays are ["master"], with empty branch_excludes.
- [x] Passing non-master probe b131f4c on verify/build-deployment-gates-20261118: two GitHub reads returned zero checks. API snapshots across a 186-second window, encompassing the push, showed identical complete build and deployment lists for each Worker. Final read at 2026-11-18T16:31:37Z confirmed master and previews_enabled=false for both. No new build or production deployment occurred. This observation is corroborated by explicit master-only triggers; it is not a guarantee against arbitrary future configuration/webhook changes.
- [x] Finish credential cleanup: removed the owner-supplied temporary credential file immediately after the final authenticated read. Token value was not printed or stored in the repository; existing registered deployment token remains with Cloudflare Builds.
- [x] Complete rapid master pushes and coordinated rollback/recovery rehearsal, documented below. The queue was drained; cancellation of an active build was not exercised. Product calculation/job fixtures remain phase 4 work.

### Rapid-push and coordinated rollback rehearsal, 2026-11-18

Owner explicitly requested this rehearsal. Both production Workers remain private, without production Supabase credentials or migrations; jobs remain disabled with empty crons. Preview is not a target of this rehearsal.

- [x] Record the preceding successful release a5dd9af: app build 0fb6c9b5-dccc-448e-9aa6-25570d1e28b0, version 4ab2d9fe-7378-41e3-a6e6-1680cbca6a06; jobs build cf233444-c455-4f73-9e5a-718ffe9a5603, version 4099112a-4658-4ef7-b48f-5b6fb5d68312. Both GitHub checks completed successfully.
- [x] Prepare two rapid pushes with identical runtime/configuration. Initial delay probe 9497165 used an unimported timer and failed ESLint no-undef; 0773621 removed it. This initial pair is not accepted as ordering evidence. The fixture was corrected with an explicit node:timers/promises import and passed local ESLint and syntax checks before another push.
- [x] Push corrected older probe 9315b62, with a 120-second passing-test delay, followed rapidly by newer a3c94af removing the fixture. HEAD has the original test/runtime/config content, with no delay left behind.
- [x] Observe all build outcomes and their ordering, compare deployed versions/commit identities and ensure no older in-flight build leaves either Worker on the superseded release. Do not infer cancellation/serialization solely from delayed GitHub check reporting.
- [x] Pause both automatic production build connections; verify paused settings; inspect and cancel/drain any nonterminal builds before changing deployments. The existing user token is required for Builds management; prior temporary credential input was deleted. Owner has been asked to supply a fresh temporary input path containing the same token, without changing permissions.
- [x] Roll back both private production Workers to a recorded compatible pair. Compare deployed version IDs and recheck runtime bindings, workers.dev/Version URL flags, jobs disabled flag and cron inventory. No database rollback or primary-secret rotation is part of this rehearsal.
- [x] While both build connections remain paused, push a harmless master checkpoint, verify no new builds and confirm rollback is not overwritten. Keep source compatible with the selected rollback versions.
- [x] Restore automatic master builds with previews still disabled; push a recovery checkpoint and confirm both deployments target that reviewed SHA. Record final versions and remove the temporary credential input after the last authenticated read.

Rehearsal checkpoint while awaiting the protected Builds credential:

- [x] Initial invalid timer probe 9497165 finished with failed checks for both Workers; subsequent cleanup 0773621 completed successfully for both. Corrected delayed probe 9315b62 passed local ESLint before publication.
- [x] Newer a3c94af jobs build f75ca03c-a4d3-44f3-9a46-a4aeb6f86e68 succeeded and reported version e8506615-c184-43fe-a3e5-6d43ee9e09d5.
- [x] Resolve the interim in-progress app build c257d0b5-8ea9-4222-ba3a-9584a0a9dfc4. It completed successfully before the newer app build; API confirms the final pair targets a3c94af. The older queued jobs build was skipped. See the final evidence below.
- [x] Resolve the interim credential gate and complete pause, queue drain, rollback to the compatible a5dd9af pair, paused master push, resume and verified recovery. The replacement temporary credential input was removed after final reads. No new token or permission expansion was required.

All runtime/config/test files at current master a3c94af match a5dd9af. Only these uncommitted documentation notes differ locally. No delayed test remains at HEAD, no production database changes were made, and no job or public endpoint was enabled. Do not publish this interim note as another master push while diagnosing the current queue.

### Coordinated rollback: verified paused checkpoint, 2026-11-18

- [x] Corrected rapid-push pair reached a3c94af as the final release for both Workers. App older build c257d0b5-8ea9-4222-ba3a-9584a0a9dfc4 succeeded, stopping at 16:44:36Z; newer app build ccf20103-00c3-4785-9491-05f7b1004bdb succeeded, stopping at 16:49:32Z. Final app version e0fc2383-c4a2-4f46-aeda-e7fdeb3ca60b. Jobs older build 11e168e9-4ebe-46fa-9936-484d8775c636 was skipped; newer f75ca03c-a4d3-44f3-9a46-a4aeb6f86e68 succeeded with version e8506615-c184-43fe-a3e5-6d43ee9e09d5. The pushes were recorded 11 seconds apart. No older build left either Worker on a superseded commit after the queue drained. This observation demonstrates this account's queue/skip behavior for this probe, not an atomic app/jobs release or a universal last-write guarantee.
- [x] PATCH both existing Builds configurations to auto_build_enabled=false and independently read back both values. Preserve master branch, original commands/variables and previews_enabled=false. All listed builds were already stopped; no cancellation was necessary.
- [x] Roll back app to 4ab2d9fe-7378-41e3-a6e6-1680cbca6a06, creating deployment 18432cf0-d6bc-4d70-a19e-2988ae5ea4e2. Roll back jobs to 4099112a-4658-4ef7-b48f-5b6fb5d68312, creating deployment c9ccd748-0bb3-4dc1-9cc7-bec62178e355. Both target the known compatible a5dd9af source at 100%.
- [x] Independently recheck target versions, paused Builds, identical runtime bindings, workers.dev=false and Version URLs=false. Jobs retain JOBS_ENABLED=false and no schedules. No production database migration, data rollback or secret change occurred; preview was untouched.
- [x] Push this harmless documentation checkpoint while both Builds connections are paused. Observe no new check/build/deployment and prove the rollback versions remain active before resuming automatic builds.
- [x] Resume only after this checkpoint passes, then push a recovery checkpoint and verify both successful current-SHA deployments. Do not leave automatic Builds paused after completing the rehearsal.

A proposed extra cancellation probe would have resumed Builds before the planned rollback. Automatic approval review rejected that additional step because a new build could overwrite the rollback. It was not executed. The safe rehearsal uses the verified drained queue plus a paused master push; cancellation of an actually running build is not claimed as tested. If active/queued builds exist in a future incident, use the documented Builds cancel API and wait for terminal status before rollback; disabling future triggers alone is insufficient.

Recovery procedure validated by this rehearsal:

1. Suspend automatic builds for both production connections and read back the paused setting. Keep preview builds off.
2. Inspect queued/running builds for both Workers, including all result pages when necessary. Cancel obsolete builds or let compatible work finish. Re-read until no nonterminal build remains; a pause alone does not cancel an in-flight deployment.
3. Select an app/jobs version pair with compatible schema, bindings and behavior. Record current deployment IDs and target IDs before changes. Keep jobs disabled during calculation recovery.
4. Roll back each Worker explicitly, then independently verify 100% traffic on both target versions and check bindings, routes/URLs and cron state. Database/data recovery is a separate reviewed operation.
5. Keep Builds paused until master contains the reviewed fix/revert or source compatible with the rollback. Check that a paused master push does not overwrite the target.
6. Restore both automatic master connections, keep previews off, then push a reviewed recovery checkpoint. Verify both current-SHA builds and their active versions; success for only one Worker is an incomplete release.

### Resume and recovery checkpoint, 2026-11-18

- [x] Paused master checkpoint f3aa158 produced zero GitHub checks on two reads. API snapshots over 185 seconds showed unchanged complete build/deployment inventories for both Workers, with both selected rollback versions still active and auto_build_enabled=false.
- [x] After rollback and paused-push verification completed, restore auto_build_enabled=true for both connections and independently read it back. Preserve production branch master and previews_enabled=false. The earlier rejected extra pre-rollback resume was not retried; this is the planned post-verification recovery step.
- [x] Master runtime/config/test files remain identical to the known compatible a5dd9af source; recovery checkpoint changes only this plan. No database recovery, public activation or cron enablement is required.
- [x] Push this recovery checkpoint and verify both Cloudflare builds complete successfully for its SHA, then compare both active deployed version IDs with the build results. Keep the credential input only until final authenticated verification and remove it afterward.

### Completed release-control rehearsal, 2026-11-18

- [x] Recovery commit 8fe2dd8: app build b2fcc343-2a6a-43e0-8075-f1a9d9b883f0 and jobs build 19844821-c210-49bf-a635-8476ec20a459 both completed successfully after automations resumed.
- [x] Independent final API reads match build outcomes to active versions: app d0af2461-71ac-4999-8f85-14ee133b81f0, deployment 46bdee2d-dbee-4385-9c7e-79299dd442fb; jobs b303bf23-85da-44d6-ba0a-262f22f75286, deployment caa8e589-4344-4263-a3d1-d99a58b39ee4. Both serve the reviewed recovery source at 100%; all listed builds are terminal.
- [x] Final invariants: auto_build_enabled=true and previews_enabled=false for both master connections; production build commands/variables unchanged; runtime bindings identical to pre-rollback; workers.dev and Version URLs remain disabled; jobs retain JOBS_ENABLED=false and an empty schedule. Preview and Supabase were untouched throughout.
- [x] Remove the owner-supplied temporary credential input immediately after successful final reads. Only non-secret identifiers and results are recorded here. Repository runtime/test/config files match the pre-rehearsal source; temporary delays are absent at HEAD.

Release-control infrastructure acceptance is complete for the exercised scenarios. This does not complete the MVP's calculation/job behavior tests, public activation, database recovery, preview-functional rollback or real scheduled-run acceptance. The active-build cancellation endpoint remains documented but unexercised, since no nonterminal build existed when the safe rollback began. Future recovery must still pause both connections and verify/drain the actual queue before applying a recorded compatible version pair.

### Phase 1 closure, 2026-11-18

- [x] Review every owner/account/repository setup item in phase 1. Existing approval, account/project identifiers, chosen regions, OAuth clients and deployment credentials are recorded with their original evidence; no account recreation or permission expansion was needed.
- [x] Record wstejka@gmail.com as the owner alert destination using the existing personal account. Prior successful Google sign-in establishes use of that identity; it is not proof that alert delivery has been configured or received. The owner can change the destination before monitor configuration.
- [x] Preserve the operational acceptance boundary: selecting a recipient completes phase 1 setup, while independent missed-run detection and end-to-end notification delivery remain unchecked in phase 4. No new integration/subscription, notification rule or email send occurred during closure.

## S-05 preview cron rehearsal

For any new use of the shared preview, follow the [preview lock procedure](#preview-lock-and-partial-deployment) before changing the database, Worker versions, schedules or secrets. Coordinate the same lock with the catalog rehearsal and leave jobs disabled after cleanup.

Use the dedicated Worker `asset-ledger-jobs-preview` and Supabase project `uuzarnpwhugwbqymxxoz`. Confirm that every purchase in the project is synthetic before the run. The Worker recalculates the whole project. Capture the preview app deployment and check its Cloudflare Access protection before deploying the S-05 build. Check the Supabase migration listing and dry-run, then apply the reviewed additive migrations to preview. Keep the job Worker without routes, workers.dev or version URLs.

Keep the checked-in Wrangler configuration disabled with empty schedules. Prepare a temporary copy of the preview job configuration in an isolated release workspace. Use a short-lived JWT restricted to `asset_ledger_portfolio_job` and the publishable API key for the fixed preview project. Keep the JWT and the monitor URL in Worker secrets. The existing JWT signing key is used only to mint the role token and stays out of the Worker.

For S-05, start at step 3 and leave both heartbeat bindings unset. Steps 1–2, monitor configuration and alert delivery belong to [S-08](../foundation/roadmap.md#s-08-alert-o-braku-dziennej-aktualizacji-portfela). S-08 is a prerequisite for production acceptance in S-06.

1. With the job still disabled, configure the approved independent monitor to expect one success at the agreed preview minute in UTC. Set a grace period that leaves time to observe the alert before the controlled failure. Check that the monitor is armed before the quiet period. If the provider needs a first check-in to arm a new monitor, use its documented setup on a prior interval and label that separately from proof of a Worker run.
2. Omit the expected Worker invocation. Verify the monitor reports a miss and ask the owner to confirm the email arrived. Keep the check active for the recovery. If using a cron-based monitor for the eventual production schedule, the expected time is 02:00 UTC with a 150-minute grace period ending at 04:30 UTC. Production monitor selection and activation are S-06 decisions.
3. Check the preview run registry for the planned Warsaw date. If a run is already `completed`, choose another date. Leave time for two separate schedule updates to propagate, up to 15 minutes each, and for checking the dashboard before the retry. Confirm the JWT will still be valid through the retry. Install the controlled-failure cron by itself, using minute, hour, day and month UTC. Set `JOBS_ENABLED=true` and `JOBS_PREVIEW_FAIL_AT` to the exact scheduled UTC minute in `YYYY-MM-DDTHH:mm:00.000Z` format. The Worker records a failed attempt before fetching GUS and preserves the last successful source check. Confirm `source_unavailable` in the run registry and capture the dashboard state. If either check is missing or there is too little time left for the retry on the same Warsaw date, go to step 5 and reschedule the rehearsal. [Cloudflare Cron Trigger propagation](https://developers.cloudflare.com/workers/configuration/cron-triggers/#update-configuration)
4. After both checks pass, replace the first schedule with a later temporary cron on the same Warsaw date and remove `JOBS_PREVIEW_FAIL_AT`. Leave time for the updated schedule to propagate. The date is the logical retry key and each attempt has its own ID. A request from a previous Warsaw day cannot publish. For the monitor rehearsal, set `JOBS_HEARTBEAT_FROM_UTC` to the monitor's expected UTC time and `JOBS_HEARTBEAT_URL` to its HTTPS endpoint. Confirm actual GUS access, the completed database attempt and agreement between stored snapshot, GET and SSR for the synthetic purchases. When running the monitor rehearsal, confirm its recovery and verify a duplicate invocation sends no new heartbeat.
5. Redeploy the canonical preview Worker with `JOBS_ENABLED=false`, `triggers.crons=[]` and the preview fault setting absent, even if the rehearsal fails. Delete `SUPABASE_JOB_JWT` from the preview Worker. If a preview monitor was used, pause it and delete its rehearsal-only secret. Verify the removed secrets are absent from the deployed preview Worker bindings. Read back the Worker schedules through the Cloudflare API and verify the empty response after propagation. Remove only synthetic records created by this rehearsal. [Cloudflare schedules readback](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/schedules/methods/get/) · [Cloudflare Worker secret removal](https://developers.cloudflare.com/workers/configuration/secrets/#delete-secrets-from-your-project)

The heartbeat is a POST with the Warsaw valuation date after the publication RPC succeeds. It contains no purchase data, user identifier, run ID or Supabase credential. A failure or misconfiguration appears in the `portfolio_job` log and leaves the database completion available for diagnosis. Use the attempt ID and number to correlate records. In local workerd, record representative purchase volume, wall time, sampled CPU and memory, and the logged subrequest count. Use native invocation CPU and wall time plus the memory metric when reviewing hosted performance. [Local profiling tools](https://developers.cloudflare.com/workers/observability/dev-tools/) · [Hosted metrics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/)

GitHub's public profile did not expose an email, and the email-list API required an additional user scope. That read was not used as email verification, and no scope was added solely for this documentation step.

## S-07 preview catalog rehearsal

Use the fixed preview project `uuzarnpwhugwbqymxxoz` and three Workers in account `936a9645b96bf09e856bc35ab042e058`. The stable `asset-ledger-preview` stays behind Cloudflare Access. The `asset-ledger-jobs-preview` and `asset-ledger-catalog-preview` Workers have no public script endpoint, Version URLs, routes or domains. Reserve the shared preview after the S-05 rehearsal is handed over. Confirm all preview purchases are synthetic because S-05 recalculates the whole preview portfolio. Record the current app and job deployment IDs, route and Access settings, schedule lists and secret **names**. Stop if a concurrent S-05 run or manual check still needs the environment. Production activation remains part of S-06.

### Prepare compatible versions

1. In the S-07 worktree, record the reviewed source SHA and any reviewed uncommitted release diff. Run the three preview dry-runs below. The app's generated config already names preview. Its checked-in build check expects the ordinary preview Version URL setting. After that check, create a sibling release config that overrides only `preview_urls` to `false` so the upload retains the existing protection. Keep the preview stable origin, assets path and `workers_dev` setting. Dry-run the override before using it and retain the matching source/bundle identity.

   ```sh
   CLOUDFLARE_ENV=preview npm run build
   npm run check:worker-build -- preview
   node --input-type=module <<'JS'
   import { readFileSync, writeFileSync } from "node:fs";
   import assert from "node:assert/strict";
   const config = JSON.parse(readFileSync("dist/server/wrangler.json", "utf8"));
   assert.equal(config.name, "asset-ledger-preview");
   assert.equal(config.vars.APP_ENV, "preview");
   assert.equal(config.vars.EXPECTED_SUPABASE_PROJECT_REF, "uuzarnpwhugwbqymxxoz");
   assert.equal(config.workers_dev, true);
   writeFileSync("dist/server/s07-protected-preview.json", JSON.stringify({ ...config, preview_urls: false }));
   JS
   npx wrangler deploy --config dist/server/s07-protected-preview.json --dry-run
   npx wrangler deploy --config workers/jobs/wrangler.jsonc --env preview --dry-run
   npx wrangler deploy --config workers/catalog/wrangler.jsonc --env preview --dry-run
   ```

2. Link to the exact preview ref in the release workspace. Confirm `ref` in `supabase/.temp/linked-project.json` matches the preview project. Check the remote migration list and run `npx supabase db push --linked --project-ref uuzarnpwhugwbqymxxoz --dry-run`. Audit purchase codes against the frozen JSON seed as required by the S-07 membership migration and record only aggregate findings. Apply the reviewed additive preview migrations in timestamp order. Verify the migration list, the 389 seed rows and historical exceptions, and the `get_bond_catalog` shape and access for the authenticated app and the portfolio job role. Neither imported issues nor the operator write path may be enabled before both consumers support the database catalog.

3. Deploy the protected preview app config and canonical disabled preview jobs config. Verify the exact deployed versions, an anonymous redirect to Access, an authenticated read of the seeded catalog, and scoped read access to `get_bond_catalog` for the portfolio job. Record this catalog-compatible app/jobs version pair as the rollback target. With the baseline verified, deploy a separately tagged version of the same reviewed app build for the rehearsal and confirm its version ID differs from the rollback target. Verify Access and the authenticated read again. The jobs rehearsal deployment will get its own version when enabled. A stored copy of the earlier JSON-only app/jobs pair is insufficient after any database-only issue has been published. Provision the disabled catalog Worker with its canonical preview config. Record the secret names on both disabled job Workers before adding rehearsal bindings. Keep operator publication disabled until the compatible pair and protections are verified.

### Run the hosted catalog and valuation checks

1. Pick a UTC minute for the live catalog run, a later minute for the controlled recovery if needed, and a subsequent minute for valuation on a Warsaw date with no completed S-05 run. Read the registry before reserving that date. Leave up to 15 minutes per schedule change for propagation. Use day/month-specific expressions `minute hour day month *` only during the rehearsal. Record UTC and Warsaw timestamps. Reserve enough time to compare the final snapshot and rehearse rollback on that same Warsaw date. Leave heartbeat and the S-05 fault injection unset. Supply the public preview API key and project URL to the two Workers with separate short-lived JWTs for `asset_ledger_catalog_job` and `asset_ledger_portfolio_job`. Use the authorized local secret-input procedure and make sure the JWTs remain valid through their intended windows. Keep JWTs and signing material out of commands, logs, screenshots and repository evidence.

2. Temporarily deploy the **canonical catalog entry point** to preview with the approved cron and enabled flag. Use the same command with `--dry-run` before upload. In commands below, each schedule/minute variable is the value from the release worksheet, and each secrets-file variable is a path to the local credential input.

   ```sh
   npx wrangler deploy --config workers/catalog/wrangler.jsonc --env preview \
     --triggers "$s07_live_cron" --var "CATALOG_ENABLED:true" --secrets-file "$s07_catalog_secrets"
   ```

   Read back the trigger and check that the actual invocation wrote a durable `scheduled` run. Match `observed_at` to the approved trigger minute, and confirm both source statuses are `recognized`. For the November offer checked during local preparation, the three issue results should be `unchanged` with verified PDF digests because the issues are already in the seed. When the official offer changes, compare the registry to that offer as it actually existed at invocation. An empty or merely completed job is insufficient evidence of source retrieval.

3. If the official cron only sees seeded issues or issues whose sale has not begun, use **synthetic ROS0822** in this isolated preview. First verify it is absent from both catalog and purchases. Leave the canonical Worker disabled with empty schedules during the planned interruption and check that the missed minute produced no import attempt. Next deploy the scheduled-only [recovery fixture](../../scripts/fixtures/bond-catalog-preview/worker.ts) as a temporary version of the same catalog preview Worker. It accepts scheduled timestamps within the configured UTC minute against the fixed preview database. Set that minute in `YYYY-MM-DDTHH:mm:00.000Z` format. It reads the hash-pinned official ROS1132 letter, changes only the fixture identity in memory and calls the ordinary operator recovery path. It has no HTTP handler. The resulting name and evidence visibly identify a synthetic preview issue and make no historical claim about ROS0822.

   ```sh
   npx wrangler deploy scripts/fixtures/bond-catalog-preview/worker.ts \
     --config workers/catalog/wrangler.jsonc --env preview \
     --triggers "$s07_fixture_cron" --var "CATALOG_ENABLED:true" \
     --var "CATALOG_PREVIEW_FIXTURE_AT:$s07_fixture_utc" --secrets-file "$s07_catalog_secrets"
   ```

   Record the fixture's operator run IDs, initial `published` and repeated `unchanged` outcomes, and exactly one catalog row for ROS0822. Its month can remain a `gap` with a recovered issue because the fixture establishes one issue, and no complete historical offer was established. Restore the canonical disabled catalog Worker as soon as the results are captured and remove its rehearsal bindings as described in cleanup below. For real missing months use the [operator recovery instructions](../../workers/catalog/README.md) with the official letter and the same checks, with a write only after the target and catalog readers are confirmed.

4. Through the protected preview app, find the database-only issue and save a synthetic purchase before the valuation trigger. For ROS0822 choose a purchase date in August 2016 on or after its first sale day. Check suggested terms and the successful POST, authenticated GET and SSR. Record dates and whether the synthetic values matched. Exclude private balances and cookies from the evidence. Temporarily enable S-05 using the compatible preview jobs build and a fresh scoped portfolio JWT.

   ```sh
   npx wrangler deploy --config workers/jobs/wrangler.jsonc --env preview \
     --triggers "$s07_valuation_cron" --var "JOBS_ENABLED:true" --secrets-file "$s07_jobs_secrets"
   ```

   Verify a `completed` run for that Warsaw valuation date and capture the GUS source outcome and lease attempt ID. For the exact synthetic purchase, compare the persisted snapshot to GET and SSR, including valuation date, status, engine version, CPI dataset version and calculated amount. Use the known saved synthetic purchase ID as the filter. A POST-created snapshot alone does not demonstrate that S-05 valued the new issue. Keep the fixture and its purchase intact for the following rollback check and consolidated owner acceptance.

### Return to the compatible pair and clean up

Stop scheduling first and wait for the preview attempts to finish or expire. Redeploy the canonical jobs and catalog preview configs with empty schedules and their runtime enable flags false. Remove `SUPABASE_JOB_JWT` on jobs and `SUPABASE_CATALOG_JWT` on catalog using their exact preview configurations if still present. Compare the secret names with the disabled baseline and remove any `SUPABASE_URL` and `SUPABASE_KEY` bindings added for the rehearsal. Preserve bindings that existed before it. Remove temporary local inputs under the approved secret-handling procedure. A subsequent deployment alone does not delete omitted secrets. Read back both empty schedules after propagation, both no-route/no-domain settings, disabled Version URLs and `workers.dev`, the baseline secret inventories and the absence of test/fault/heartbeat flags.

Roll back the app and S-05 Worker to the prepared catalog-compatible version IDs with the schedules empty.

```sh
npx wrangler rollback "$s07_compatible_app_version" --config dist/server/s07-protected-preview.json
npx wrangler rollback "$s07_compatible_jobs_version" --config workers/jobs/wrangler.jsonc --env preview
```

Read back the active versions, secret and route settings, app Access and Version URL state again. Confirm the same catalog-only purchase remains readable and its latest valuation agrees with the data; the procedure leaves the DB migrations, catalog row, purchase and job history in place. If rollback reintroduces any rehearsal binding or trigger, restore the disabled configuration and remove it before returning preview. Retain the protected synthetic data through owner acceptance. Any later cleanup is limited to the S-07 fixture created for the rehearsal and must preserve existing purchases and run history. [Cloudflare schedules readback](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/schedules/methods/get/) · [Worker rollback limits](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)

Use read-only SQL in the linked preview workspace for registry and purchase evidence. Substitute the approved timestamps and the exact synthetic purchase ID before running. Keep the raw response in the authorized session and record only the required identifiers and match results.

```sql
select id, mode, observed_at, outcome, mf_status, news_status
from bond_catalog.import_runs
where observed_at >= timestamptz '<rehearsal start UTC>'
order by observed_at;

select run_id, sale_month, issue, outcome, reason,
       evidence ->> 'letterSha256' as letter_sha256
from bond_catalog.import_results
where run_id = '<catalog or recovery run UUID>'
order by issue;

select attempt_id, scheduled_at, valuation_date, status, source_outcome, dataset_version
from portfolio_jobs.portfolio_job_runs
where scheduled_at >= timestamptz '<approved valuation cron minute UTC>'
  and scheduled_at < timestamptz '<approved valuation cron minute UTC>' + interval '1 minute'
order by scheduled_at;

select issue, valuation_date, valuation_status, engine_version, dataset_version, interest_pln
from public.purchases
where id = '<S-07 synthetic purchase UUID>';
```

Record the exact migration IDs, app/jobs/catalog version IDs, source SHA or reviewed worktree fingerprint, both schedule readbacks, durable run IDs, synthetic comparison results and recovery outcome in the [S-07 verification record](../archive/2026-11-21-automatically-current-bond-catalog/verification.md).
