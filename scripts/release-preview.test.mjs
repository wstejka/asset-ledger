import assert from "node:assert/strict";
import test from "node:test";
import { releasePreview } from "./release-preview.mjs";

const sha = "a".repeat(40);
const newerSha = "b".repeat(40);
const buildId = "00000000-0000-0000-0000-000000000001";
const newerBuildId = "00000000-0000-0000-0000-000000000002";
const files = ["20261121153000_guard.sql"];
const first = { sha, buildId, files };
const second = { sha: newerSha, buildId: newerBuildId, files };

function fixture() {
  const events = [];
  const states = { jobs: { id: "old-jobs" }, app: { id: "old-app" } };
  let owner;
  let master = sha;
  const components = {
    lock: {
      async acquire(holder) {
        if (owner) return false;
        owner = holder;
        events.push(`acquire:${holder}`);
        return true;
      },
      async release(holder) {
        assert.equal(holder, owner);
        owner = undefined;
        events.push(`release:${holder}`);
      },
      async status() {
        return owner ? { holder: owner } : null;
      },
    },
    async readMaster() {
      return master;
    },
    database: {
      async migrationPlan() {
        events.push("plan");
        return [];
      },
      async applyMigrations() {
        events.push("migrate/readback");
      },
    },
    cloudflare: {
      async readPair() {
        return { ...states };
      },
      async checkAccess() {
        events.push("access");
      },
      async deploy(worker, versionSha) {
        assert.ok(owner, "Worker changes require the lock.");
        events.push(`${worker}:${versionSha}`);
        const id = `${worker}-for-${versionSha}`;
        states[worker] = { id, sha: versionSha, pipelineVersion: true };
        return id;
      },
    },
  };
  return { components, events, advanceMaster: () => (master = newerSha), owner: () => owner };
}

test("migration drift releases the lock without deploying and an ambiguous apply failure preserves it", async () => {
  const { components, events, owner } = fixture();
  components.database.migrationPlan = async () => {
    throw new Error("unexpected shared catalog versions");
  };
  await assert.rejects(releasePreview(first, components), /catalog versions/);
  assert.equal(owner(), undefined);
  components.database.migrationPlan = async () => files;
  components.database.applyMigrations = async () => {
    throw new Error("connection lost");
  };
  await assert.rejects(releasePreview(first, components), /lock retained/);
  assert.equal(owner(), buildId);
  assert.ok(!events.some((event) => /^(app|jobs):/.test(event)));
});

test(
  "rapid pushes serialize through the pair, and rerunning the superseded build skips DB and Workers",
  { timeout: 5000 },
  async () => {
    const { components, events, advanceMaster } = fixture();
    const inJobs = Promise.withResolvers();
    const jobsContinue = Promise.withResolvers();
    const waiting = Promise.withResolvers();
    const retried = Promise.withResolvers();
    const originalDeploy = components.cloudflare.deploy;
    components.cloudflare.deploy = async (worker, versionSha) => {
      if (worker === "jobs" && versionSha === sha) {
        inJobs.resolve();
        await jobsContinue.promise;
      }
      return originalDeploy(worker, versionSha);
    };
    components.lockTiming = {
      now: () => 0,
      pause: async () => {
        waiting.resolve();
        await retried.promise;
      },
    };
    const oldest = releasePreview(first, components);
    await inJobs.promise;
    advanceMaster();
    const newest = releasePreview(second, components);
    await waiting.promise;
    assert.equal(events.filter((event) => event === "plan").length, 1);
    jobsContinue.resolve();
    await oldest;
    retried.resolve();
    const receipt = await newest;
    assert.equal(receipt.sha, newerSha);
    assert.equal(receipt.appVersionId, `app-for-${newerSha}`);
    assert.equal(receipt.jobsVersionId, `jobs-for-${newerSha}`);
    assert.deepEqual(
      events.filter((event) => /^(app|jobs):/.test(event)),
      [`jobs:${sha}`, `app:${sha}`, `jobs:${newerSha}`, `app:${newerSha}`],
    );
    assert.deepEqual(await releasePreview(first, components), { skipped: "stale-master" });
    assert.equal(events.filter((event) => event === "plan").length, 2);
  },
);

test("a newer GitHub head detected after migration skips both Workers and releases the lock", async () => {
  const { components, events, owner, advanceMaster } = fixture();
  components.database.migrationPlan = async () => files;
  components.database.applyMigrations = async () => advanceMaster();
  assert.deepEqual(await releasePreview(first, components), { skipped: "stale-master" });
  assert.equal(owner(), undefined);
  assert.ok(!events.some((event) => /^(app|jobs):/.test(event)));
});

test("a partial deployment keeps the lock until reconciliation, then reuses the existing jobs version", async () => {
  const { components, events, owner } = fixture();
  const originalDeploy = components.cloudflare.deploy;
  components.cloudflare.deploy = async (worker, versionSha) => {
    if (worker === "app") throw new Error("app upload interrupted");
    return originalDeploy(worker, versionSha);
  };
  await assert.rejects(releasePreview(first, components), /lock retained.*app upload interrupted/);
  assert.equal(owner(), buildId);
  let now = 0;
  components.lockTiming = {
    now: () => now,
    pause: async () => {
      now += 90_000;
    },
  };
  await assert.rejects(releasePreview({ ...first, buildId: newerBuildId }, components), /stayed locked/);

  await components.lock.release(buildId);
  components.cloudflare.deploy = originalDeploy;
  const receipt = await releasePreview({ ...first, buildId: newerBuildId }, components);
  assert.equal(owner(), undefined);
  assert.equal(receipt.jobsVersionId, `jobs-for-${sha}`);
  assert.equal(receipt.appVersionId, `app-for-${sha}`);
  assert.deepEqual(
    events.filter((event) => /^(app|jobs):/.test(event)),
    [`jobs:${sha}`, `app:${sha}`],
  );
});
