---
starter_id: 10x-astro-starter
package_manager: npm
project_name: asset-ledger
hints:
  language_family: js
  team_size: solo
  deployment_target: cloudflare-workers
  ci_provider: cloudflare-workers-builds
  ci_default_flow: auto-deploy-on-push
  production_branch: master
  bootstrapper_confidence: first-class
  path_taken: standard
  quality_override: false
  self_check_answers: null
  has_auth: true
  has_payments: false
  has_realtime: false
  has_ai: false
  has_background_jobs: true
---

## Why this stack

AssetLedger is a small web application with a five-week MVP timeline. The user accepted the recommended 10x Astro Starter, combining Astro, React, TypeScript and Supabase for the interface, authentication and PostgreSQL database. Google sign-in, portfolio tables with per-user access policies, and daily inflation retrieval and interest recalculation must be added. Payments, realtime updates and AI are outside the MVP. The user explicitly selected Cloudflare Workers, matching the starter's current README and overriding the registry's older Cloudflare Pages deployment default. The 2026-11-16 decision assigned deployment to Cloudflare Workers Builds and excluded GitHub Actions.

On 2026-12-28 the owner approved one exception for GitHub Actions. [PR checks](../../docs/github-workflow.md#kontrole-pr-do-master) provide advisory feedback for review-ready PRs to `master`. Cloudflare Workers Builds deploys preview after updates to `master`, including merges. The owner releases the accepted SHA to production manually. Supabase migrations remain a separate reviewed release step. See context/deployment/deploy-plan.md for configuration and acceptance checks. Scaffolding support is first-class, so occasional manual setup may be needed. The selected project name is asset-ledger; this hand-off is stored alongside the PRD in the existing asset_ledger directory.
