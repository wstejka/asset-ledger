import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { unstable_readConfig } from "wrangler";
import { deploymentTargets } from "../src/lib/deployment-config.ts";
import {
  assertBuiltWorkerConfig,
  builtAppConfigPath,
  cloudflareAccountId,
  readBuiltWorkerConfig,
} from "./check-worker-build.mjs";
import { localProcessEnvironment, supervise } from "./local-process-supervisor.mjs";

const repoRoot = fileURLToPath(new URL("../", import.meta.url));
const wrangler = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
const jobsConfigPath = "workers/jobs/wrangler.jsonc";
const preview = deploymentTargets.preview;
const jobsName = "asset-ledger-jobs-preview";
const fullSha = /^[0-9a-f]{40}$/;

export function assertPreviewBuildContext(head, env, mode) {
  assert.match(head, fullSha, "Checkout must give a full commit SHA.");
  assert.equal(env.WORKERS_CI_COMMIT_SHA, head, "Workers Builds commit does not match the checkout.");
  if (mode === "probe") {
    assert.equal(env.WORKERS_CI, "1", "The preview probe must run in Cloudflare Workers Builds.");
    assert.ok(
      env.PREVIEW_PROBE_BRANCH && env.PREVIEW_PROBE_BRANCH !== "master",
      "Set the trusted preview probe branch.",
    );
    assert.equal(env.WORKERS_CI_BRANCH, env.PREVIEW_PROBE_BRANCH, "Unexpected preview probe branch.");
  } else {
    assert.equal(env.WORKERS_CI_BRANCH, "master", "The preview release must come from master.");
  }
  if (env.WORKERS_CI === "1") {
    assert.equal(env.CLOUDFLARE_ACCOUNT_ID, cloudflareAccountId, "Unexpected Workers Builds account.");
    assert.equal(env.WRANGLER_CI_OVERRIDE_NAME, preview.workerName, "Workers Builds is attached to the wrong Worker.");
    assert.ok(env.WRANGLER_CI_MATCH_TAG, "Workers Builds did not provide the connected Worker's tag.");
  }
  return head;
}

export const previewJobsCron = "0 2 * * *";

export function assertPreviewJobsConfig(config) {
  assert.equal(config.name, jobsName, "Jobs Worker name does not match the preview release target.");
  assert.equal(config.account_id, cloudflareAccountId, "Unexpected jobs Cloudflare account.");
  assert.equal(config.vars.APP_ENV, "preview", "Unexpected jobs environment.");
  assert.equal(config.vars.EXPECTED_SUPABASE_PROJECT_REF, preview.projectRef, "Unexpected jobs Supabase project.");
  assert.ok(["true", "false"].includes(config.vars.JOBS_ENABLED), "Unexpected preview jobs flag.");
  const crons = config.vars.JOBS_ENABLED === "true" ? [previewJobsCron] : [];
  assert.deepEqual(config.triggers?.crons, crons, "Unexpected preview jobs cron schedule.");
  assert.equal(config.workers_dev, false, "Preview jobs must have workers.dev disabled.");
  assert.equal(config.preview_urls, false, "Preview jobs must have Version URLs disabled.");
  assert.equal(config.route, undefined, "Preview jobs must have no route.");
  assert.equal(config.routes?.length ?? 0, 0, "Preview jobs must have no routes.");
}

export function previewWranglerEnvironment(worker, env, authenticated) {
  assert.ok(worker === "app" || worker === "jobs", "Unexpected preview Worker target.");
  const result = {
    ...localProcessEnvironment(),
    CI: "1",
    CLOUDFLARE_ACCOUNT_ID: cloudflareAccountId,
    CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false",
    WRANGLER_LOG_SANITIZE: "true",
    WRANGLER_SEND_METRICS: "false",
  };
  if (worker === "app") {
    for (const key of ["WRANGLER_CI_OVERRIDE_NAME", "WRANGLER_CI_MATCH_TAG"]) {
      if (env[key]) result[key] = env[key];
    }
  }
  if (authenticated) {
    const key = worker === "app" ? "PREVIEW_APP_CLOUDFLARE_API_TOKEN" : "PREVIEW_JOBS_CLOUDFLARE_API_TOKEN";
    assert.ok(env[key], `Set ${key} to the token scoped to the target Worker.`);
    result.CLOUDFLARE_API_TOKEN = env[key];
  }
  return result;
}

export async function runReleaseCommand(
  command,
  args,
  { env = localProcessEnvironment(), capture = false, label = command, timeoutMs = 120_000 } = {},
) {
  let output = "";
  try {
    await supervise(command, args, {
      cwd: repoRoot,
      env,
      inheritOutput: !capture,
      onStdout: capture ? (chunk) => (output += chunk) : undefined,
      timeoutMs,
    });
  } catch (error) {
    throw new Error(`${label} failed: ${error.message}`, { cause: error });
  }
  return output;
}

