import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { URL } from "node:url";
import { deploymentTargets } from "../src/lib/deployment-config.ts";
import { cloudflareAccountId } from "./check-worker-build.mjs";
import {
  assertPreviewBuildContext,
  assertPreviewTargets,
  checkPreviewAccess,
  previewJobsCron,
  previewWranglerEnvironment,
  readMasterSha,
  readReleaseCheckout,
  runPreviewWrangler,
} from "./preview-release.mjs";
import { assertReleaseId, previewReleaseLock } from "./preview-release-lock.mjs";
import { createReleaseDatabase, readReleaseMigrationFiles } from "./release-migrations.mjs";

const workers = { jobs: "asset-ledger-jobs-preview", app: deploymentTargets.preview.workerName };
const deployOrder = ["jobs", "app"];

async function waitForLock(lock, buildId, sha, { now = Date.now, pause = wait } = {}) {
  const deadline = now() + 90_000;
  do {
    if (await lock.acquire(buildId, sha)) return;
    const remaining = deadline - now();
    if (remaining <= 0) break;
    await pause(Math.min(remaining, 3000));
  } while (now() < deadline);
  const holder = await lock.status();
  throw new Error(`Preview stayed locked${holder ? ` by ${holder.holder}` : ""}. Check the cutover runbook.`);
}

export async function releasePreview({ sha, buildId, files }, { lock, readMaster, database, cloudflare, lockTiming }) {
  await waitForLock(lock, buildId, sha, lockTiming);
  let possiblyChanged = false;
  try {
    if ((await readMaster()) !== sha) return { skipped: "stale-master" };

    const pending = await database.migrationPlan(files);
    const active = await cloudflare.readPair();
    await cloudflare.checkAccess();

    possiblyChanged = pending.length > 0;
    await database.applyMigrations(files, pending);

    if ((await readMaster()) !== sha) {
      // The verified additive migrations remain applied. The newer build owns the next publication.
      possiblyChanged = false;
      return { skipped: "stale-master" };
    }

    const versionIds = {};
    for (const worker of deployOrder) {
      if (active[worker].sha === sha && active[worker].pipelineVersion) {
        versionIds[worker] = active[worker].id;
      } else {
        possiblyChanged = true;
        versionIds[worker] = await cloudflare.deploy(worker, sha, buildId);
      }
    }
    const confirmed = await cloudflare.readPair();
    for (const worker of deployOrder) {
      assert.equal(confirmed[worker].id, versionIds[worker], `Preview ${worker} changed during publication.`);
      assert.equal(confirmed[worker].sha, sha, `Preview ${worker} is not serving the release SHA.`);
    }
    await cloudflare.checkAccess();
    possiblyChanged = false;
    return {
      environment: "preview",
      sha,
      buildId,
      appVersionId: confirmed.app.id,
      jobsVersionId: confirmed.jobs.id,
      migrations: files,
      access: "passed",
    };
  } catch (error) {
    if (possiblyChanged) {
      throw new Error(
        `Preview lock retained for ${buildId}. Reconcile the database and both active versions. ${error.message}`,
        {
          cause: error,
        },
      );
    }
    throw error;
  } finally {
    if (!possiblyChanged) await lock.release(buildId);
  }
}

function cliJson(output, label) {
  try {
    return JSON.parse(output);
  } catch {
    throw new Error(`Wrangler returned unexpected JSON for ${label}.`);
  }
}

function validateBindings(worker, bindings) {
  assert.ok(Array.isArray(bindings), `Missing preview ${worker} bindings in active version.`);
  const values = new Map(bindings.filter(({ type }) => type === "plain_text").map(({ name, text }) => [name, text]));
  assert.equal(values.get("APP_ENV"), "preview", `Active ${worker} is not configured for preview.`);
  assert.equal(
    values.get("EXPECTED_SUPABASE_PROJECT_REF"),
    deploymentTargets.preview.projectRef,
    "Wrong active Supabase project.",
  );
  if (worker === "app") {
    assert.equal(values.get("APP_ORIGIN"), deploymentTargets.preview.origin, "Wrong stable preview origin.");
  } else {
    assert.equal(values.get("JOBS_ENABLED"), "true", "Preview daily valuation must be enabled.");
    assert.ok(
      bindings.some(({ name, type }) => name === "SUPABASE_JOB_JWT" && type === "secret_text"),
      "Missing preview valuation secret.",
    );
    const temporary = new Set(["JOBS_PREVIEW_FAIL_AT", "JOBS_HEARTBEAT_URL", "JOBS_HEARTBEAT_FROM_UTC"]);
    assert.ok(
      !bindings.some(({ name }) => temporary.has(name)),
      "Remove temporary preview jobs rehearsal settings before deployment.",
    );
  }
}

