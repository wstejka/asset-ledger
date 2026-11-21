import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, URL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { selectValuationDate } from "../src/lib/bonds/calendar.ts";
import { client, testUsers } from "./security-test-support.mjs";
import { localProcessEnvironment, supervise } from "./local-process-supervisor.mjs";

const isolatedUrl = "http://127.0.0.1:55421";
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
  const now = new Date();
  const today = selectValuationDate(now);
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString();
  const currentTime = now.toISOString();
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
  const hasOctober = JSON.parse(before.content).observations.at(-1).dataMonth === "2026-10";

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

  const expired = await lease(yesterday, 1);
  assert.equal(await lease(yesterday), null);
  await delay(1150);
  const replacement = await lease(yesterday);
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
    const claim = await lease(yesterday);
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

  response(await owner.from("purchases").delete().eq("id", purchase.id));
  const inputs = {
    submissionId: randomUUID(),
    bondType: fixture.bond_type,
    issue: fixture.issue,
    purchaseDate: fixture.purchase_date,
    quantity: fixture.quantity,
    firstYearRate: fixture.first_year_rate,
    margin: fixture.margin,
  };
  const snapshot = {
    valuationDate: today,
    status: "available",
    interestPln: "2.00",
    engineVersion: "bonds-v1",
    datasetVersion: before.datasetVersion,
  };
  const create = (p_input, p_valuation) => owner.rpc("create_purchase_with_valuation", { p_input, p_valuation });
  const outdated = await lease(yesterday);
  const receipt = response(await create(inputs, snapshot));
  const [beforePublication] = await list();
  await record(outdated);
  assert.equal((await publish(outdated, await valuations(outdated))).error?.message, "portfolio_job_date_superseded");
  assert.equal(await fail(outdated), true);
  assert.deepEqual(await list(), [beforePublication]);
  pass("a delayed run whose purchase revision is current cannot replace today's owner valuation");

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
    await invoke(yesterday);
    assert.equal((await current()).latestRun.status, "failed");
    assert.notEqual((await current()).latestRun.valuationDate, today);
    assert.deepEqual(await list(), [beforePublication]);

    const beforeFailure = await current();
    await invoke(currentTime, "1 2 * * *");
    const failed = await current();
    assert.equal(failed.latestRun.status, "failed");
    assert.equal(failed.latestRun.valuationDate, today);
    assert.equal(failed.datasetVersion, before.datasetVersion);
    assert.equal(failed.lastSourceCheckAt, beforeFailure.lastSourceCheckAt);
    assert.deepEqual(await list(), [beforePublication]);
    pass("failed GUS check records failure without changing CPI or persisted snapshots");

    const first = await invoke(currentTime);
    assert.equal(first.outcome, "ok", "same-day scheduled invocation completes after failure");
    const approved = await current();
    assert.equal(JSON.parse(approved.content).observations.at(-1).dataMonth, "2026-10");
    assert.equal(approved.latestRun.status, "completed");
    assert.notEqual(approved.lastSourceCheckAt, failed.lastSourceCheckAt);
    const [published] = await list();
    assert.equal(published.valuation.valuationDate, today);
    assert.equal(published.valuation.datasetVersion, approved.datasetVersion);
    assert.equal(published.revision, beforePublication.revision);
    assert.notEqual(published.valuation.interestPln, beforePublication.valuation.interestPln);
    assert.equal(await lease(yesterday), null);
    assert.equal(await lease(currentTime), null);

    if (hasOctober) {
      assert.equal(approved.datasetVersion, before.datasetVersion);
      assert.equal(approved.content, before.content);
      pass("unchanged CPI records a successful check and replaces the snapshot without a new dataset");
      return;
    }
    assert.notEqual(approved.datasetVersion, before.datasetVersion);
    pass("real workerd retries the interrupted response and publishes the newest dated release");

    const newInputs = { ...inputs, submissionId: randomUUID() };
    const { submissionId: _submissionId, ...editInputs } = inputs;
    const edit = (p_valuation) =>
      owner.rpc("update_purchase_with_valuation", {
        p_id: published.id,
        p_expected_revision: beforePublication.revision,
        p_input: { ...editInputs, quantity: 3 },
        p_valuation,
      });

    assert.equal((await create(newInputs, snapshot)).error?.message, "purchase_cpi_changed");
    assert.equal((await edit(snapshot)).error?.message, "purchase_cpi_changed");
    assert.deepEqual(await list(), [published]);
    assert.deepEqual(response(await create(inputs, snapshot)), { ...receipt, created: false });

    const updatedSnapshot = { ...snapshot, datasetVersion: approved.datasetVersion };
    const newPurchase = response(await create(newInputs, updatedSnapshot)).purchase;
    const updated = response(await edit(updatedSnapshot));
    assert.notEqual(updated.revision, beforePublication.revision);
    assert.equal(
      (await list()).find(({ id }) => id === published.id).valuation.datasetVersion,
      approved.datasetVersion,
    );
    assert.deepEqual(response(await create(inputs, updatedSnapshot)), { ...receipt, created: false });
    response(await owner.from("purchases").delete().eq("id", newPurchase.id));
    pass("stale POST and PATCH have no side effects after CPI activation and replay keeps the first receipt");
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
    !["2026-09", "2026-10"].includes(JSON.parse(initial.content).observations.at(-1).dataMonth)
  ) {
    throw new Error("Disposable S-05 database must be fresh, empty and seeded through September or October 2026");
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
