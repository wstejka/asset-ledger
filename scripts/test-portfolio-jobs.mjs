import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { isolatedUrl, withIsolatedCpiSupabase } from "./isolated-cpi-supabase.mjs";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, URL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { selectValuationDate } from "../src/lib/bonds/calendar.ts";
import { client, testUsers } from "./security-test-support.mjs";
import { localProcessEnvironment, supervise } from "./local-process-supervisor.mjs";

const historicalPurchase = {
  bond_type: "EDO",
  issue: "EDO0632",
  purchase_date: "2022-06-15",
  quantity: 2,
  first_year_rate: "6.5",
  margin: "1.25",
};

// The last interest period ended in 2024. The live SQL date can advance
// without requiring any CPI beyond the October 2026 seed.
const maturedPurchase = { ...historicalPurchase, issue: "EDO1124", purchase_date: "2014-11-15" };

const exportPath = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const pass = (name) => console.log(`PASS ${name}`);
const onMessage = (message) => {
  if (message.type === "pass") pass(message.name);
  if (message.type === "failure") console.error(`FAIL ${message.name}`);
};

function response(result) {
  if (result.error) throw new Error(`Test database operation failed (${result.error.code})`);
  return result.data;
}

async function verifyJob({ target, users, jobJwt, directory, offsetMs }) {
  const fixture = offsetMs === 0 ? maturedPurchase : historicalPurchase;
  const submissionId = randomUUID();
  const app = (scenario, instant) =>
    supervise(process.execPath, [exportPath("./purchase-integration-worker.mjs")], {
      timeoutMs: 180_000,
      env: localProcessEnvironment(),
      input: { target, users, directory, scenario, instant, submissionId },
      onMessage,
    });
  const invoke = (time, cron = "0 2 * * *") =>
    supervise(process.execPath, [exportPath("./test-portfolio-jobs.mjs")], {
      timeoutMs: 140_000,
      env: localProcessEnvironment(),
      input: { target, jobJwt, time, cron, offsetMs },
      onMessage,
    });
  assert.equal(target.url, isolatedUrl);
  const now = new Date(Date.now() + offsetMs);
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

  assert.equal(hasOctober, offsetMs === 0);
  if (!hasOctober) assert.equal(today, "2026-12-20");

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

  await invoke(yesterday);
  assert.equal((await current()).latestRun.status, "failed");
  assert.notEqual((await current()).latestRun.valuationDate, today);
  assert.deepEqual(await list(), [beforePublication]);

  const second = client(target);
  const secondList = async () => response(await second.rpc("get_own_purchases")).purchases;
  let december;
  if (!hasOctober) {
    // Only a past valuation can be persisted. The September seed lacks the October fixing for December.
    await app("daily-cpi-patch", "2026-12-11T23:30:00.000Z");
    response(await second.auth.signInWithPassword({ email: users[1].email, password: users[1].password }));
    [december] = await secondList();
    assert.equal(december.valuation.unavailableReason, "missing_cpi");
  }

  const beforeFailure = await current();
  await invoke(currentTime, "1 2 * * *");
  const failed = await current();
  assert.equal(failed.latestRun.status, "failed");
  assert.equal(failed.latestRun.valuationDate, today);
  assert.equal(failed.datasetVersion, before.datasetVersion);
  assert.equal(failed.lastSourceCheckAt, beforeFailure.lastSourceCheckAt);
  assert.deepEqual(await list(), [beforePublication]);
  pass("failed GUS check records failure without changing CPI or persisted snapshots");

  if (!hasOctober) {
    assert.deepEqual(await secondList(), [december]);
    await invoke(currentTime, "2 2 * * *");
    const conflict = await current();
    assert.equal(conflict.latestRun.status, "failed");
    assert.equal(conflict.latestRun.valuationDate, today);
    assert.notEqual(conflict.latestRun.finishedAt, failed.latestRun.finishedAt);
    assert.equal(conflict.content, beforeFailure.content);
    assert.equal(conflict.datasetVersion, beforeFailure.datasetVersion);
    assert.equal(conflict.lastSourceCheckAt, beforeFailure.lastSourceCheckAt);
    assert.deepEqual(await list(), [beforePublication]);
    pass("invalid_source rejects the changed September index without overwriting CPI or valuations");
    assert.deepEqual(await secondList(), [december]);
    await app("daily-cpi-failed", new Date(Date.now() + offsetMs).toISOString());
    assert.deepEqual(await secondList(), [december]);
    assert.deepEqual(await list(), [beforePublication]);
    assert.deepEqual(await current(), conflict);
  }

  await invoke(currentTime);
  const approved = await current();
  assert.equal(JSON.parse(approved.content).observations.at(-1).dataMonth, "2026-10");
  assert.equal(approved.latestRun.status, "completed");
  assert.equal(selectValuationDate(new Date(approved.lastSourceCheckAt)), today);
  pass(`SQL and worker agree on ${today} for ${fixture.issue} (${hasOctober ? "real" : "historical"} clock)`);
  assert.ok(Date.parse(approved.lastSourceCheckAt) > Date.parse(failed.lastSourceCheckAt));
  const original = JSON.parse(before.content);
  const activated = JSON.parse(approved.content);
  assert.deepEqual(activated.observations.slice(0, original.observations.length), original.observations);
  assert.deepEqual(activated.rateFixings.slice(0, original.rateFixings.length), original.rateFixings);
  assert.equal(activated.observations.at(-1).index, "103.5");
  const [published] = await list();
  assert.equal(published.valuation.valuationDate, today);
  assert.equal(published.valuation.datasetVersion, approved.datasetVersion);
  assert.equal(published.id, beforePublication.id);
  assert.equal(published.revision, beforePublication.revision);
  assert.equal(published.valuation.status, "available");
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

  const [recovered] = await secondList();
  assert.equal(recovered.id, december.id);
  assert.equal(recovered.revision, december.revision);
  assert.equal(recovered.valuation.datasetVersion, approved.datasetVersion);
  assert.equal(recovered.valuation.valuationDate, today);
  assert.equal(recovered.valuation.status, "available");
  assert.ok(Number(recovered.valuation.interestPln) > 13);
  await app("daily-cpi-recovered", new Date(Date.now() + offsetMs).toISOString());
  // Start the independent January boundary case with an empty synthetic portfolio.
  response(await second.from("purchases").delete().eq("id", december.id));
  assert.deepEqual(await secondList(), []);
  await app("daily-cpi-start", "2027-01-08T23:30:00.000Z");
  await app("daily-cpi", "2027-01-11T23:30:00.000Z");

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

  const updatedSnapshot = {
    ...snapshot,
    valuationDate: yesterday.slice(0, 10),
    interestPln: "3.00",
    datasetVersion: approved.datasetVersion,
  };
  const newPurchase = response(await create(newInputs, updatedSnapshot)).purchase;
  const updated = response(await edit(updatedSnapshot));
  assert.notEqual(updated.revision, beforePublication.revision);
  assert.equal((await list()).find(({ id }) => id === published.id).valuation.datasetVersion, approved.datasetVersion);
  const afterEdit = await list();
  assert.deepEqual(response(await create(inputs, updatedSnapshot)), { ...receipt, created: false });
  assert.deepEqual(await list(), afterEdit);
  response(await owner.from("purchases").delete().eq("id", newPurchase.id));
  pass("stale POST and PATCH have no side effects after CPI activation and replay keeps the first receipt");
}

