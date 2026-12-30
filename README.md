# AssetLedger

AssetLedger tracks purchases of Polish retail Treasury bonds in the EDO, ROS and ROD series. For each purchase, it shows the principal and gross interest accrued through the valuation date. You can filter the list by purchase date. The totals always cover your entire portfolio.

[Architecture](#architecture) · [Local setup](#local-setup) · [Example purchase](#example-purchase) · [Tests](#tests) · [Documentation](#documentation)

## Architecture

Astro renders the initial portfolio on Cloudflare Workers. React then sends edits to the purchases API. The app and the background job share one library for calculating interest.

```mermaid
flowchart TD
    browser["Browser · React"] <-->|HTML and JSON| app["App Worker<br/>Astro SSR and API"]
    gus["Statistics Poland · GUS"] -->|CPI readings| jobs["Valuation Worker"]
    sources["Ministry of Finance and<br/>obligacjeskarbowe.pl"] -->|Issue documents| catalog["Catalog Worker"]

    app <-->|Session| auth["Supabase Auth"]
    auth <-->|OAuth| google["Google"]
    app -.-> engine["Shared valuation library"]
    jobs -.-> engine
    app <-->|Purchases| db[("Supabase PostgreSQL")]
    jobs <-->|CPI and valuations| db
    catalog -->|Verified issues| db
```

Solid arrows show data flow. Dotted arrows show which Workers import the valuation library.

| Component                                      | What it does                                                                                                                                                   |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Astro and React](src/components/portfolio)    | Astro renders pages on the server. React handles the forms, filters and purchase list. The UI uses TypeScript and Tailwind CSS.                                |
| [Purchases API](src/lib/purchase-api.ts)       | Handles `GET` and `POST` at `/api/purchases` and `PATCH` and `DELETE` at `/api/purchases/:id`. Checks sessions, validates input and detects conflicting edits. |
| [Valuation engine](src/lib/bonds/calculate.ts) | Uses fractions to calculate compound interest. It rounds the value of one bond to the nearest grosz before multiplying by the quantity.                        |
| [Supabase](supabase/migrations)                | Provides authentication and stores purchases, the bond catalog and historical CPI readings in PostgreSQL. Row-level security protects each user's purchases.   |
| [Cloudflare Workers](workers)                  | Hosts the app. Separate workers run scheduled jobs and update the bond catalog.                                                                                |

## How the portfolio works

Sign in to see your purchases. The app checks your session, and PostgreSQL row-level security policies restrict access to your own records.

Choose a bond issue from the catalog, enter the purchase date and quantity, then check the interest rate and margin. You can edit a purchase or confirm its permanent deletion. If someone edits the purchase in another tab, you have to review the updated details before you can delete it.

The first year uses the rate you recorded at purchase. In later years, the rate depends on the margin and inflation as measured by the consumer price index, or CPI. Interest compounds annually and stops accruing at maturity. If a required CPI reading is missing, the app still shows the principal and marks interest as unavailable.

## Local setup

You'll need Git, a running Docker installation and the Node.js version in [`.nvmrc`](.nvmrc). Use the npm version listed under `packageManager` in [package.json](package.json). These commands assume you have nvm installed and SSH access to GitHub.

```bash
git clone git@github.com:wstejka/asset-ledger.git
cd asset-ledger
nvm install
npm ci
npx supabase start
npx supabase migration up --local
cp .dev.vars.example .dev.vars
```

Run `npx supabase status`. Copy the local publishable or anon key into `SUPABASE_KEY` in `.dev.vars`. Keep the other values from the [template](.dev.vars.example). The app rejects privileged keys such as `service_role`. Keep keys and passwords out of Git.

Start the development server.

```bash
npm run dev
```

