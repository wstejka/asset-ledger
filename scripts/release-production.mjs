import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { fileURLToPath, URL } from "node:url";
import { unstable_readConfig } from "wrangler";
import { deploymentTargets } from "../src/lib/deployment-config.ts";
import {
  assertBuiltWorkerConfig,
  builtAppConfigPath,
  cloudflareAccountId,
  readBuiltWorkerConfig,
} from "./check-worker-build.mjs";
import { localProcessEnvironment } from "./local-process-supervisor.mjs";
import { readReleaseCheckout, runReleaseCommand } from "./preview-release.mjs";
import { createReleaseDatabase, readReleaseMigrationFiles } from "./release-migrations.mjs";

const repository = "wstejka/asset-ledger";
const production = deploymentTargets.production;
const workers = { jobs: "asset-ledger-jobs", app: production.workerName };
const previewWorkers = { jobs: "asset-ledger-jobs-preview", app: deploymentTargets.preview.workerName };
const deployOrder = ["jobs", "app"];
const fullSha = /^[0-9a-f]{40}$/;
const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const approvalPattern = /^https:\/\/github\.com\/wstejka\/asset-ledger\/pull\/([1-9]\d*)#issuecomment-([1-9]\d*)$/;
const wrangler = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
const jobsConfig = fileURLToPath(new URL("../workers/jobs/wrangler.jsonc", import.meta.url));

function sameFiles(a, b) {
  return Array.isArray(a) && a.length === b.length && a.every((file, index) => file === b[index]);
}

export function verifyProductionApproval(approvalLink, comment, sha, files) {
  const link = approvalPattern.exec(approvalLink);
  assert.ok(link, "Supply the owner’s approval comment URL from an AssetLedger pull request.");
  const [, pull, commentId] = link;
  assert.ok(
    comment?.html_url === approvalLink &&
      String(comment.id) === commentId &&
      comment.issue_url === `https://api.github.com/repos/${repository}/issues/${pull}` &&
      comment.user?.id === 19823433 &&
      comment.user.login === "wstejka" &&
      typeof comment.updated_at === "string",
    "The approval must come from the AssetLedger owner on the linked pull request.",
  );
  const document = /^```json\r?\n([\s\S]+)\r?\n```$/.exec(typeof comment.body === "string" ? comment.body.trim() : "");
  assert.ok(document, "The approval comment must contain one fenced JSON block.");
  let record;
  try {
    record = JSON.parse(document[1]);
  } catch {
    throw new Error("The owner’s approval comment does not contain valid JSON.");
  }
  const receipt = record?.receipt;
  assert.ok(
    receipt?.environment === "preview" &&
      receipt.access === "passed" &&
      fullSha.test(sha) &&
      receipt.sha === sha &&
      uuidPattern.test(receipt.buildId) &&
      uuidPattern.test(receipt.appVersionId) &&
      uuidPattern.test(receipt.jobsVersionId) &&
      sameFiles(receipt.migrations, files),
    "The preview receipt does not approve the pinned SHA and migration files.",
  );
  assert.ok(
    record.result === "accepted" &&
      [record.before, record.after].every(
        (observed) =>
          observed?.appVersionId === receipt.appVersionId && observed.jobsVersionId === receipt.jobsVersionId,
      ),
    "The owner’s acceptance must identify the same preview pair before and after testing.",
  );
  return {
    link: approvalLink,
    updatedAt: comment.updated_at,
    buildId: receipt.buildId,
    appVersionId: receipt.appVersionId,
    jobsVersionId: receipt.jobsVersionId,
  };
}