async function runWorker({ target, jobJwt, time, cron, offsetMs }) {
  assert.equal(target.url, isolatedUrl);
  const { createTestHarness } = await import("wrangler");
  const server = createTestHarness({
    workers: [
      {
        configPath: exportPath("./fixtures/portfolio-jobs-wrangler.jsonc"),
        secrets: {
          TEST_JOB_OFFSET_MS: String(offsetMs),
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
    const result = await worker.scheduled({ scheduledTime: new Date(time), cron });
    const expectedFailure =
      cron === "1 2 * * *" || selectValuationDate(time) !== selectValuationDate(new Date(Date.now() + offsetMs));
    if (expectedFailure) assert.notEqual(result.outcome, "ok", "Expected scheduled failure");
    else assert.equal(result.outcome, "ok", "Unexpected scheduled outcome");
  } finally {
    await server.close();
  }
}

if (process.send) {
  const [input] = await once(process, "message");
  process.env.WRANGLER_SEND_METRICS = "false";
  process.env.WRANGLER_WRITE_LOGS = "false";
  try {
    await runWorker(input);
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

  for (const month of ["2026-09", "2026-10"]) {
    await withIsolatedCpiSupabase(month, async ({ target, jobJwt, directory, offsetMs }) => {
      if (target.url !== isolatedUrl || !target.key || !target.adminKey || !jobJwt)
        throw new Error("Missing isolated test credentials");
      const job = createClient(target.url, target.key, { accessToken: async () => jobJwt });
      const initial = response(await job.rpc("get_portfolio_cpi"));
      const rows = response(await client(target, true).from("purchases").select("id").limit(1));
      if (
        initial.latestRun ||
        initial.lastSourceCheckAt ||
        rows.length ||
        JSON.parse(initial.content).observations.at(-1).dataMonth !== month
      ) {
        throw new Error(`Disposable CPI database must be fresh, empty and seeded through ${month}`);
      }
      const appTarget = { url: target.url, key: target.key };
      await testUsers(target, 2, (users) => verifyJob({ target: appTarget, users, jobJwt, directory, offsetMs }));
    });
  }
}
