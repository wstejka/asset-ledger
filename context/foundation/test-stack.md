# Test stack

## E2E

<!-- Written by /10x-e2e-setup. Re-run it to change this section; other skills only read it. -->

- runner: Playwright Test, @playwright/test 1.66.1
- config: playwright.config.ts
- single-spec command: `npx playwright test tests/e2e/<name>.spec.ts`
- full-suite command: `npx playwright test`
- base URL: http://localhost:4322
- port: 4322 (E2E_PORT from .env, detected default 4321 from Astro preview, override with E2E_PORT)
- web server command: `npm run build && npm run preview -- --port 4322`, reuseExistingServer disabled everywhere
- auth setup project: setup (tests/e2e/auth.setup.ts), credentials from E2E_USERNAME / E2E_PASSWORD in .env. Use local Supabase (`npx supabase start`) and a dedicated account created at `/auth/signup`. Cloudflare preview uses .dev.vars at build time. Keep APP_ORIGIN in .env and .dev.vars equal to the base URL. Before testing signed-in purchases, verify local migrations with `npx supabase migration list --local`. The dashboard can open even when the purchases API fails because `get_bond_catalog` is missing.
- storageState: playwright/.auth/user.json (gitignored)
- seed: tests/e2e/seed.spec.ts — protects #5 against anonymous access to the dashboard and the purchases API.
- browser CLI: playwright-cli, command skill at .agents/skills/playwright-cli/SKILL.md
- updated: 2026-12-29

## AssetLedger E2E conventions

Follow [the local E2E rules](../../tests/e2e/e2e-quality-rules.md) for all portfolio tests. Run local Playwright and `npm run test:purchases:local` separately. Both use port 4322 on this worktree.
