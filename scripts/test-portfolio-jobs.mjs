import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, URL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { client, testUsers } from "./security-test-support.mjs";
import { localProcessEnvironment, supervise } from "./local-process-supervisor.mjs";

const isolatedUrl = "http://127.0.0.1:55421";
const leaseDay = "2026-11-17T02:00:00Z";
const acceptedDay = "2026-11-19T02:00:00Z";
const nextDay = "2026-11-20T02:00:00Z";
const failureDay = "2026-11-21T02:00:00Z";
const fixture = {
  bond_type: "EDO",
  issue: "EDO0632",
  purchase_date: "2022-06-15",
  quantity: 2,
  first_year_rate: "6.5",
  margin: "1.25",
};

const exportPath = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const pass = (name) => process.send({ type: "pass", name });

function response(result) {
  if (result.error) throw new Error(`Test database operation failed (${result.error.code})`);
  return result.data;
}

async function verifyJob({ target, users, jobJwt }) {
  assert.equal(target.url, isolatedUrl);
  const job = createClient(target.url, target.key, { accessToken: async () => jobJwt });
  const rpc = async (name, args) => response(await job.rpc(name, args));
  const owner = client(target);
  response(await owner.auth.signInWithPassword({ email: users[0].email, password: users[0].password }));
  const add = async () =>
    response(
      await owner
        .from("purchases")
        .insert({ ...fixture, user_id: users[0].id })
        .select("id")
        .single(),
    );
  const purchase = await add();
  const list = async () => response(await owner.rpc("get_own_purchases")).purchases;
  const current = async () => rpc("get_portfolio_cpi");
  const before = await current();

  const lease = (time, seconds = 60) =>
    rpc("begin_portfolio_job", {
      p_scheduled_at: time,
      p_engine_version: "bonds-v1",
      p_lease_seconds: seconds,
    });
  const valuations = async (claim) =>
    (await rpc("get_portfolio_job_purchases", { p_attempt_id: claim.attemptId })).map(({ id, revision }) => ({
      id,
      revision,
      status: "available",
      interest_pln: "1.00",
    }));
  const record = (claim) =>
    rpc("record_portfolio_cpi_check", { p_attempt_id: claim.attemptId, p_outcome: "unchanged" });
  const publish = (claim, entries) =>
    job.rpc("publish_portfolio_job", {
      p_attempt_id: claim.attemptId,
      p_dataset_version: claim.datasetVersion,
      p_content: null,
      p_valuations: entries,
    });
  const fail = (claim) =>
    rpc("fail_portfolio_job", { p_attempt_id: claim.attemptId, p_error_code: "publication_conflict" });

  const expired = await lease(leaseDay, 1);
  assert.equal(await lease(leaseDay), null);
  await delay(1150);
  const replacement = await lease(leaseDay);
  assert.equal(replacement.attemptNumber, 2);
  assert.equal(await record(replacement), true);
  assert.equal((await publish(expired, [])).error?.message, "portfolio_job_lease_lost");
  assert.equal(await fail(replacement), true);
  pass("expired and overlapping leases cannot publish");

  let inserted;
  for (const change of [
    async () => response(await owner.from("purchases").update({ quantity: 3 }).eq("id", purchase.id)),
    async () => {
      inserted = await add();
    },
    async () => response(await owner.from("purchases").delete().eq("id", inserted.id)),
  ]) {
    const claim = await lease(leaseDay);
    assert.equal(await record(claim), true);
    const snapshots = await valuations(claim);
    await change();
    assert.equal((await publish(claim, snapshots)).error?.message, "portfolio_job_purchases_changed");
    assert.equal((await current()).datasetVersion, before.datasetVersion);
    assert.equal((await current()).latestRun.status, "running");
    assert.equal(await fail(claim), true);
    assert.equal((await current()).latestRun.status, "failed");
  }
  assert.equal((await list())[0].valuation, null);
  pass("edit, insert and delete conflicts roll back valuations and leave CPI unchanged");

  const { createTestHarness } = await import("wrangler");
  const server = createTestHarness({
    workers: [
      {
        configPath: exportPath("./fixtures/portfolio-jobs-wrangler.jsonc"),
        secrets: {
          APP_ENV: "local",
          EXPECTED_SUPABASE_PROJECT_REF: "local",
          JOBS_ENABLED: "true",
          SUPABASE_URL: target.url,
          SUPABASE_KEY: target.key,
          SUPABASE_JOB_JWT: jobJwt,
        },
      },
    ],
  });
  try {
    await server.listen();
    const worker = server.getWorker();
    const bindings = await worker.getEnv();
    assert.ok(
      bindings.SUPABASE_URL === isolatedUrl &&
        bindings.APP_ENV === "local" &&
        bindings.EXPECTED_SUPABASE_PROJECT_REF === "local" &&
        bindings.JOBS_ENABLED === "true" &&
        bindings.SUPABASE_KEY === target.key &&
        bindings.SUPABASE_JOB_JWT === jobJwt,
      "Scheduled integration requires the isolated Worker bindings",
    );
    const invoke = (time, cron = "0 2 * * *") => worker.scheduled({ scheduledTime: new Date(time), cron });
    const first = await invoke(acceptedDay);
    assert.equal(first.outcome, "ok", "first scheduled invocation completes");
    const approved = await current();
    assert.notEqual(approved.datasetVersion, before.datasetVersion);
    assert.equal(JSON.parse(approved.content).observations.at(-1).dataMonth, "2026-10");
    assert.equal(approved.latestRun.status, "completed");
    const saved = (await list())[0].valuation;
    assert.equal(saved.valuationDate, "2026-11-19");
    assert.equal(saved.datasetVersion, approved.datasetVersion);
    assert.equal(await lease(leaseDay), null);
    assert.equal(await lease(acceptedDay), null);
    pass("real workerd scheduled handler accepts a dated release and atomically publishes the snapshot");

    const second = await invoke(nextDay);
    assert.equal(second.outcome, "ok", "unchanged scheduled invocation completes");
    const unchanged = await current();
    assert.equal(unchanged.datasetVersion, approved.datasetVersion);
    assert.equal(unchanged.content, approved.content);
    assert.equal(unchanged.latestRun.status, "completed");
    assert.equal((await list())[0].valuation.valuationDate, "2026-11-20");
    pass("unchanged CPI still produces the following day's valuation");

    await invoke(failureDay, "1 2 * * *");
    const failed = await current();
    assert.equal(failed.latestRun.status, "failed");
    assert.equal(failed.latestRun.valuationDate, "2026-11-21");
    assert.equal(failed.datasetVersion, approved.datasetVersion);
    assert.equal(failed.lastSourceCheckAt, unchanged.lastSourceCheckAt);
    assert.equal((await list())[0].valuation.valuationDate, "2026-11-20");
    pass("failed GUS check records failure without changing CPI or persisted snapshots");
  } finally {
    await server.close();
  }
}

