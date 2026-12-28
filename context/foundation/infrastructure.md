---
project: AssetLedger
researched_at: 2026-11-16
recommended_platform: Cloudflare Workers
runner_up: Netlify
context_type: mvp
tech_stack:
  language: TypeScript
  framework: Astro 7.4.4 / React 19.3.1
  runtime: Cloudflare workerd; Node.js 26.13.0 for tooling
---

## Recommendation

**Deploy on Cloudflare Workers, with Supabase for PostgreSQL and authentication.**

The user accepted this recommendation on 2026-11-16 and asked to record the risks and mitigations. Workers matches the previously approved deployment target and the installed Astro adapter, avoiding a runtime migration. Netlify is the runner-up; Vercel is the third option. The generic platform criteria produce several ties, so existing compatibility, the daily task and MVP operating effort decide the order.

Budget approximately **USD 5/month for Workers Paid**, excluding Supabase, domain registration, build services, taxes and optional products. Free hosting is a possibility to measure, not the operating assumption for SSR and daily calculation. No infrastructure was created or deployed during this research.

### Inputs and developer constraints

- Read foundation `tech-stack.md` and `prd.md`, workspace `../AGENTS.md`, project `AGENTS.md`, `package.json`, `package-lock.json`, `astro.config.mjs`, `wrangler.jsonc`, `.nvmrc` and the existing CI workflow. Evaluation criteria came from `../.agents/skills/10x-infra-research/references/agent-friendly-criteria.md` relative to the project root.
- No persistent connections or processes are needed. Request/response and scheduled tasks suffice.
- Monthly cost and development convenience have equal importance. No platform gets a familiarity bonus.
- Poland/Europe is sufficient; global edge latency receives no extra weight.
- External services are acceptable. Supabase remains the database and authentication provider.
- Small MVP, initially for the owner; five-week implementation window. No uptime or response-time SLA was specified. Portfolio data must stay private, valuations use the beginning of today in `Europe/Warsaw`, and new inflation data must be incorporated within 24 hours.

### Verified local versions and compatibility

The lockfile resolves Astro **7.4.4**, `@astrojs/cloudflare` **14.4.3**, Wrangler **4.156.0**, and `@cloudflare/vite-plugin` **1.66.0**. The installed adapter requires Astro `^7.4.0` and Wrangler `^4.125.0`; the installed Vite plugin requires Wrangler `^4.154.0`. These requirements are satisfied. `.nvmrc` specifies Node **26.13.0**. These facts were checked in the installed packages, not inferred from current marketing examples.