export function resolveProductionBaseline(active, legacy) {
  const pair = { appVersionId: active.app.id, jobsVersionId: active.jobs.id };
  assert.ok(
    Object.values(pair).every((id) => uuidPattern.test(id)),
    "Production Worker version IDs are invalid.",
  );
  if (fullSha.test(active.app.sha) && active.jobs.sha === active.app.sha) {
    return { ...pair, sha: active.app.sha };
  }
  assert.ok(!active.app.sha && !active.jobs.sha, "Production Workers have mixed or invalid tags. Reconcile the pair.");
  assert.ok(
    legacy &&
      fullSha.test(legacy.sha) &&
      legacy.appVersionId === pair.appVersionId &&
      legacy.jobsVersionId === pair.jobsVersionId &&
      uuidPattern.test(legacy.appBuildId) &&
      uuidPattern.test(legacy.jobsBuildId),
    "Untagged production versions require matching live IDs and an owner-verified Builds baseline.",
  );
  return { ...pair, sha: legacy.sha, appBuildId: legacy.appBuildId, jobsBuildId: legacy.jobsBuildId };
}

async function readVerifiedPair(services, expectedAppWorkersDev) {
  const pair = await services.readProductionPair();
  assert.equal(pair.jobs.workersDev, false, "Production jobs must have workers.dev disabled.");
  assert.equal(typeof pair.app.workersDev, "boolean", "Missing production app workers.dev state.");
  if (expectedAppWorkersDev !== undefined) {
    assert.equal(pair.app.workersDev, expectedAppWorkersDev, "Unexpected production app workers.dev state.");
  }
  return pair;
}

export async function preflightProduction({ sha, files, approvalLink, legacy }, services) {
  const approval = verifyProductionApproval(approvalLink, await services.readApproval(approvalLink), sha, files);
  const master = await services.readMaster();
  await services.assertAncestor(sha, master, "The accepted SHA must belong to origin/master.");
  await services.checkPreview(approval, sha);
  await services.checkBuilds();
  const active = await readVerifiedPair(services);
  const baseline = resolveProductionBaseline(active, legacy);
  await services.assertAncestor(baseline.sha, sha, "Production cannot be downgraded by an ordinary release.");
  await services.buildAndDryRun();
  const pending = await services.database.migrationPlan(files);
  if (!pending.length) await services.database.assertPortfolioSchema(files);
  return {
    environment: "production",
    sha,
    approval,
    baseline,
    appWorkersDevBefore: active.app.workersDev,
    workerDryRuns: deployOrder.map((worker) => workers[worker]),
    migrations: files,
    pending,
  };
}

export async function releaseProduction(plan, reviewed, services) {
  assert.ok(
    isDeepStrictEqual(plan, reviewed),
    "Production preflight changed. Review and save a fresh plan before applying.",
  );
  await services.checkBuilds();
  const active = await readVerifiedPair(services, plan.appWorkersDevBefore);
  assert.ok(
    active.app.id === plan.baseline.appVersionId && active.jobs.id === plan.baseline.jobsVersionId,
    "Production changed after preflight. Review the current pair before applying.",
  );
  await services.assertCheckout(plan.sha);
  const message = `asset-ledger-production-release:${plan.approval.buildId}`;
  try {
    await services.database.applyMigrations(plan.migrations, plan.pending);
    await services.assertCheckout(plan.sha);
    await services.checkBuilds();
    const current = await readVerifiedPair(services, plan.appWorkersDevBefore);
    assert.ok(
      current.app.id === active.app.id && current.jobs.id === active.jobs.id,
      "Production Workers changed during migration. Reconcile the pair before deploying.",
    );
    const jobsVersionId = await services.deploy("jobs", plan.sha, message);
    const afterJobs = await readVerifiedPair(services, plan.appWorkersDevBefore);
    assert.ok(
      afterJobs.app.id === active.app.id && afterJobs.jobs.id === jobsVersionId,
      "Production Workers changed during jobs deployment.",
    );
    const appVersionId = await services.deploy("app", plan.sha, message);
    const confirmed = await readVerifiedPair(services, true);
    assert.ok(
      confirmed.app.id === appVersionId &&
        confirmed.jobs.id === jobsVersionId &&
        deployOrder.every((worker) => confirmed[worker].sha === plan.sha && confirmed[worker].message === message),
      "Production Workers are not both serving the verified release versions.",
    );
    await services.checkBuilds();
    return { ...plan, appVersionId, jobsVersionId };
  } catch (error) {
    throw new Error(
      `Production release stopped. Reconcile the database and both Workers using the saved preflight. ${error.message}`,
      { cause: error },
    );
  }
}