export async function readReleaseCheckout({ requireClean = true } = {}) {
  for (const directory of [repoRoot, resolve(repoRoot, "workers/jobs")]) {
    const localFile = readdirSync(directory).find((name) =>
      [".env", ".dev.vars"].some(
        (prefix) => name === prefix || (name.startsWith(`${prefix}.`) && name !== `${prefix}.example`),
      ),
    );
    assert.ok(!localFile, "Use a clean release checkout without local .env or .dev.vars files.");
  }
  if (requireClean) {
    const status = await runReleaseCommand("git", ["status", "--porcelain", "--untracked-files=all"], {
      capture: true,
      label: "Release checkout status",
    });
    assert.ok(status === "", "Use a release checkout with clean tracked files and no untracked inputs.");
  }
  const head = (await runReleaseCommand("git", ["rev-parse", "HEAD"], { capture: true, label: "Release SHA" })).trim();
  assert.match(head, fullSha, "Checkout must give a full commit SHA.");
  return head;
}

export function assertPreviewTargets() {
  assertBuiltWorkerConfig(readBuiltWorkerConfig(), "preview");
  const jobs = unstable_readConfig({ config: resolve(repoRoot, jobsConfigPath), env: "preview" });
  assertPreviewJobsConfig(jobs);
  assert.equal(jobs.vars.JOBS_ENABLED, "true", "Preview builds must preserve daily valuation.");
}

export function runPreviewWrangler(worker, args, env, authenticated = false) {
  const config = worker === "app" ? ["--config", builtAppConfigPath] : ["--config", jobsConfigPath, "--env", "preview"];
  return runReleaseCommand(process.execPath, [wrangler, ...args, ...config], {
    env: previewWranglerEnvironment(worker, env, authenticated),
    capture: authenticated,
    label: `Wrangler ${worker} ${args.slice(0, 2).join(" ")}`,
    timeoutMs: args[0] === "deploy" ? 120_000 : 25_000,
  });
}

export async function readMasterSha(env) {
  let sha;
  if (env.ASSET_LEDGER_GITHUB_READ_TOKEN) {
    const response = await fetch("https://api.github.com/repos/wstejka/asset-ledger/git/ref/heads/master", {
      headers: { Authorization: `Bearer ${env.ASSET_LEDGER_GITHUB_READ_TOKEN}`, Accept: "application/vnd.github+json" },
      redirect: "error",
      signal: globalThis.AbortSignal.timeout(15_000),
    });
    assert.equal(response.status, 200, "Could not read master using the repository read token.");
    sha = (await response.json()).object?.sha;
  } else {
    const refs = await runReleaseCommand(
      "git",
      ["ls-remote", "--exit-code", "https://github.com/wstejka/asset-ledger.git", "refs/heads/master"],
      {
        env: { ...localProcessEnvironment(), GIT_TERMINAL_PROMPT: "0" },
        capture: true,
        label: "GitHub master lookup",
        timeoutMs: 15_000,
      },
    );
    sha = refs.split(/\s+/, 1)[0];
  }
  assert.match(sha ?? "", fullSha, "GitHub did not return a full master SHA.");
  return sha;
}

export async function checkPreviewAccess() {
  for (const path of ["/dashboard", "/api/purchases", "/auth/callback"]) {
    const response = await fetch(new URL(path, preview.origin), {
      redirect: "manual",
      signal: globalThis.AbortSignal.timeout(15_000),
    });
    await response.body?.cancel();
    assert.equal(response.status, 302, `Expected anonymous Cloudflare Access redirect for ${path}.`);
    const location = new URL(response.headers.get("location") ?? "", preview.origin);
    assert.ok(
      location.origin === "https://gentle-mountain-cb73.cloudflareaccess.com" &&
        location.pathname.startsWith("/cdn-cgi/access/login/"),
      `Unexpected Access redirect for ${path}.`,
    );
  }
}

async function main(mode, env) {
  assert.ok(mode === "build" || mode === "probe", "Specify build or probe.");
  const head = await readReleaseCheckout({ requireClean: mode === "probe" });
  const nodeVersion = readFileSync(resolve(repoRoot, ".nvmrc"), "utf8").trim();
  assert.equal(process.versions.node, nodeVersion, "Use the Node version from .nvmrc.");
  assertPreviewBuildContext(head, env, mode);

  const buildEnv = { ...localProcessEnvironment(), CI: "1", ASTRO_TELEMETRY_DISABLED: "1" };
  for (const script of [
    "verify:cloudflare",
    "test:purchases:unit",
    "test:portfolio-jobs:unit",
    "test:preview-release",
  ]) {
    await runReleaseCommand("npm", ["run", script], { env: buildEnv, label: script });
  }
  await runReleaseCommand("npm", ["run", "build"], {
    env: { ...buildEnv, CLOUDFLARE_ENV: "preview" },
    label: "Preview app build",
  });
  assertPreviewTargets();
  await runPreviewWrangler("app", ["deploy", "--dry-run"], env);
  await runPreviewWrangler("jobs", ["deploy", "--dry-run"], env);

  if (mode === "probe") {
    assert.ok(
      env.PREVIEW_APP_CLOUDFLARE_API_TOKEN !== env.PREVIEW_JOBS_CLOUDFLARE_API_TOKEN,
      "Supply two distinct Worker-scoped preview tokens.",
    );
    await runPreviewWrangler("app", ["deployments", "list", "--json"], env, true);
    await runPreviewWrangler("jobs", ["deployments", "list", "--json"], env, true);
    await checkPreviewAccess();
    const master = await readMasterSha(env);
    console.log(`Preview read-only probe passed for ${head}; master is ${master}. Verify token scopes in Cloudflare.`);
  }
}

if (import.meta.main) {
  try {
    await main(process.argv[2], process.env);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