The application uses `output: "server"` and the Cloudflare adapter. Workers is compatible with that runtime; Cloudflare Pages is excluded for this exact SSR configuration. Other providers support TypeScript/Astro in principle, but the current Workers artifact cannot run there unchanged. Their ranking is conditional on an explicitly approved adapter/runtime change, followed by exact peer-dependency and build verification. No alternative adapter was installed or tested. [Astro platform compatibility](https://developers.cloudflare.com/workers/static-assets/migration-guides/vercel-to-workers/astro/).

## Platform Comparison

### Scoring method

Pass = 2, Partial = 1, Fail = 0. Weights are CLI-first **3**, managed/serverless **3**, readable docs **2**, scriptable deploy API **3**, integration **1**, for a maximum of **24**. CLI includes a documented non-interactive API fallback, so an absent dedicated rollback command does not automatically fail it. MCP is optional; no production operation depends on MCP availability.

The fit adjustment is an explicit judgment for this project, not another vendor capability score. Workers receives +3 for the already compatible adapter and deployment contract. Netlify is the neutral alternative. Vercel receives -1 for its scheduler transition. Railway receives -2 for an unnecessary Node migration and service sizing; Render -3 also reflects the paid web-plus-cron baseline; Fly -3 reflects machine/container and scheduler operations. Cost is balanced with DX, rather than minimized at any cost. Geography and familiarity add no bonus; integrated databases add none because Supabase is fixed.

| Platform           | CLI-first | Managed/serverless | Readable docs | Deploy API | MCP/integration | Weighted /24 | Fit | Total | Compatibility                     |
| ------------------ | --------- | ------------------ | ------------- | ---------- | --------------- | -----------: | --: | ----: | --------------------------------- |
| Cloudflare Workers | Pass      | Pass               | Pass          | Pass       | Pass            |           24 |  +3 |    27 | Existing adapter/runtime          |
| Netlify            | Pass      | Pass               | Pass          | Pass       | Pass            |           24 |   0 |    24 | Conditional adapter change        |
| Vercel             | Pass      | Pass               | Pass          | Pass       | Pass            |           24 |  -1 |    23 | Conditional adapter change        |
| Railway            | Pass      | Pass               | Pass          | Pass       | Pass            |           24 |  -2 |    22 | Conditional Node adapter change   |
| Render             | Pass      | Pass               | Pass          | Pass       | Pass            |           24 |  -3 |    21 | Conditional Node adapter change   |
| Fly.io             | Pass      | Partial            | Pass          | Pass       | Partial         |           20 |  -3 |    17 | Conditional Node/container change |

All six support the language/framework with appropriate adapters. No persistent-process exclusion applies. Only Workers passes the unchanged deployment-runtime constraint; the other five are migration alternatives, not permission to alter the approved stack. The shortlist therefore distinguishes one directly compatible choice and two conditional fallbacks.

### Evidence and operating costs

Prices below are USD estimates checked on **2026-11-16**, not quotes. For request-based examples assume 10,000–100,000 dynamic requests/month, modest payloads and one daily job. Request count alone cannot establish duration-, bandwidth- or instance-based bills. Supabase is additional in every case.

**Cloudflare Workers.** Wrangler deploys, reads logs and rolls back versions; the platform manages runtime, routing and scaling, and documentation exposes Markdown and `llms.txt`. Official MCP is documented without a beta label on the inspected page. At 100,000 requests averaging 7 ms CPU plus 30 jobs using 100 ms CPU each, compute stays within the USD 5 Paid baseline. Free permits 100,000 requests/day but only 10 ms CPU per HTTP or cron invocation. Paid daily cron has substantially more execution allowance. WebSockets are supported, while arbitrary permanent processes are not the Workers model. D1, KV, R2 and Queues are available but unnecessary for the agreed Supabase design. [Pricing](https://developers.cloudflare.com/workers/platform/pricing/), [limits](https://developers.cloudflare.com/workers/platform/limits/), [MCP](https://developers.cloudflare.com/agents/model-context-protocol/cloudflare/servers-for-cloudflare/).

**Netlify.** Passes all five criteria through managed functions, CLI/API operations, machine-readable docs and official MCP. Astro SSR needs `@astrojs/netlify` instead of the Cloudflare adapter. New credit-based Free plans include 300 credits/month; Personal starts at USD 9. With ten production deploys, 1 GB transfer and 0.1-second/1 GB execution per request, the example uses about 175 credits at 10k requests and 218 at 100k. Frequent publishing changes the result because production deploys consume credits. Scheduled Functions run automatically only on published deploys and have a 30-second limit; background functions need a separate invocation design. Neither is an always-on process. Blobs and Database exist, but Supabase stays. [Astro adapter](https://docs.astro.build/en/guides/integrations-guide/netlify/), [credit rates](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/), [pricing](https://www.netlify.com/pricing/), [scheduler](https://docs.netlify.com/build/functions/scheduled-functions/), [agent setup](https://docs.netlify.com/build/build-with-ai/agent-setup-guides/agent-setup-overview/).

**Vercel.** Passes the core criteria with managed functions, CLI/API deployment, readable docs and official MCP. Replace the Cloudflare adapter with a compatible `@astrojs/vercel` before any deployment. Hobby can fit light personal use at this traffic; Pro starts at USD 20/month. CPU, memory and bandwidth remain separate constraints. Functions are request-oriented, not permanent background servers. Blob and marketplace database integrations are available. The current scheduler transition is the main fit penalty: Cron Jobs are designated **legacy**, and their successor Schedules is **beta**, checked 2026-11-16. Hobby legacy cron is limited to daily runs with up to 59 minutes of timing imprecision. Some general Astro examples still use older adapter syntax, so the current Astro integration guide takes precedence. [Astro adapter](https://docs.astro.build/en/guides/integrations-guide/vercel/), [Hobby](https://vercel.com/docs/plans/hobby), [Pro](https://vercel.com/docs/plans/pro-plan), [legacy cron](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing), [Schedules beta](https://vercel.com/docs/schedules), [MCP](https://vercel.com/docs/agent-resources/vercel-mcp).

**Railway.** Passes all five platform criteria: `railway up --json`, structured logs, documented GraphQL rollback, Markdown docs and official MCP. It supports persistent Node processes and WebSockets, though this MVP does not need them. Use a compatible Node adapter in standalone mode, not the existing Workers artifact. Hobby has a USD 5 minimum including USD 5 usage. An illustrative 0.25 GB RAM, average 0.05 vCPU and 1–10 GB egress fits that minimum; at 0.5 GB RAM the same example is roughly USD 6.05–6.50. Native cron uses UTC; the process must exit or subsequent runs are skipped. Database templates, volumes and buckets add little here, and database backups/upgrades remain an operational responsibility. Remote MCP requires user identity rather than a project token. [Astro](https://railway.com/guides/astro), [pricing](https://docs.railway.com/pricing), [cron](https://docs.railway.com/cron-jobs), [API rollback](https://docs.railway.com/integrations/api/api-cookbook), [MCP](https://docs.railway.com/ai/mcp-server.md), [documentation index](https://docs.railway.com/llms.txt).

**Render.** Passes all criteria through managed web/cron services, CLI plus REST rollback, Markdown docs and official MCP. Node processes and WebSockets are supported. A compatible standalone Node adapter is necessary. For traffic fitting one small instance, budget about USD 8/month: USD 7 for a 512 MB web service plus the USD 1 minimum per cron service, before overages. Free web services sleep after 15 idle minutes and can take about a minute to restart. Frankfurt is available. PostgreSQL, Key Value and disks are unnecessary with Supabase. API rollback does not disable autodeploy, so another deployment can reintroduce the broken version. MCP covers only part of platform administration. [Astro](https://render.com/docs/deploy-astro), [pricing](https://render.com/pricing), [cron](https://render.com/docs/cronjobs), [free limits](https://render.com/docs/free.md), [rollback](https://render.com/docs/rollbacks.md), [CLI](https://render.com/docs/cli-reference.md), [MCP](https://render.com/docs/mcp-server).

**Fly.io.** CLI, documented deployment operations and readable docs pass. Managed infrastructure is Partial because machine sizing, images, process health and scheduling require more work than managed request-based functions. Official remote MCP is **Beta**, checked 2026-11-16, and excludes app creation and deployment workflows, hence Partial. Node/WebSockets and persistent workers are supported after a Node adapter/container migration. One continuously running 256 MB machine is listed at USD 2.19/month plus regional transfer and other usage; 1 GB EU egress adds USD 0.02. This is illustrative, not proof that 256 MB fits Astro. Default deployments can create two machines. Invoices below USD 5 are currently waived, not a permanent free-resource entitlement. Approximate scheduled Machines or a separate cron process add operating choices. Managed Postgres, Tigris and volumes are optional. [Astro](https://docs.astro.build/en/guides/deploy/flyio/), [pricing](https://fly.io/pricing/), [trial/defaults](https://docs.fly.io/about/free-trial/), [scheduling](https://docs.fly.io/blueprints/task-scheduling/), [MCP beta](https://fly.io/mcp/).

Core hosting and CLI/API features above are treated as established documented services. For MCP pages without a maturity designation, the finding is specifically "no beta designation found", not an explicit vendor GA guarantee. The beta Fly MCP and Vercel scheduler are not dependencies of the selected architecture. Cloudflare Smart Placement Beta, account-level Secrets Store Beta and other optional preview products are not selected.

### Shortlisted Platforms

#### 1. Cloudflare Workers (Recommended)

Keeps the accepted runtime, installed adapter and developer workflow. Use one SSR Worker and a separate scheduled Worker for the daily task. This separates HTTP access from the privileged calculation job without introducing a second hosting vendor. Paid usage is inexpensive at the expected volume, subject to measurement.

#### 2. Netlify

Best fallback for a managed frontend/functions workflow with preview deployments and an established scheduler. Its 30-second scheduled-function limit and deployment-credit consumption must be checked against real jobs and iteration frequency. A platform change requires revisiting the stack contract first.

#### 3. Vercel

Another convenient Astro/functions option, potentially free for this personal MVP. It ranks behind Netlify because of the scheduler lifecycle transition and behind Workers because it adds migration work. Validate the selected scheduler and plan before treating it as a replacement.

## Anti-Bias Cross-Check: Cloudflare Workers

### Devil's Advocate — Weaknesses

1. **Low traffic does not imply Free-plan viability.** SSR authentication, GUS parsing and all-portfolio recalculation can exceed the per-invocation CPU allowance. Use Paid as the budget baseline, measure CPU and batch the job.
2. **The installed Astro entrypoint has no scheduled handler.** Inspection of `node_modules/@astrojs/cloudflare/dist/entrypoints/server.js` shows `export default { fetch: handle }`. Adding a cron expression alone cannot implement the daily task. Build a separate scheduled Worker sharing calculation logic.
3. **UTC scheduling and a Warsaw valuation date can disagree.** Define the valuation date explicitly and reject stale results. A daily UTC job alone does not guarantee an up-to-date screen immediately after local midnight.
4. **Code rollback cannot repair database changes.** Store algorithm version and valuation date, make writes idempotent, and keep schema changes compatible with the previous deployed application.
5. **Preview traffic can affect real portfolios.** A separate URL is not database isolation. Use separate non-production Supabase credentials and disallow production write secrets in previews.

### Pre-Mortem — How This Could Fail

Six months after launch, AssetLedger still loads but its interest totals are stale. The team assumed small traffic made the free tier safe. Early portfolios were tiny, so recalculation passed. Historical purchases then increased the work, and the daily task began exhausting its CPU allowance after updating only some rows. The interface displayed saved numbers without checking their valuation date, hiding the failure.

An urgent scheduler change made matters worse. Its UTC execution time and the application's Warsaw date logic disagreed around daylight saving changes. A preview connected to production Supabase while testing a revised algorithm and overwrote valid results. Rolling back the Worker restored old code but left the new database representation in place. Logs lacked a run identifier and algorithm version, so identifying affected records required manual comparison with PKO.

The failure came from treating a deployment URL as proof that the entire product worked. CPU measurements, isolated previews, atomic or staged result publication, explicit dates and a visible last-success marker would have exposed the assumptions before users trusted incorrect totals.

### Unknown Unknowns

- **Local development already runs workerd.** With installed adapter 14.4.3, both `astro dev` and `astro preview` integrate the Cloudflare Vite plugin. Do not add a parallel legacy `wrangler dev` workflow for the Astro app. This is confirmed by local adapter code and [Astro documentation](https://docs.astro.build/en/guides/integrations-guide/cloudflare/).
- **The environment is selected during build.** Named environments must be chosen with `CLOUDFLARE_ENV` before `astro build`; deploying one prebuilt artifact with a different environment flag is not a substitute. Check the generated `.wrangler/deploy/config.json` target. [Environment reference](https://developers.cloudflare.com/workers/vite-plugin/reference/cloudflare-environments/).
- **Node tooling is not the production runtime.** Node 26.13.0 builds the app; `workerd` serves requests. `nodejs_compat` does not turn it into a general Node server. Check parser and calculation dependencies under workerd before committing to them. [Node compatibility](https://developers.cloudflare.com/workers/runtime-apis/nodejs/).
- **Version URLs are public when enabled.** Cloudflare Access can protect them, but neither Access nor an unguessable URL isolates Supabase. [Version URLs](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/).
- **A cron configuration and a successful deploy do not prove a completed daily update.** The application needs a persisted success timestamp, valuation date, run ID and completeness status. A failed inflation fetch must preserve the last valid dataset and trigger a visible stale-data state.

## Operational Story

**Update, 2026-12-28.** GitHub Actions now has one role. It runs advisory [PR checks](../../docs/github-workflow.md#kontrole-pr-do-master) for review-ready PRs targeting `master` without deployment credentials. Cloudflare Workers Builds deploys preview on updates to `master`. The owner releases the accepted SHA to production manually. See the [deployment plan](../deployment/deploy-plan.md) for the current checklist and migration steps.

### Original proposal, 2026-11-16

The original decision assigned deployment after pushes to `master` to Cloudflare Workers Builds and excluded GitHub Actions. The following notes describe the proposed setup at that time.

- **Preview deploys**: manually build trusted PRs against a named preview environment and separate non-production Supabase project, then run `npx wrangler versions upload --preview-alias pr-123` against that preview Worker. Enable Version URLs and protect them with Cloudflare Access. Do not issue production credentials to fork PRs; run untrusted code without deployment secrets. No preview scheduler writes to production. This selects version uploads, not the optional newer Previews product. [Version URLs](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/).
- **Secrets**: application runtime variables live in per-environment Workers Secrets, local development values in gitignored `.dev.vars`, and build deployment credentials in Cloudflare Workers Builds settings. Runtime secrets remain separate from build-only secrets; migration credentials stay in the owner-controlled setup session. Preserve the current `astro:env/server` schema. The SSR client gets the Supabase public/anon credential and user sessions with RLS, never the job's privileged credential. The scheduled Worker gets only the database capability it needs. Secret values are not returned by ordinary secret-list operations, but anyone who can deploy code using them must be treated as having effective access. Primary-secret rotation is performed manually by the owner, followed by an approved redeploy. Use native token/resource scopes where available; verify their actual granularity rather than assuming a token can be limited to one Worker. [Workers Secrets](https://developers.cloudflare.com/workers/configuration/secrets/).
- **Rollback**: record both Worker version IDs on each release. Revert an affected Worker with `npx wrangler rollback <VERSION_ID> --name asset-ledger --yes`; substitute the scheduled Worker's name when reverting its code. A practical recovery target is minutes after diagnosis, not a measured guarantee. Restore compatible application code first; database repair is a separate reviewed operation. [Rollback behavior](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/).
- **Approval**: the owner reviews the first deploy plan at `context/deployment/deploy-plan.md` before production mutation. After that, use Cloudflare Workers Builds to run build checks and deploy on pushes to `master`, as requested by the user. Local integration checks and reviewed migrations remain separate release requirements. Read-only inspection and local verification can run unattended. Primary-secret rotation, database deletion and project deletion remain human-only operations. Paid-plan activation is an owner setup gate; this research does not enable billing.
- **Logs**: use `npx wrangler tail asset-ledger --format json` and `npx wrangler tail asset-ledger-jobs --format json` for live read-only inspection, and the Cloudflare build details/logs for deployment failures. Workers Logs is enabled in the current config for retained runtime inspection. Persist a separate job-success record because a live tail is not historical monitoring. Do not log portfolio values, cookies or credentials. [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/).

The proposed Worker names are `asset-ledger` and `asset-ledger-jobs`; they do not yet exist as verified remote resources. `wrangler.jsonc` still names `10x-astro-starter`. The starter GitHub Actions workflow targets `master` and performs checks without deployment. Disable it before publishing the initial repository under the updated no-GHA decision. The current local `main` branch must be reconciled with target production branch `master`; no branch rename or remote configuration has been performed.

## Risk Register

Likelihood and impact use L/M/H. Mitigations are required follow-up work, not claims of completed implementation.

| Risk                                                         | Source           | Likelihood | Impact | Mitigation                                                                                                                             |
| ------------------------------------------------------------ | ---------------- | ---------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Free CPU budget exceeded by SSR or daily calculation         | Devil's advocate | H          | M      | Budget Paid; measure actual CPU and split large batches before release.                                                                |
| Cron attached to a fetch-only entrypoint never calculates    | Devil's advocate | H          | H      | Implement and verify a separate scheduled Worker, including persisted completion evidence.                                             |
| UTC/local-date mismatch and stale results after midnight     | Devil's advocate | M          | H      | Derive all valuation dates in Europe/Warsaw; recompute stale purchases on access and after edits, independently of daily batch timing. |
| Failed inflation fetch violates the 24-hour requirement      | Unknown unknowns | M          | H      | Track source check and publication timestamps, retry failed runs and expose a stale-data condition; test recovery.                     |
| Partial batch results appear as complete totals              | Pre-mortem       | M          | H      | Publish one complete run or mark totals incomplete; use run IDs, idempotent writes and transactional publication.                      |
| Code rollback leaves incompatible schema or calculated data  | Devil's advocate | M          | H      | Use additive migrations and algorithm-versioned results; rehearse reverting code without reverting data.                               |
| Preview writes real portfolio data                           | Devil's advocate | M          | H      | Separate preview Supabase project and secrets; no production privileged credentials in previews or untrusted PRs.                      |
| Wrong build environment selects production bindings          | Unknown unknowns | M          | H      | Select CLOUDFLARE_ENV at build time and inspect the generated target before publishing.                                                |
| Dependency works in Node but fails in workerd                | Unknown unknowns | M          | M      | Run parser, auth and calculation verification through Astro dev/production preview with locked dependencies.                           |
| Public Version URL exposes an unfinished interface           | Unknown unknowns | M          | M      | Protect previews with Access and retain application authentication and RLS.                                                            |
| Unnoticed job failure produces trusted stale figures         | Pre-mortem       | M          | H      | Show last successful valuation date, persist job status and alert on missed/failed runs.                                               |
| Generic SUPABASE_KEY is mistaken for a privileged key        | Research finding | M          | H      | Document and verify credential type; use anon/publishable user access plus RLS for SSR, separate server-only job access.               |
| Supabase Free pauses or exceeds resource limits              | Research finding | M          | M      | Monitor the project's limits; Free can pause after inactivity, while Pro starts at USD 25/month; choose tier explicitly during setup.  |
| Starter CI and Worker identity conflict with the release plan | Research finding | H          | M      | Resolve branch and Worker identities in the reviewed deploy plan before provisioning.                                                  |
| Fallback platform introduces an unverified adapter           | Research finding | M          | M      | Revisit tech-stack.md first; verify exact adapter peers and build before accepting a migration.                                        |
| Vercel Schedules beta changes API or behavior                | Research finding | M          | M      | Fallback-only caveat checked 2026-11-16; recheck lifecycle before selecting it; selected Workers design does not depend on it.         |
| Fly remote MCP Beta lacks deployment workflows               | Research finding | M          | L      | Alternative-only caveat checked 2026-11-16; use documented flyctl deployment, not MCP assumptions.                                     |

Supabase pricing and inactivity policy were checked against its [official pricing page](https://supabase.com/pricing). No assumption is made that cron traffic permanently exempts a Free project from pausing.

## Getting Started

Commands below were checked against the installed adapter and Wrangler 4.156.0 CLI help. This is a preparation/deployment outline, not authorization to execute remote mutations. Keep the locked toolchain; do not bootstrap a second app or install the latest adapter merely to follow a newer tutorial.

1. From the project root, use Node 26.13.0 with `nvm use`, then `npm ci`. Preserve `package-lock.json`. Confirm `npx wrangler --version` reports 4.156.0. No global Wrangler installation is required.
2. Put local Supabase values in gitignored `.dev.vars` and run `npm run dev`. Local application development already uses workerd. Verify authentication, RLS and the intended Google callback before publishing; the current starter is not proof that Google sign-in is implemented.
3. Run `npm run build`, then `npm run preview` to inspect production output locally. Verify a deploy bundle with `npx wrangler deploy --dry-run`. Existing `npm run lint`, `npx astro check` and `npm run smoke` remain relevant project checks, with smoke requiring a running application and configured Supabase. These commands are recommendations, not reported test passes from this research.
4. Prepare and approve `context/deployment/deploy-plan.md`: configure Cloudflare Workers Builds on `master`, disable the starter GHA workflow, reconcile local `main`, name the Workers, select Supabase region/project and tier, define Google OAuth URLs, isolated preview bindings, scoped credentials, and implement the separate scheduled Worker. Choose a daily UTC trigger while calculating the Warsaw date explicitly; stale-date guards on reads and immediate recalculation on edits must cover the gap after local midnight. Validate GUS fetch/retry behavior and privileged job access. Configuration and code changes belong to that follow-up.
5. After that review and setup, the existing default-environment app workflow is `npm run build` followed by **`npx wrangler deploy`**, not `wrangler pages deploy`. For an explicitly configured named environment, build with `CLOUDFLARE_ENV=<name> npm run build` first, then deploy its generated target with `npx wrangler deploy`. The job Worker requires its own configuration and deploy command in the plan. Verify Google login, owner-only portfolio access, immediate edit recalculation, cron completion/freshness and a code rollback before treating the MVP as deployed.

Local verification performed for this document was read-only inspection plus `--help` checks for `deploy`, `versions upload`, `rollback` and `tail`. No build, application test, remote authentication, deployment, paid-plan activation or database change was performed.

## Out of Scope

The following were not configured or implemented in this research:

- Docker image configuration
- CI/CD pipeline setup
- Production-scale architecture, multi-region HA and disaster recovery
- Application features, calculation rules and GUS ingestion implementation

The next infrastructure action is a reviewed Plan Mode deploy plan using this document and `tech-stack.md`. `/10x-implement` is the skill's downstream hint; it does not replace the first-deployment review required by the repository instructions.