function secret(value, name) {
  assert.ok(value?.trim(), `Supply ${name} from local protected storage.`);
  return value;
}

async function readApi(url, token, label) {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    redirect: "error",
    signal: globalThis.AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`${label} returned HTTP ${response.status}.`);
  }
  try {
    return await response.json();
  } catch {
    throw new Error(`${label} did not return valid JSON.`);
  }
}

async function readCloudflare(path, token, label) {
  const base = `https://api.cloudflare.com/client/v4/accounts/${cloudflareAccountId}`;
  const payload = await readApi(`${base}/${path}`, token, label);
  assert.ok(payload.success === true && payload.result, `${label} returned an unexpected result.`);
  return payload.result;
}

function readWorker(worker, path, token) {
  return readCloudflare(`workers/scripts/${worker}/${path}`, token, `Cloudflare ${worker} ${path.split("/")[0]}`);
}

const dailyValuationCron = "0 2,3,4 * * *";

function verifyProductionBindings(worker, bindings) {
  assert.ok(Array.isArray(bindings), `Production ${worker} version has no binding list.`);
  const values = new Map(bindings.filter(({ type }) => type === "plain_text").map(({ name, text }) => [name, text]));
  assert.ok(values.get("APP_ENV") === "production", "Unexpected production Worker environment.");
  assert.ok(
    values.get("EXPECTED_SUPABASE_PROJECT_REF") === production.projectRef,
    "Unexpected production Supabase target.",
  );
  if (worker === "jobs") {
    assert.equal(values.get("JOBS_ENABLED"), "true", "Production portfolio jobs must remain enabled.");
    const names = new Set(bindings.filter(({ type }) => type === "secret_text").map(({ name }) => name));
    for (const name of ["SUPABASE_KEY", "SUPABASE_URL", "SUPABASE_JOB_JWT"])
      assert.ok(names.has(name), "Missing job secret: " + name);
    assert.ok(
      !bindings.some(({ name }) => name === "JOBS_PREVIEW_FAIL_AT"),
      "A preview failure flag cannot be installed on production.",
    );
  } else {
    assert.ok(values.get("APP_ORIGIN") === production.origin, "Unexpected production app origin.");
    const secrets = new Set(bindings.filter(({ type }) => type === "secret_text").map(({ name }) => name));
    assert.ok(
      secrets.has("SUPABASE_URL") && secrets.has("SUPABASE_KEY"),
      "Production app Supabase runtime secrets are missing.",
    );
  }
}

async function readProductionWorker(worker, token) {
  const name = workers[worker];
  const deployment = (await readWorker(name, "deployments?per_page=1", token)).deployments?.[0];
  assert.ok(
    deployment?.versions?.length === 1 && deployment.versions[0].percentage === 100,
    `Production ${worker} must have one active version serving all traffic.`,
  );
  const id = deployment.versions[0].version_id;
  assert.ok(uuidPattern.test(id), `Production ${worker} version ID is invalid.`);
  const [version, subdomain, schedules, routes, domains] = await Promise.all([
    readWorker(name, `versions/${id}`, token),
    readWorker(name, "subdomain", token),
    readWorker(name, "schedules", token),
    readCloudflare(`workers/services/${name}/environments/production/routes`, token, `Production ${worker} routes`),
    readCloudflare(`workers/domains?service=${name}`, token, `Production ${worker} custom domains`),
  ]);
  assert.equal(version.id, id, `Cloudflare returned a different production ${worker} version.`);
  verifyProductionBindings(worker, version.resources?.bindings);
  assert.equal(subdomain.previews_enabled, false, `Production ${worker} must have Version URLs disabled.`);
  assert.deepEqual(
    schedules.schedules?.map(({ cron }) => cron),
    worker === "jobs" ? [dailyValuationCron] : [],
    "Unexpected production schedule for " + worker,
  );
  assert.ok(Array.isArray(routes) && !routes.length, `Production ${worker} must have no routes.`);
  assert.ok(Array.isArray(domains) && !domains.length, `Production ${worker} must have no custom domains.`);
  return {
    id,
    sha: version.annotations?.["workers/tag"],
    message: version.annotations?.["workers/message"],
    workersDev: subdomain.enabled,
  };
}