if (process.send) {
  const [input] = await once(process, "message");
  process.env.WRANGLER_SEND_METRICS = "false";
  process.env.WRANGLER_WRITE_LOGS = "false";
  try {
    await verifyJob(input);
  } catch (error) {
    // Test labels, never raw HTTP responses or credentials.
    process.send({
      type: "failure",
      name: error.code === "ERR_ASSERTION" ? error.message : "scheduled integration failed",
    });
    process.exitCode = 1;
  } finally {
    process.disconnect();
  }
} else {
  // Bound fixture setup and cleanup without wrapping the harness's fetch in the child.
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (url, options = {}) =>
    originalFetch(url, {
      ...options,
      signal: globalThis.AbortSignal.any([
        globalThis.AbortSignal.timeout(20_000),
        ...(options.signal ? [options.signal] : []),
      ]),
    });

  const target = {
    url: process.env.ASSET_LEDGER_TEST_SUPABASE_URL,
    key: process.env.ASSET_LEDGER_TEST_SUPABASE_ANON_KEY,
    adminKey: process.env.ASSET_LEDGER_TEST_SUPABASE_SERVICE_ROLE_KEY,
  };
  const jobJwt = process.env.ASSET_LEDGER_TEST_SUPABASE_JOB_JWT;
  if (target.url !== isolatedUrl || !target.key || !target.adminKey || !jobJwt) {
    throw new Error("Requires disposable local Supabase on 127.0.0.1:55421 and isolated test credentials");
  }
  const appTarget = { url: target.url, key: target.key };
  const job = createClient(target.url, target.key, { accessToken: async () => jobJwt });
  const initial = response(await job.rpc("get_portfolio_cpi"));
  const rows = response(await client(target, true).from("purchases").select("id").limit(1));
  if (
    initial.latestRun ||
    initial.lastSourceCheckAt ||
    rows.length ||
    JSON.parse(initial.content).observations.at(-1).dataMonth !== "2026-09"
  ) {
    throw new Error("Disposable S-05 database must be fresh, empty and seeded through September 2026");
  }
  const onMessage = (message) => {
    if (message.type === "pass") console.log(`PASS ${message.name}`);
    if (message.type === "failure") console.error(`FAIL ${message.name}`);
  };
  const directory = await mkdtemp(join(tmpdir(), "portfolio-cpi-integration-"));
  try {
    await testUsers(target, 2, async (users) => {
      await supervise(process.execPath, [exportPath("./test-portfolio-jobs.mjs")], {
        timeoutMs: 140_000,
        env: localProcessEnvironment(),
        input: { target: appTarget, users, jobJwt },
        onMessage,
      });
      await supervise(process.execPath, [exportPath("./purchase-integration-worker.mjs")], {
        timeoutMs: 180_000,
        env: localProcessEnvironment(),
        input: { target: appTarget, users, directory, scenario: "daily-cpi" },
        onMessage,
      });
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
