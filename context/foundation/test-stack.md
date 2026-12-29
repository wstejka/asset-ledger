# Test stack

## E2E

<!-- Written by /10x-e2e-setup. Re-run it to change this section; other skills only read it. -->

- runner: Playwright Test, @playwright/test 1.66.1
- config: playwright.config.ts
- single-spec command: `npm run test:e2e -- tests/e2e/<name>.spec.ts`
- full-suite command: `npm run test:e2e`
- base URL: http://localhost:4323
- port: 4323 (E2E_PORT set by scripts/test-e2e.mjs in the temporary project)
- web server command: `npm run build && npm run preview -- --port 4323`, reuseExistingServer disabled everywhere
- auth setup project: setup (tests/e2e/auth.setup.ts), credentials from E2E_USERNAME / E2E_PASSWORD in .env.e2e
- storageState: playwright/.auth/user.json in the temporary project, removed after each run
- seed: tests/e2e/seed.spec.ts — protects #5 against anonymous access to the dashboard and the purchases API.
- browser CLI: playwright-cli, command skill at .agents/skills/playwright-cli/SKILL.md
- updated: 2026-12-29

## AssetLedger E2E conventions

Follow [the local E2E rules](../../tests/e2e/e2e-quality-rules.md) for all portfolio tests.

## Isolated local run

Use `npm run test:e2e` with the local Supabase stack running. Run `npm ci` and `npx playwright install chromium` once. Check migrations with `npx supabase migration list --local` and create the test account at `/auth/signup`. Set only `E2E_USERNAME` and `E2E_PASSWORD` in the ignored `.env.e2e` for a dedicated local account with an empty portfolio. Keep the local public Supabase key in `.dev.vars`. No changes to the development origin are needed.

The runner builds a temporary copy of the current application and tests on port 4323. It leaves the development server on 4321 and purchase integration on 4322 alone. Open `playwright-report/index.html` for results. To run one spec use `npm run test:e2e -- tests/e2e/portfolio-edo1124.spec.ts`.