function previewCloudflare(env) {
  const tokens = Object.fromEntries(
    deployOrder.map((worker) => [worker, previewWranglerEnvironment(worker, env, true).CLOUDFLARE_API_TOKEN]),
  );
  assert.ok(tokens.app !== tokens.jobs, "Provide distinct preview Worker-scoped tokens.");
  const wrangler = (worker, args) => runPreviewWrangler(worker, args, env, true);

  const scriptSettings = async (worker, resource) => {
    const url = new URL(
      `/client/v4/accounts/${cloudflareAccountId}/workers/scripts/${workers[worker]}/${resource}`,
      "https://api.cloudflare.com",
    );
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${tokens[worker]}` },
      redirect: "error",
      signal: globalThis.AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Cloudflare could not read preview ${worker} ${resource} (HTTP ${response.status}).`);
    }
    const result = await response.json();
    assert.ok(result.success === true && result.result, `Unexpected preview ${worker} ${resource} response.`);
    return result.result;
  };

  const read = async (worker, verifySettings = false) => {
    const deployment = cliJson(await wrangler(worker, ["deployments", "status", "--json"]), `${worker} deployment`);
    assert.ok(
      deployment?.versions?.length === 1 && deployment.versions[0].percentage === 100,
      `Preview ${worker} must have one active version serving all traffic.`,
    );
    const { version_id: id } = deployment.versions[0];
    assertReleaseId(id);
    const version = cliJson(await wrangler(worker, ["versions", "view", id, "--json"]), `${worker} version`);
    assert.equal(version.id, id, `Cloudflare returned a different preview ${worker} version.`);
    if (verifySettings) {
      validateBindings(worker, version.resources?.bindings);
      const subdomain = await scriptSettings(worker, "subdomain");
      assert.ok(
        subdomain.enabled === (worker === "app") && subdomain.previews_enabled === false,
        `Unexpected preview ${worker} host or Version URLs. Check Cloudflare routing before deployment.`,
      );
      if (worker === "jobs") {
        const schedule = await scriptSettings(worker, "schedules");
        assert.deepEqual(
          schedule.schedules.map(({ cron }) => cron),
          [previewJobsCron],
          "Unexpected active preview valuation schedule.",
        );
      }
    }
    const sha = version.annotations?.["workers/tag"];
    const message = version.annotations?.["workers/message"];
    return { id, sha, message, pipelineVersion: /^asset-ledger-preview-build:[a-f0-9-]{36}$/.test(message ?? "") };
  };

  return {
    checkAccess: checkPreviewAccess,
    async readPair() {
      const jobs = await read("jobs", true);
      const app = await read("app", true);
      return { jobs, app };
    },
    async deploy(worker, sha, buildId) {
      const message = `asset-ledger-preview-build:${buildId}`;
      await wrangler(worker, ["deploy", "--tag", sha, "--message", message]);
      for (const attempt of [1, 2, 3]) {
        const version = await read(worker);
        if (version.sha === sha && version.message === message) return version.id;
        if (attempt < 3) await wait(1000);
      }
      throw new Error(`Preview ${worker} did not activate the version from this build.`);
    },
  };
}

async function main(env) {
  assert.equal(env.WORKERS_CI, "1", "Automatic preview deployment must run in Cloudflare Workers Builds.");
  const sha = assertPreviewBuildContext(await readReleaseCheckout(), env, "build");
  const buildId = env.WORKERS_CI_BUILD_UUID;
  assertReleaseId(buildId);
  assertPreviewTargets();
  const files = await readReleaseMigrationFiles();
  const database = createReleaseDatabase("preview", env.PREVIEW_SUPABASE_DB_URL);
  const result = await releasePreview(
    { sha, buildId, files },
    {
      lock: previewReleaseLock(database),
      readMaster: () => readMasterSha(env),
      database,
      cloudflare: previewCloudflare(env),
    },
  );
  if (result.skipped) {
    console.log(`Preview release skipped for ${sha}: GitHub master points to a different SHA.`);
  } else {
    console.log(`PREVIEW_RELEASE_RECEIPT ${JSON.stringify(result)}`);
  }
}

if (import.meta.main) {
  try {
    await main(process.env);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
