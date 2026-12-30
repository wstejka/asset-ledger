import assert from "node:assert/strict";
import test from "node:test";
import { deploymentTargets } from "../src/lib/deployment-config.ts";
import { assertBuiltWorkerConfig, cloudflareAccountId } from "./check-worker-build.mjs";
import { assertPreviewBuildContext, assertPreviewJobsConfig, previewWranglerEnvironment } from "./preview-release.mjs";

const sha = "a".repeat(40);
const ci = {
  WORKERS_CI: "1",
  WORKERS_CI_BRANCH: "master",
  WORKERS_CI_COMMIT_SHA: sha,
  CLOUDFLARE_ACCOUNT_ID: cloudflareAccountId,
  WRANGLER_CI_OVERRIDE_NAME: "asset-ledger-preview",
  WRANGLER_CI_MATCH_TAG: "preview-app-tag",
};

test("a preview build requires the full master checkout SHA and expected Cloudflare connection", () => {
  assert.equal(assertPreviewBuildContext(sha, ci, "build"), sha);
  assert.throws(
    () => assertPreviewBuildContext(sha, { ...ci, WORKERS_CI_COMMIT_SHA: "b".repeat(40) }, "build"),
    /checkout/,
  );
  assert.throws(() => assertPreviewBuildContext(sha.slice(0, 7), ci, "build"), /full commit SHA/);
  assert.throws(
    () => assertPreviewBuildContext(sha, { ...ci, CLOUDFLARE_ACCOUNT_ID: "another-account" }, "build"),
    /account/,
  );
  assert.throws(
    () => assertPreviewBuildContext(sha, { ...ci, WRANGLER_CI_OVERRIDE_NAME: "asset-ledger-jobs-preview" }, "build"),
    /wrong Worker/,
  );
});

test("the trusted test branch can only run the probe", () => {
  const probe = { ...ci, WORKERS_CI_BRANCH: "test/preview-probe", PREVIEW_PROBE_BRANCH: "test/preview-probe" };
  assert.equal(assertPreviewBuildContext(sha, probe, "probe"), sha);
  assert.throws(() => assertPreviewBuildContext(sha, probe, "build"), /master/);
  assert.throws(() => assertPreviewBuildContext(sha, { ...probe, PREVIEW_PROBE_BRANCH: "other" }, "probe"), /branch/);
  assert.throws(() => assertPreviewBuildContext(sha, { ...ci, PREVIEW_PROBE_BRANCH: "master" }, "probe"), /trusted/);
});

const appConfig = {
  name: "asset-ledger-preview",
  account_id: cloudflareAccountId,
  workers_dev: true,
  preview_urls: false,
  vars: {
    APP_ENV: "preview",
    APP_ORIGIN: deploymentTargets.preview.origin,
    EXPECTED_SUPABASE_PROJECT_REF: deploymentTargets.preview.projectRef,
  },
};

const jobsConfig = {
  name: "asset-ledger-jobs-preview",
  account_id: cloudflareAccountId,
  workers_dev: false,
  preview_urls: false,
  triggers: { crons: [] },
  vars: { ...appConfig.vars, JOBS_ENABLED: "false" },
};

test("the Worker checks reject swapped targets, other environments and unexpected dispatch paths", () => {
  assert.doesNotThrow(() => assertBuiltWorkerConfig(appConfig, "preview"));
  assert.doesNotThrow(() => assertPreviewJobsConfig(jobsConfig));
  assert.throws(() => assertBuiltWorkerConfig(jobsConfig, "preview"), /Worker name/);
  assert.throws(() => assertPreviewJobsConfig(appConfig), /Jobs Worker name/);
  assert.throws(() => assertBuiltWorkerConfig({ ...appConfig, preview_urls: true }, "preview"), /Version URL/);
  assert.throws(() => assertBuiltWorkerConfig({ ...appConfig, routes: ["example.com/*"] }, "preview"), /routes/);
  assert.throws(() => assertPreviewJobsConfig({ ...jobsConfig, account_id: "another-account" }), /account/);
  assert.throws(() => assertPreviewJobsConfig({ ...jobsConfig, routes: ["example.com/*"] }), /routes/);
  assert.throws(() => assertPreviewJobsConfig({ ...jobsConfig, triggers: { crons: ["0 2 * * *"] } }), /cron/);
  assert.throws(
    () =>
      assertPreviewJobsConfig({
        ...jobsConfig,
        vars: { ...jobsConfig.vars, EXPECTED_SUPABASE_PROJECT_REF: deploymentTargets.production.projectRef },
      }),
    /Supabase project/,
  );
});

test("Wrangler keeps the Builds target guards for app and isolates job and app credentials", () => {
  const tokens = {
    ...ci,
    CLOUDFLARE_API_TOKEN: "native-build-token",
    PREVIEW_APP_CLOUDFLARE_API_TOKEN: "app-token",
    PREVIEW_JOBS_CLOUDFLARE_API_TOKEN: "jobs-token",
    PREVIEW_SUPABASE_DB_URL: "database-url",
  };
  const app = previewWranglerEnvironment("app", tokens, true);
  const jobs = previewWranglerEnvironment("jobs", tokens, true);
  assert.equal(app.WRANGLER_CI_OVERRIDE_NAME, "asset-ledger-preview");
  assert.equal(app.WRANGLER_CI_MATCH_TAG, "preview-app-tag");
  assert.equal(jobs.WRANGLER_CI_OVERRIDE_NAME, undefined);
  assert.equal(jobs.WRANGLER_CI_MATCH_TAG, undefined);
  assert.equal(app.CLOUDFLARE_API_TOKEN, "app-token");
  assert.equal(jobs.CLOUDFLARE_API_TOKEN, "jobs-token");
  for (const env of [app, jobs]) {
    assert.equal(env.PREVIEW_SUPABASE_DB_URL, undefined);
    assert.equal(env.PREVIEW_APP_CLOUDFLARE_API_TOKEN, undefined);
    assert.equal(env.PREVIEW_JOBS_CLOUDFLARE_API_TOKEN, undefined);
  }
  assert.equal(previewWranglerEnvironment("jobs", tokens, false).CLOUDFLARE_API_TOKEN, undefined);
  assert.throws(() => previewWranglerEnvironment("jobs", ci, true), /PREVIEW_JOBS_CLOUDFLARE_API_TOKEN/);
});

test("the production app must expose only its own workers.dev hostname", () => {
  const config = {
    ...appConfig,
    name: deploymentTargets.production.workerName,
    vars: {
      APP_ENV: "production",
      APP_ORIGIN: deploymentTargets.production.origin,
      EXPECTED_SUPABASE_PROJECT_REF: deploymentTargets.production.projectRef,
    },
  };
  assert.doesNotThrow(() => assertBuiltWorkerConfig(config, "production"));
  for (const override of [
    { workers_dev: false },
    { preview_urls: true },
    { route: "example.com/*" },
    { vars: { ...config.vars, APP_ORIGIN: deploymentTargets.preview.origin } },
    { vars: { ...config.vars, EXPECTED_SUPABASE_PROJECT_REF: deploymentTargets.preview.projectRef } },
  ]) {
    assert.throws(() => assertBuiltWorkerConfig({ ...config, ...override }, "production"), assert.AssertionError);
  }
});
