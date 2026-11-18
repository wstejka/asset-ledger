# 10x Astro Starter

![](./public/template.png)

A modern, opinionated starter template for building fast, accessible web applications.

## Tech Stack

- [Astro](https://astro.build/) v7 - Modern web framework with server-first rendering
- [React](https://react.dev/) v19 - UI library for interactive components
- [TypeScript](https://www.typescriptlang.org/) v6 - Type-safe JavaScript
- [Tailwind CSS](https://tailwindcss.com/) v4 - Utility-first CSS framework
- [Supabase](https://supabase.com/) - Authentication and backend-as-a-service
- [Cloudflare Workers](https://workers.cloudflare.com/) - Edge deployment runtime

## Prerequisites

- Node.js v26.13.0 (as specified in `.nvmrc`)
- npm (comes with Node.js)

## Getting Started

1. Clone the repository:

```bash
git clone https://github.com/przeprogramowani/10x-astro-starter.git
cd 10x-astro-starter
```

2. Install dependencies:

```bash
npm install
```

3. Set up Supabase and configure environment variables — see [Supabase Configuration](#supabase-configuration) below.

4. Create a `.dev.vars` file for local Cloudflare dev secrets:

```bash
cp .env.example .dev.vars
```

5. Run the development server:

```bash
npm run dev
```

## Available Scripts

- `npm run dev` - Start development server (Cloudflare workerd runtime)
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `npm run lint` - Run ESLint with type-checked rules
- `npm run lint:fix` - Auto-fix ESLint issues
- `npm run format` - Run Prettier
- `npm run smoke` - Smoke test the auth flow against a running server (`BASE_URL`, defaults to `http://localhost:4321`)

## Project Structure

```md
.
├── src/
│ ├── layouts/ # Astro layouts
│ ├── pages/ # Astro pages
│ │ └── api/ # API endpoints
│ ├── components/ # UI components (Astro & React)
│ └── assets/ # Static assets
├── public/ # Public assets
├── wrangler.jsonc # Cloudflare Workers config
```

## Supabase Configuration

This project uses [Supabase](https://supabase.com/) for authentication. Environment variables are declared via Astro's `astro:env` schema and are treated as **server-only secrets** — they are never exposed to the client.

### First-time setup (local, no cloud project needed)

Requires [Docker](https://www.docker.com/) and ~7 GB RAM.

1. Create your `.env` file:

```bash
cp .env.example .env
```

2. Initialize the local Supabase project (creates a `supabase/` config folder):

```bash
npx supabase init
```

3. Start the local stack (downloads Docker images on first run):

```bash
npx supabase start
```

4. Copy the credentials printed by the CLI into your `.env` and `.dev.vars`:

```
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_KEY=<anon key from CLI output>
```

5. To stop the stack when done:

```bash
npx supabase stop
```

The local Studio UI is available at `http://localhost:54323`.

Apply the additive portfolio migration to local Supabase with `npx supabase migration up --local`. The `purchases` table has owner-only RLS; anonymous clients have no table grants. See `supabase/migrations/` and the deployment plan before applying migrations to a hosted project.

### Using a cloud Supabase project instead

If you prefer to use a hosted Supabase project, add these variables to your `.env` and `.dev.vars` files:

| Variable       | Description                                                |
| -------------- | ---------------------------------------------------------- |
| `SUPABASE_URL` | Project URL from Supabase dashboard → Settings → API       |
| `SUPABASE_KEY` | `anon` public key from Supabase dashboard → Settings → API |

```
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_KEY=<anon-key>
```

### Email confirmation in local development

By default Supabase requires email confirmation before a user can sign in. To skip this during local development:

1. Open the Supabase dashboard for your project
2. Go to **Authentication → Email → Confirm email**
3. Toggle it **off**

Users can then sign in immediately after sign-up without clicking a confirmation link.

### Auth routes

| Route                 | Description                                                             |
| --------------------- | ----------------------------------------------------------------------- |
| `/auth/signin`        | Google sign-in; password form only locally                              |
| `/auth/signup`        | Local-only password sign-up form                                        |
| `/auth/confirm-email` | Local-only post-signup page                                             |
| `/dashboard`          | Example protected page (redirects to `/auth/signin` if unauthenticated) |

Route protection is handled in `src/middleware.ts`. Add paths to the `PROTECTED_ROUTES` array there to require authentication.

## Deployment

This project deploys to [Cloudflare Workers](https://workers.cloudflare.com/).

The application uses the default production target `asset-ledger` and named target `asset-ledger-preview`. For preview, run `CLOUDFLARE_ENV=preview npm run build` before deploying its generated configuration. Inspect `.wrangler/deploy/config.json` and the referenced file before publishing; a deploy flag cannot retarget an existing Astro build.

Runtime app values are `APP_ENV`, `APP_ORIGIN`, `EXPECTED_SUPABASE_PROJECT_REF`, `SUPABASE_URL` and `SUPABASE_KEY`. Use `.dev.vars.example` for local development with disposable Supabase. The app rejects cross-environment project references, privileged keys and missing configuration with HTTP 503. See [configuration contracts](docs/reference/contract-surfaces.md) for exact identities.

Daily jobs have a separate config, `workers/jobs/wrangler.jsonc`. Both job targets are disabled scaffolds with empty cron lists. They do not fetch CPI or calculate portfolios yet. Do not enable them before the job implementation and acceptance checks in [the deployment plan](context/deployment/deploy-plan.md).

1. Build the project:

```bash
npm run build
npm run check:worker-build -- production
```

2. Deploy with Wrangler:

```bash
npx wrangler deploy
```

Set `SUPABASE_URL` and `SUPABASE_KEY` as secrets in your Cloudflare dashboard or via `npx wrangler secret put`.

The app key must be a Supabase publishable/anon key. Google client secrets belong in Supabase provider settings; job credentials never belong in the app Worker. Use the reviewed first-deploy procedure for initial secret installation, preview Access protection and release verification. Preview is deployed behind Access. Production app/jobs resources exist for Builds setup with public ingress disabled and no production runtime secrets; see the plan for verified remote state.

Run `npm run test:deployment` for the environment isolation checks, then lint, Astro diagnostics, build, dry-run and the local integration smoke before a release.

## Smoke test

`scripts/smoke.mjs` is a dependency-free Node script that walks the whole auth flow (sign-up, sign-in, protected page, sign-out) over HTTP. Run it against the dev server or the production preview after dependency upgrades:

```bash
npm run dev            # or: npm run build && npm run preview
BASE_URL=http://localhost:4321 npm run smoke
```

It needs disposable local Supabase with email confirmation disabled. The smoke script rejects non-loopback app URLs.

> **Note:** this script exists primarily to guard the development of the starter itself — it is a fast sanity check that dependency upgrades did not break the build, the Cloudflare adapter or the Supabase auth flow. It is **not** a substitute for a real test suite. Once you build your own product on top of this starter, add proper tests (unit, integration, end-to-end) suited to your application.

## Deployment automation

Cloudflare Workers Builds is the selected runner for checks and automatic deployment after pushes to `master`. Configuration and acceptance checks are tracked in [the deployment plan](context/deployment/deploy-plan.md). The remote connections have not been configured yet.

GitHub Actions is disabled for now. Its starter workflow is preserved in `.github/disabled-workflows/ci.yml` for reference. Run Supabase integration smoke checks locally against disposable data; production migrations remain a separate reviewed release step.

## License

MIT

Hosted authentication uses Google through `/api/auth/google` and the PKCE callback `/auth/callback`. Password fixtures are available only locally. Login on a preview Version URL redirects to the stable preview host so cookies survive the round trip. Run `npm run test:auth` for validation tests and `npm run smoke` only against disposable local Supabase.

## Session and RLS integration checks

- `npm run test:rls:local` checks purchase CRUD as two synthetic users and an anonymous client after local migrations have been applied.
- `npm run test:rls:preview` runs the same checks against the fixed isolated preview project. It obtains the existing setup credential through the authenticated CLI and uses it only to create/delete its own synthetic users. Purchase operations run with each user's session, never the admin key. The script cannot target production.
- `npm run test:session:local` requires Docker and a free local app port 4321. It temporarily restarts local Supabase with 60-second access tokens, builds/starts workerd, waits for real JWT expiry and tests concurrent refresh, rotation, identity isolation, cookies/cache headers and failed refresh. It restores the original 3600-second configuration and stops its app in `finally`. No hosted auth settings are changed. If forcibly terminated, restore `jwt_expiry = 3600` in `supabase/config.toml`, then run `npx supabase stop` and `npx supabase start` without `--no-backup` or any database reset.

Integration checks require local Docker or protected preview setup access and are separate from credential-free Cloudflare Builds checks. Fixture identities are named `security-test-<uuid>@example.com` and are removed after each run. If cleanup fails, inspect only those synthetic identities in the stated test project; do not delete the owner's account.

During Cloudflare Builds bootstrap, production workers.dev and Version URLs remain disabled. A successful build deploys a Worker version without opening the public production URL. Public activation is tracked separately in the deployment plan.
