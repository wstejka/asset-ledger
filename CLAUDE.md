# Rules for AI

This file provides guidance to AI Agent when working with code in this repository.

## Task status and GitHub workflow

Before every task status change, read and follow [docs/github-workflow.md](docs/github-workflow.md). This also applies when planning, implementation or archiving tools change the status.

`context/foundation/roadmap.md` is the source of task statuses. Update it first, then reflect its statuses and recorded blockers in the corresponding GitHub issue labels and open/closed state. Synchronization is one-way: roadmap → GitHub. Do not import GitHub status changes into the roadmap. Verify consistency after updating; if GitHub cannot be updated, report the pending synchronization.

## 10x branches and pull requests

Start every new slice by creating a separate directory for its branch with `git worktree add` before writing any change files, including during `/10x-new`. Keep the main checkout on `master`.

**One 10x change = one branch = one pull request.** Use the same branch for all implementation phases of a given `context/changes/<change-id>/` plan. Commit each completed phase separately. Open a single PR targeting `master` after all phases are complete.

**Protected `master`**. Push only to the PR branch. Direct pushes, force pushes and deletion of `master` are blocked, including for administrators. Before merging, verify that GitHub Actions [PR checks](docs/github-workflow.md#kontrole-pr-do-master) passed for the latest PR commit. Mark drafts ready for review to run the job. Fix failures on the same branch and wait for the new result. No reviewer approval or mutation test is required to merge.

When asked to clean up archived local branches, verify that their work is preserved and back up any unsaved changes first. Remove each associated worktree directory with `git worktree remove`, then delete the local branch. Leave remote branches and unrelated worktrees untouched. Verify both `git branch` and `git worktree list` before reporting completion.

## Key conventions

- **Path alias**: `@/*` maps to `./src/*` (tsconfig paths).
- **Astro components** for static content/layout; **React components** only when interactivity is needed.
- **Tailwind class merging**: use the `cn()` helper from `@/lib/utils` (clsx + tailwind-merge) for conditional/merged class names. Do not concatenate class strings manually.
- **shadcn/ui**: components live in `src/components/ui/`, "new-york" style variant. Install new ones with `npx shadcn@latest add [name]`.
- **API routes**: use uppercase `GET`, `POST` exports; validate input with zod.
- **Supabase migrations**: `supabase/migrations/` using naming format `YYYYMMDDHHmmss_short_description.sql`. Always enable RLS on new tables with granular per-operation, per-role policies.
- **React**: no Next.js directives ("use client" etc.). Extract hooks to `src/components/hooks/`.
- **Services/helpers** go in `src/lib/` (or `src/lib/services/` for extracted business logic).
- **Shared types** (entities, DTOs) go in `src/types.ts`.

## Commands

- `npm run dev` — start dev server (Cloudflare workerd runtime)
- `npm run build` — production build (SSR via `@astrojs/cloudflare`)
- `npm run preview` — preview production build
- `npm run lint` — ESLint with type-checked rules
- `npm run lint:fix` — auto-fix lint issues
- `npm run test:rls:local` / `npm run test:rls:preview` — direct API ownership and anonymous-access checks for purchases; synthetic fixtures are cleaned up. Preview is a fixed non-production target.
- `npm run test:session:local` — real expired-token refresh under workerd; restarts local Supabase temporarily with 60-second tokens and restores 3600 seconds. Requires Docker and free port 4321. Keep it outside Cloudflare Builds.
- `npm run test:deployment` — environment isolation, public-key configuration guard and disabled-job checks
- `npm run verify:cloudflare` — lint, Astro diagnostics and the current deployment tests
- `npm run check:worker-build -- production` or `-- preview` — verify the generated target before an upload
- `npm run format` — Prettier (includes prettier-plugin-astro + prettier-plugin-tailwindcss)
- `npm run smoke` — dependency-free auth-flow smoke test (`scripts/smoke.mjs`) against a running server, `BASE_URL` env (default `http://localhost:4321`). Run against disposable local Supabase after dependency upgrades. It creates a synthetic user; never run it against production.

Pre-commit hooks: husky + lint-staged runs `eslint --fix` on `*.{ts,tsx,astro}` and `prettier --write` on `*.{json,css,md}`.

## Architecture

**Astro 7 SSR app** with React 19 islands, Tailwind 4, Supabase auth, and shadcn/ui components. Deployed to Cloudflare Workers.

### Rendering mode

Full server-side rendering (`output: "server"` in astro.config.mjs). All pages are server-rendered by default. API routes must export `const prerender = false`.

### Auth flow

- `src/lib/supabase.ts` — creates a Supabase SSR client using `@supabase/ssr` with cookie-based sessions. Uses `astro:env/server` for `SUPABASE_URL` and `SUPABASE_KEY` (server-only secrets declared in astro.config.mjs `env.schema`).
- `src/middleware.ts` — runs on every request, resolves the current user, attaches to `context.locals.user`. Redirects unauthenticated users away from routes listed in `PROTECTED_ROUTES`.
- Hosted Google initiation: `src/pages/api/auth/google.ts`; PKCE exchange: `src/pages/auth/callback.ts`. Success always redirects to `/dashboard`; login starts on APP_ORIGIN.
- API endpoints: `src/pages/api/auth/{signin,signup,signout}.ts`. Password signin/signup are local-only; deployed users use Google.
- The request-scoped SSR client is stored in `locals.supabase`. It uses HttpOnly cookies, Secure outside local mode, and propagates cache headers. SSR responses are private/no-store.
- Auth pages: `src/pages/auth/{signin,signup,confirm-email}.astro`
- Protected page example: `src/pages/dashboard.astro`

### Environment

- Node.js v26.13.0 (see `.nvmrc`)
- Env vars: `SUPABASE_URL`, `SUPABASE_KEY` (copy `.env.example` to `.env` for Node, or `.dev.vars` for Cloudflare local dev)
- Local Supabase: `npx supabase start` (requires Docker)
- Local app identity: `APP_ENV=local`, `APP_ORIGIN=http://localhost:4321`, `EXPECTED_SUPABASE_PROJECT_REF=local`. Copy `.dev.vars.example` and use only the local Supabase public/anon key.
- Cloudflare local dev: secrets go in `.dev.vars` (gitignored)
- Deploy: `npx wrangler deploy` (requires Cloudflare account + `wrangler` auth)

## Deployment

Cloudflare Workers Builds will run checks and deploy after merges into `master`. Setup and verification are tracked in `context/deployment/deploy-plan.md`; do not assume the remote build connections already exist. Supabase migrations remain a separate reviewed release step. GitHub Actions runs required [PR checks](docs/github-workflow.md#kontrole-pr-do-master) for review-ready PRs targeting `master` without deployment credentials. The starter remains disabled in `.github/disabled-workflows/ci.yml`.

The app uses root `wrangler.jsonc`; select preview at build time with `CLOUDFLARE_ENV=preview npm run build`. Jobs use the separate `workers/jobs/wrangler.jsonc` and Wrangler `--env preview`. Both job environments have empty crons and `JOBS_ENABLED=false`; their entrypoint is a disabled scaffold. Before remote publication, verify the generated app target and complete the remaining Access/secrets/release gates in the plan. See `docs/reference/contract-surfaces.md` for exact environment names and Supabase references.

## Unit and contract tests

Use Vitest for new unit and contract tests. Import test APIs from `vitest`,
restore spies after each test and use controlled inputs for external services.
Keep existing `node:test` suites runnable until migrated. When migrating a suite,
register it in `vitest.config.ts` and preserve the existing npm entry point.
Keep workerd and local Supabase integration runners separate.

- `npm run test:vitest` runs the Vitest suites registered in the project.
- `npm run test:cpi` runs the GUS contracts and CPI freshness simulations.
- `npm run test:portfolio-jobs:unit` also runs the legacy monitoring suite.
- `npm run test:mutation:cpi` runs Stryker with Vitest and per-test coverage.
  Review `reports/mutation/cpi.html`. Check the scoped ranges in
  `stryker.cpi.config.mjs` after moving production code.

## Mutation testing

Repo uses Stryker for selective mutation testing on risk-critical modules.
Run it only for code covered by the current change or a risk from test-plan.md,
prefer narrowed scope with --mutate "path/to/file.ts:start-end", and do not chase
100% mutation score. Survived mutants should be reviewed one by one: add an
assertion only when the mutant represents a user-visible or business-relevant bug.