function readJson(path, label) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Error(`Could not read ${label} as JSON.`);
  }
}

function productionServices(env) {
  const productionToken = secret(env.PRODUCTION_CLOUDFLARE_API_TOKEN, "PRODUCTION_CLOUDFLARE_API_TOKEN");
  const buildsToken = env.PRODUCTION_BUILDS_API_TOKEN || productionToken;
  const previewTokens = {
    app: secret(env.PREVIEW_APP_CLOUDFLARE_API_TOKEN, "PREVIEW_APP_CLOUDFLARE_API_TOKEN"),
    jobs: secret(env.PREVIEW_JOBS_CLOUDFLARE_API_TOKEN, "PREVIEW_JOBS_CLOUDFLARE_API_TOKEN"),
  };
  assert.ok(
    !Object.values(previewTokens).includes(productionToken) && !Object.values(previewTokens).includes(buildsToken),
    "Use local production credentials separate from preview Builds credentials.",
  );
  const githubToken = secret(env.ASSET_LEDGER_GITHUB_READ_TOKEN, "ASSET_LEDGER_GITHUB_READ_TOKEN");
  const buildEnv = { ...localProcessEnvironment(), CI: "1", ASTRO_TELEMETRY_DISABLED: "1" };
  const wranglerEnv = {
    ...buildEnv,
    CLOUDFLARE_API_TOKEN: productionToken,
    CLOUDFLARE_ACCOUNT_ID: cloudflareAccountId,
    CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false",
    WRANGLER_LOG_SANITIZE: "true",
    WRANGLER_SEND_METRICS: "false",
  };
  const wranglerDeploy = (worker, args) =>
    runReleaseCommand(
      process.execPath,
      [
        wrangler,
        "deploy",
        ...args,
        ...(worker === "app" ? ["--config", builtAppConfigPath] : ["--config", jobsConfig, "--env", ""]),
      ],
      {
        env: wranglerEnv,
        capture: true,
        label: `Production ${worker} Wrangler deploy${args.includes("--dry-run") ? " dry-run" : ""}`,
      },
    );
  const templates = readJson(
    new URL("../context/deployment/cloudflare-builds-config.template.json", import.meta.url),
    "Builds configuration template",
  );
  return {
    database: createReleaseDatabase("production", env.PRODUCTION_SUPABASE_DB_URL),
    async readApproval(link) {
      const parsed = approvalPattern.exec(link);
      assert.ok(parsed, "Supply the owner’s approval comment URL from an AssetLedger pull request.");
      return readApi(
        `https://api.github.com/repos/${repository}/issues/comments/${parsed[2]}`,
        githubToken,
        "GitHub approval lookup",
      );
    },
    async readMaster() {
      await runReleaseCommand(
        "git",
        ["fetch", "--no-tags", `https://github.com/${repository}.git`, "refs/heads/master"],
        {
          env: { ...localProcessEnvironment(), GIT_TERMINAL_PROMPT: "0" },
          capture: true,
          label: "Fetch origin master",
          timeoutMs: 30_000,
        },
      );
      const tip = (
        await runReleaseCommand("git", ["rev-parse", "FETCH_HEAD"], { capture: true, label: "Fetched master SHA" })
      ).trim();
      assert.match(tip, fullSha, "GitHub did not return a full master SHA.");
      return tip;
    },
    async assertAncestor(ancestor, descendent, label) {
      await runReleaseCommand("git", ["merge-base", "--is-ancestor", ancestor, descendent], { capture: true, label });
    },
    async checkPreview(approval, sha) {
      await Promise.all(
        deployOrder.map(async (worker) => {
          const id = approval[`${worker}VersionId`];
          const version = await readWorker(previewWorkers[worker], `versions/${id}`, previewTokens[worker]);
          const message = version.annotations?.["workers/message"] ?? "";
          assert.ok(
            version.id === id &&
              version.annotations?.["workers/tag"] === sha &&
              message.startsWith("asset-ledger-preview-build:") &&
              uuidPattern.test(message.split(":")[1]) &&
              message.split(":").length === 2,
            `The accepted preview ${worker} version does not match the release SHA.`,
          );
        }),
      );
    },
    async checkBuilds() {
      await Promise.all(
        Object.values(workers).map(async (name) => {
          const tag = templates.workers.find((worker) => worker.worker_name === name)?.configuration?.script_tag;
          assert.ok(/^[0-9a-f]{32}$/.test(tag ?? ""), `Missing Cloudflare Builds script tag for ${name}.`);
          const config = await readCloudflare(`builds/workers/${tag}`, buildsToken, `Cloudflare Builds ${name}`);
          assert.ok(
            config.auto_build_enabled === false && config.previews_enabled === false,
            `Pause the production Builds connection for ${name} before releasing.`,
          );
        }),
      );
    },
    async readProductionPair() {
      const [jobs, app] = await Promise.all(deployOrder.map((worker) => readProductionWorker(worker, productionToken)));
      return { jobs, app };
    },
    async buildAndDryRun() {
      await runReleaseCommand("npm", ["run", "build"], { env: buildEnv, capture: true, label: "Production app build" });
      assertBuiltWorkerConfig(readBuiltWorkerConfig(), "production");
      const config = unstable_readConfig({ config: jobsConfig, env: "" });
      assert.ok(
        config.name === workers.jobs &&
          config.account_id === cloudflareAccountId &&
          config.vars.APP_ENV === "production" &&
          config.vars.EXPECTED_SUPABASE_PROJECT_REF === production.projectRef &&
          config.vars.JOBS_ENABLED === "true" &&
          config.workers_dev === false &&
          config.preview_urls === false &&
          !config.route &&
          !config.routes?.length,
        "Unexpected production jobs configuration.",
      );
      assert.deepEqual(config.triggers?.crons, [dailyValuationCron], "Unexpected production jobs schedule.");
      for (const worker of deployOrder) await wranglerDeploy(worker, ["--dry-run"]);
    },
    async assertCheckout(sha) {
      assert.equal(await readReleaseCheckout(), sha, "The release checkout changed after preflight.");
    },
    async deploy(worker, sha, message) {
      await wranglerDeploy(worker, ["--tag", sha, "--message", message]);
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const observed = await readProductionWorker(worker, productionToken);
        if (observed.sha === sha && observed.message === message && observed.workersDev === (worker === "app")) {
          return observed.id;
        }
        if (attempt < 2) await wait(1000);
      }
      throw new Error(`Production ${worker} did not activate the uploaded version.`);
    },
  };
}

