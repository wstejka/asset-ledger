import assert from "node:assert/strict";
import test from "node:test";
import { deploymentTargets } from "../src/lib/deployment-config.ts";
import { createReleaseDatabase } from "./release-migrations.mjs";
import { preflightProduction, releaseProduction, resolveProductionBaseline } from "./release-production.mjs";

const sha = "a".repeat(40);
const older = "b".repeat(40);
const master = "c".repeat(40);
const newer = "d".repeat(40);
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const buildId = id(1);
const links = {
  approvalLink: "https://github.com/wstejka/asset-ledger/pull/12#issuecomment-42",
  issueUrl: "https://api.github.com/repos/wstejka/asset-ledger/issues/12",
};
const files = ["20261121125308_seed.sql", "20261121153000_guard.sql"];
const preview = { appVersionId: id(2), jobsVersionId: id(3) };
const previous = {
  jobs: { id: id(4), sha: older, workersDev: false },
  app: { id: id(5), sha: older, workersDev: false },
};

function makeComment({ author = "wstejka", acceptedSha = sha, after = preview, migrations = files } = {}) {
  const record = {
    receipt: { environment: "preview", sha: acceptedSha, buildId, ...preview, migrations, access: "passed" },
    result: "accepted",
    before: preview,
    after,
  };
  return {
    id: 42,
    html_url: links.approvalLink,
    issue_url: links.issueUrl,
    user: { login: author, id: 19823433 },
    updated_at: "2026-11-21T20:00:00Z",
    body: `\`\`\`json\n${JSON.stringify(record)}\n\`\`\``,
  };
}

function fixture() {
  const input = { sha, files, approvalLink: links.approvalLink };
  const events = [];
  let active = previous;
  const services = {
    readApproval: async () => makeComment(),
    readMaster: async () => master,
    async assertAncestor(ancestor, descendant, label) {
      const ancestors = { [master]: [sha, older, newer], [sha]: [older] };
      assert.ok(ancestor === descendant || ancestors[descendant]?.includes(ancestor), label);
    },
    checkPreview: async () => events.push("preview"),
    checkBuilds: async () => events.push("builds"),
    buildAndDryRun: async () => events.push("build-and-dry-run"),
    readProductionPair: async () => active,
    assertCheckout: async () => events.push("checkout"),
    database: {
      async migrationPlan() {
        events.push("migration-plan");
        return [files[1]];
      },
      async applyMigrations(all, pending) {
        assert.deepEqual(all, files);
        assert.deepEqual(pending, [files[1]]);
        events.push("apply");
      },
    },
    async deploy(worker, releaseSha, message) {
      events.push(worker);
      const versionId = worker === "jobs" ? id(6) : id(7);
      active = { ...active, [worker]: { id: versionId, sha: releaseSha, message, workersDev: worker === "app" } };
      return versionId;
    },
  };
  return { input, services, events, setActive: (pair) => (active = pair) };
}

test("preflight requires an owner approval of the checkout SHA and unchanged preview versions", async () => {
  for (const args of [
    { acceptedSha: newer },
    { author: "another-user" },
    { after: { ...preview, jobsVersionId: id(6) } },
    { migrations: [...files].reverse() },
  ]) {
    const { input, services, events } = fixture();
    services.readApproval = async () => makeComment(args);
    await assert.rejects(preflightProduction(input, services), /approval|receipt|acceptance/);
    assert.deepEqual(events, []);
  }
});

test("preflight rejects a checkout outside master and refuses a production downgrade before migrations", async () => {
  const { input, services, events, setActive } = fixture();
  services.readMaster = async () => older;
  await assert.rejects(preflightProduction(input, services), /must belong to origin\/master/);
  assert.deepEqual(events, []);

  services.readMaster = async () => master;
  setActive({ jobs: { ...previous.jobs, sha: newer }, app: { ...previous.app, sha: newer } });
  await assert.rejects(preflightProduction(input, services), /cannot be downgraded/);
  assert.ok(!events.includes("migration-plan") && !events.includes("apply"));
});

test("only a matching Builds baseline resolves a wholly untagged production pair", () => {
  const untagged = { app: { id: previous.app.id }, jobs: { id: previous.jobs.id } };
  const legacy = {
    sha: older,
    appVersionId: untagged.app.id,
    jobsVersionId: untagged.jobs.id,
    appBuildId: id(8),
    jobsBuildId: id(9),
  };
  assert.deepEqual(resolveProductionBaseline(untagged, legacy), legacy);
  assert.throws(() => resolveProductionBaseline(untagged), /require matching live IDs/);
  assert.throws(
    () => resolveProductionBaseline(untagged, { ...legacy, jobsVersionId: id(6) }),
    /require matching live IDs/,
  );
  assert.throws(() => resolveProductionBaseline({ ...untagged, jobs: previous.jobs }, legacy), /mixed or invalid tags/);
});