[Create a local account](http://localhost:4321/auth/signup), [sign in](http://localhost:4321/auth/signin) and open [your portfolio](http://localhost:4321/dashboard). Use an email address and password locally. The hosted app uses Google sign-in.

You can inspect the local database in [Supabase Studio](http://localhost:54323). When you're done, press Ctrl+C to stop the server, then run `npx supabase stop`.

## Example purchase

Start with an empty portfolio. Click **Dodaj nowe** to add a purchase. Use the same values as the [EDO1124 valuation test](tests/e2e/portfolio-edo1124.spec.ts). This issue has already matured, so you'll get the same result regardless of when you run the example.

| Issue   | Purchase date    | Bonds | First-year rate | Margin |
| ------- | ---------------- | ----: | --------------: | -----: |
| EDO1124 | 15 November 2014 |     2 |            6.5% |  1.25% |

The Polish form accepts `6,5` for the rate and `1,25` for the margin. Click **Zapisz zakup** to save, then reload the page. You should see one purchase. Both the purchase and the portfolio summary should show **PLN 200.00 in principal** and **PLN 151.10 in gross interest**.

Change the quantity to one bond and save. The totals should drop to PLN 100.00 in principal and PLN 75.55 in gross interest. Delete the purchase and confirm. The portfolio should now be empty.

## Tests

After `npm ci`, you can run these checks without a local database.

| Command                      | Coverage                                                                                                              |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `npm run test:vitest`        | Vitest suites covering bond calculations and error handling when reading or deleting purchases.                       |
| `npm run test:release:quick` | Six suites covering valuation, purchases, scheduled jobs, preview releases, the portfolio UI and deployment settings. |
| `npm run verify:cloudflare`  | ESLint, Astro diagnostics, deployment configuration and authentication checks.                                        |

### Browser tests

A purchase can disappear after a reload, or the portfolio totals can disagree with the purchase list. [Section 5 of the test plan](context/foundation/test-plan.md#5-quality-gates) covers this risk. The [EDO1124 test](tests/e2e/portfolio-edo1124.spec.ts) checks the purchase count, principal and interest before and after a reload. The [deletion tests](tests/e2e/portfolio-delete.spec.ts) cover edits in another tab and lost server responses.

1. Start local Supabase and configure `.dev.vars` as described in [Local setup](#local-setup).
2. Use the local signup form to create a separate test account. Leave its portfolio empty.
3. Create `.env.e2e` in the project root. Git ignores this file. Set `E2E_USERNAME` to the account's email address and `E2E_PASSWORD` to its password. Use one `NAME=value` pair per line.
4. Install Chromium and run Playwright.

```bash
npx playwright install chromium
npm run test:e2e
```

The [E2E script](scripts/test-e2e.mjs) builds a temporary copy of the app and runs it on port 4323. You can leave the development server running on port 4321. Run `npx playwright show-report` to open the report.

### Integration and data isolation

Apply the migrations to your local test database, then run these suites in order.

```bash
npm run test:purchases:local
npm run test:rls:local
```

The first suite needs port 4322 free. It tests the purchases API over HTTP and calls the database functions directly. The second checks access permissions for two users and an anonymous client. Both scripts create and remove their own test accounts.

- `npm run smoke` tests signup, sign-in and sign-out against a running local server and a disposable database.
- `npm run test:session:local` needs port 4321 free. It restarts local Supabase with a temporary 60-second token lifetime. If you interrupt the test, check that `jwt_expiry` in [config.toml](supabase/config.toml) is back to 3600. If needed, restore that value, run `npx supabase stop`, then run `npx supabase start`.
- `npm run test:rls:preview` requires Supabase CLI access to the dedicated preview project. The script uses each test user's session for purchase operations.

## Deployment

[GitHub Actions](.github/workflows/pr-checks.yml) checks pull requests. After a merge to `master`, Cloudflare Workers Builds deploys the preview behind Cloudflare Access. A production release requires separate approval for the commit tested in preview.

You can check the preview build locally without deploying it.

```bash
CLOUDFLARE_ENV=preview npm run build
npm run check:worker-build -- preview
```

Choose the target environment at build time. Before releasing, review the [configuration contracts](docs/reference/contract-surfaces.md), [preview checklist](context/deployment/deploy-plan.md#preview-cutover-checklist) and [production release procedure](context/deployment/deploy-plan.md#phase-7-first-production-deployment). Scheduled jobs have their own [Worker configuration](workers/jobs/wrangler.jsonc).

## Documentation

Most project documents are in Polish.

- [Product requirements](context/foundation/prd.md) and [roadmap](context/foundation/roadmap.md)
- [Technology stack](context/foundation/tech-stack.md) and [infrastructure](context/foundation/infrastructure.md)
- [Test plan](context/foundation/test-plan.md) and [testing tools](context/foundation/test-stack.md)
- [GitHub Issues and pull request workflow](docs/github-workflow.md)
- [Change archive](context/archive). For an example of 10xWorkflow, see the [plan](context/archive/2026-12-30-delete-bond-purchase/plan.md) and [implementation review](context/archive/2026-12-30-delete-bond-purchase/reviews/impl-review.md) for deleting a bond purchase.

## License

MIT