async function main(args, env) {
  if (!args.length || (args.length === 1 && args[0] === "--help")) {
    console.log(
      "Usage: npm run --silent release:production -- <approval-comment-url> [--baseline <legacy.json>] [--apply <reviewed-preflight.json>]",
    );
    return;
  }
  const { values, positionals } = parseArgs({
    args,
    options: { baseline: { type: "string" }, apply: { type: "string" } },
    allowPositionals: true,
  });
  assert.equal(positionals.length, 1, "Supply one approval comment URL. Run with --help for usage.");
  const nodeVersion = readFileSync(new URL("../.nvmrc", import.meta.url), "utf8").trim();
  assert.equal(process.versions.node, nodeVersion, "Use the Node version from .nvmrc.");
  assert.ok(!env.WORKERS_CI && !env.CI, "Run the manual production release from the local release checkout.");
  const sha = await readReleaseCheckout();
  const files = await readReleaseMigrationFiles();
  const legacy = values.baseline ? readJson(values.baseline, "legacy production baseline") : undefined;
  const reviewed = values.apply ? readJson(values.apply, "reviewed production preflight") : undefined;
  const services = productionServices(env);
  const plan = await preflightProduction({ sha, files, approvalLink: positionals[0], legacy }, services);
  const output = reviewed ? await releaseProduction(plan, reviewed, services) : plan;
  console.log(JSON.stringify(output, null, 2));
}

if (import.meta.main) {
  try {
    await main(process.argv.slice(2), process.env);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