test("a remote-only production migration prevents all writes", async () => {
  const { input, services, events } = fixture();
  const ref = deploymentTargets.production.projectRef;
  services.database = createReleaseDatabase(
    "production",
    `postgres://postgres:synthetic@db.${ref}.supabase.co/postgres`,
    async (_cli, args) => {
      assert.deepEqual(args.slice(0, 2), ["migration", "list"]);
      events.push("migration-list");
      return JSON.stringify({
        migrations: [
          ...files.map((file) => ({ local: file.slice(0, 14), remote: "" })),
          { local: "", remote: "20261121180003" },
        ],
      });
    },
  );
  await assert.rejects(preflightProduction(input, services), /unexpected versions/);
  assert.deepEqual(events, ["preview", "builds", "build-and-dry-run", "migration-list"]);
});

test("apply compares the reviewed preflight and live baseline before deploying jobs and app in order", async () => {
  const { input, services, events, setActive } = fixture();
  const plan = await preflightProduction(input, services);
  assert.deepEqual(plan.workerDryRuns, ["asset-ledger-jobs", "asset-ledger"]);
  assert.deepEqual(plan.pending, [files[1]]);
  await assert.rejects(releaseProduction(plan, { ...plan, pending: [] }, services), /preflight changed/);
  setActive({ ...previous, app: { ...previous.app, id: id(9) } });
  await assert.rejects(releaseProduction(plan, plan, services), /changed after preflight/);
  assert.ok(!events.includes("apply"));

  setActive(previous);
  const receipt = await releaseProduction(plan, plan, services);
  assert.deepEqual(
    events.filter((event) => ["apply", "jobs", "app"].includes(event)),
    ["apply", "jobs", "app"],
  );
  assert.equal(receipt.sha, sha);
  assert.equal(receipt.jobsVersionId, id(6));
  assert.equal(receipt.appVersionId, id(7));
});

test("a migration failure stops Worker deployment and a partial Worker deploy stops with recovery instructions", async () => {
  const { input, services, events } = fixture();
  const plan = await preflightProduction(input, services);
  const apply = services.database.applyMigrations;
  services.database.applyMigrations = async () => {
    throw new Error("migration failed");
  };
  await assert.rejects(
    releaseProduction(plan, plan, services),
    /Reconcile the database and both Workers.*migration failed/,
  );
  assert.ok(!events.includes("jobs"));

  services.database.applyMigrations = apply;
  const deploy = services.deploy;
  services.deploy = async (worker, ...args) => {
    if (worker === "app") throw new Error("upload interrupted");
    return deploy(worker, ...args);
  };
  await assert.rejects(releaseProduction(plan, plan, services), /saved preflight.*upload interrupted/);
  assert.deepEqual(
    events.filter((event) => ["apply", "jobs", "app"].includes(event)),
    ["apply", "jobs"],
  );
  await assert.rejects(preflightProduction(input, services), /mixed or invalid tags/);
});

test("the reviewed route can start closed or open and must end open only for the app", async () => {
  for (const workersDev of [false, true]) {
    const { input, services, setActive } = fixture();
    setActive({ ...previous, app: { ...previous.app, workersDev } });
    const plan = await preflightProduction(input, services);
    assert.equal(plan.appWorkersDevBefore, workersDev);
    await releaseProduction(plan, plan, services);
  }
});

test("production refuses public jobs and unknown app routing before any writes", async () => {
  for (const pair of [
    { ...previous, jobs: { ...previous.jobs, workersDev: true } },
    { ...previous, app: { ...previous.app, workersDev: undefined } },
  ]) {
    const { input, services, events, setActive } = fixture();
    setActive(pair);
    await assert.rejects(preflightProduction(input, services), /workers\.dev/);
    assert.deepEqual(events, ["preview", "builds"]);
  }
});

test("a routing change with unchanged version IDs stops the release at each boundary", async () => {
  for (const [step, expectedWrites] of [
    [1, []],
    [2, ["apply"]],
    [3, ["apply", "jobs"]],
    [4, ["apply", "jobs", "app"]],
  ]) {
    const { input, services, events } = fixture();
    const plan = await preflightProduction(input, services);
    const read = services.readProductionPair;
    let reads = 0;
    services.readProductionPair = async () => {
      const pair = await read();
      if (++reads !== step) return pair;
      return { ...pair, app: { ...pair.app, workersDev: !pair.app.workersDev } };
    };
    await assert.rejects(releaseProduction(plan, plan, services), /workers\.dev/);
    assert.deepEqual(
      events.filter((event) => ["apply", "jobs", "app"].includes(event)),
      expectedWrites,
    );
  }
});

test("production refresh jobs are scheduled daily and remain private", async () => {
  const { unstable_readConfig } = await import("wrangler");
  for (const [name, flag, cron] of [
    ["jobs", "JOBS_ENABLED", "0 2,3,4 * * *"],
    ["catalog", "CATALOG_ENABLED", "0 6 * * *"],
  ]) {
    const config = unstable_readConfig({ config: "workers/" + name + "/wrangler.jsonc", env: "" });
    assert.equal(config.name, "asset-ledger-" + name);
    assert.equal(config.vars.APP_ENV, "production");
    assert.equal(config.vars.EXPECTED_SUPABASE_PROJECT_REF, deploymentTargets.production.projectRef);
    assert.equal(config.vars[flag], "true");
    assert.equal(config.workers_dev, false);
    assert.equal(config.preview_urls, false);
    assert.deepEqual(config.triggers.crons, [cron]);
    assert.equal(config.route, undefined);
    assert.equal(config.routes?.length ?? 0, 0);
  }
});
