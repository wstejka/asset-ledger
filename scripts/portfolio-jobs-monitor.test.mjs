import { seedCatalog } from "./fixtures/bond-catalog.ts";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import test from "node:test";
import { URL } from "node:url";
import { selectValuationDate } from "../src/lib/bonds/calendar.ts";
import { GusUnavailable } from "../workers/jobs/gus.ts";
import { createScheduledPortfolioHandler } from "../workers/jobs/index.ts";
import { datasetVersion } from "./inflation-source.mjs";

const manifest = JSON.parse(readFileSync(new URL("../src/data/inflation-publications.json", import.meta.url), "utf8"));
const { observations, rateFixings } = manifest;
const active = {
  content: JSON.stringify({ observations, rateFixings }),
  datasetVersion: datasetVersion(observations, rateFixings),
  lastSourceCheckAt: null,
  latestRun: null,
};
const attemptId = "42045859-3aa9-4830-932c-fc303e585931";
const heartbeatUrl = "https://monitor.example.test/ping-secret-test";
const scheduledTime = Date.parse("2026-11-21T02:00:00.000Z");
const event = { scheduledTime, cron: "0 2 * * *" };
const previewRef = "uuzarnpwhugwbqymxxoz";
const env = {
  APP_ENV: "preview",
  EXPECTED_SUPABASE_PROJECT_REF: previewRef,
  JOBS_ENABLED: "true",
  SUPABASE_URL: `https://${previewRef}.supabase.co`,
  SUPABASE_KEY: "sb_publishable_test_only",
  SUPABASE_JOB_JWT: `e30.${Buffer.from(
    JSON.stringify({
      role: "asset_ledger_portfolio_job",
      exp: Date.parse("2026-11-23T00:00:00Z") / 1000,
    }),
  ).toString("base64url")}.signature_fixture`,
  JOBS_HEARTBEAT_URL: heartbeatUrl,
  JOBS_HEARTBEAT_FROM_UTC: "02:00",
};
const { Response } = globalThis;

function fixture(t, options = {}) {
  const calls = [];
  const info = t.mock.method(console, "info", () => undefined);
  const logs = () => info.mock.calls.map(({ arguments: [item] }) => item);
  let now = options.now ?? scheduledTime + 1000;
  let attemptNumber = 0;
  let committed = false;
  let failPublications = options.failPublications ?? 0;
  let sourceFailures = options.sourceFailures ?? 0;
  const handler = createScheduledPortfolioHandler(
    async (dataset, _day, gusRequest) => {
      if (sourceFailures > 0) {
        sourceFailures--;
        throw new GusUnavailable("GUS unavailable");
      }
      await gusRequest(new URL("https://stat.gov.pl/test-fixture"));
      return { dataset, content: null };
    },
    {
      now: () => now,
      async request(url, init) {
        if (url.hostname === "monitor.example.test") {
          calls.push({ name: "heartbeat", url: url.href, init, committed });
          if (options.monitorThrows) throw new Error(heartbeatUrl);
          return new Response(null, { status: options.monitorStatus ?? 204 });
        }
        if (url.hostname === "stat.gov.pl") {
          calls.push({ name: "gus" });
          return new Response(null, { status: 204 });
        }

        assert.equal(url.hostname, `${previewRef}.supabase.co`);
        const name = url.pathname.split("/").at(-1);
        const args = JSON.parse(init.body);
        calls.push({ name, args });
        switch (name) {
          case "begin_portfolio_job":
            return Response.json(
              committed
                ? null
                : {
                    attemptId,
                    attemptNumber: ++attemptNumber,
                    valuationDate: selectValuationDate(new Date(args.p_scheduled_at)),
                    datasetVersion: active.datasetVersion,
                  },
            );
          case "get_portfolio_cpi":
            return Response.json(active);
          case "record_portfolio_cpi_check":
          case "fail_portfolio_job":
            return Response.json(true);
          case "get_portfolio_job_purchases":
            return Response.json([]);
          case "get_bond_catalog":
            return Response.json({ issues: seedCatalog });
          case "publish_portfolio_job":
            if (failPublications > 0) {
              failPublications--;
              return Response.json({ code: "P0001", message: "portfolio_job_purchases_changed" }, { status: 409 });
            }
            committed = true;
            now = options.afterPublish ?? now;
            return new Response(null, { status: 204 });
          default:
            assert.fail(`Unexpected test RPC ${name}`);
        }
      },
    },
  );
  return { handler, calls, logs };
}

test("sends only the Warsaw date after published success and never sends on duplicate invocation", async (t) => {
  const { handler, calls, logs } = fixture(t, { afterPublish: scheduledTime + 1420 });
  await handler(event, env);
  const ping = calls.at(-1);
  assert.equal(ping.name, "heartbeat");
  assert.equal(ping.committed, true);
  assert.equal(ping.url, heartbeatUrl);
  assert.equal(ping.init.method, "POST");
  assert.equal(ping.init.redirect, "manual");
  assert.equal(ping.init.credentials, "omit");
  assert.deepEqual(ping.init.headers, { "Content-Type": "application/json" });
  assert.deepEqual(JSON.parse(ping.init.body), { valuationDate: "2026-11-21" });
  assert.deepEqual(logs(), [
    {
      event: "portfolio_job",
      valuationDate: "2026-11-21",
      wallMs: 420,
      subrequests: 8,
      attemptId,
      attemptNumber: 1,
      outcome: "completed",
      heartbeat: "sent",
    },
  ]);
  await handler(event, env);
  assert.equal(calls.filter(({ name }) => name === "heartbeat").length, 1);
  assert.equal(logs().at(-1).outcome, "unclaimed");
  assert.equal(logs().at(-1).subrequests, 1);
});

test("a rejected or redirected heartbeat leaves the run complete and logs no monitor secret", async (t) => {
  for (const options of [{ monitorThrows: true }, { monitorStatus: 302 }]) {
    await t.test(JSON.stringify(options), async (subtest) => {
      const { handler, calls, logs } = fixture(subtest, options);
      await handler(event, env);
      assert.equal(calls.filter(({ name }) => name === "heartbeat").length, 1);
      assert.equal(calls.at(-1).committed, true);
      assert.ok(!calls.some(({ name }) => name === "fail_portfolio_job"));
      assert.equal(logs().at(-1).heartbeat, "failed");
      assert.equal(logs().at(-1).outcome, "completed");
      assert.doesNotMatch(JSON.stringify(logs()), /ping-secret-test|signature_fixture/);
    });
  }
});

test("skips a persisted completion outside today's monitoring window", async (t) => {
  for (const [before, options, expectedReason] of [
    [Date.parse("2026-11-21T01:59:00Z"), {}, "before the expected monitor occurrence"],
    [
      Date.parse("2026-11-21T22:59:00Z"),
      { now: Date.parse("2026-11-21T22:59:50Z"), afterPublish: Date.parse("2026-11-21T23:00:01Z") },
      "past Warsaw midnight",
    ],
  ]) {
    await t.test(expectedReason, async (subtest) => {
      const { handler, calls, logs } = fixture(subtest, options);
      await handler({ ...event, scheduledTime: before }, env);
      assert.ok(!calls.some(({ name }) => name === "heartbeat"));
      assert.equal(logs().at(-1).heartbeat, "outside_window");
      assert.equal(logs().at(-1).outcome, "completed");
    });
  }
});

test("records the controlled preview failure only at its exact minute and recovers on the same day", async (t) => {
  const { handler, calls, logs } = fixture(t, { now: scheduledTime + 61_000 });
  const rehearsal = { ...env, JOBS_PREVIEW_FAIL_AT: new Date(scheduledTime).toISOString() };
  await assert.rejects(handler(event, rehearsal), /source_unavailable/);
  assert.deepEqual(
    calls.map(({ name }) => name),
    ["begin_portfolio_job", "fail_portfolio_job"],
  );
  assert.equal(calls.at(-1).args.p_error_code, "source_unavailable");
  assert.equal(logs().at(-1).injectFailure, true);
  await handler({ ...event, scheduledTime: scheduledTime + 60_000 }, rehearsal);
  assert.equal(logs().at(-1).attemptNumber, 2);
  assert.equal(logs().at(-1).heartbeat, "sent");
  for (const APP_ENV of ["production", "local"]) {
    await assert.rejects(handler(event, { ...rehearsal, APP_ENV }), /preview-only UTC scheduled minute/);
  }
});

test("counts every fetch and retries one publication conflict without signaling failure or success prematurely", async (t) => {
  const { handler, calls, logs } = fixture(t, { failPublications: 2 });
  await assert.rejects(handler(event, env), /publication_conflict/);
  assert.equal(calls.filter(({ name }) => name === "begin_portfolio_job").length, 2);
  assert.equal(calls.filter(({ name }) => name === "publish_portfolio_job").length, 2);
  assert.ok(!calls.some(({ name }) => name === "heartbeat"));
  assert.deepEqual(
    logs().map(({ willRetry, subrequests }) => [willRetry, subrequests]),
    [
      [true, 8],
      [false, 16],
    ],
  );
});

test("completes without sending a heartbeat if its settings are disabled or invalid", async (t) => {
  for (const [url, fromUtc] of [
    [undefined, undefined],
    [heartbeatUrl, undefined],
    [undefined, "02:00"],
    [heartbeatUrl, "24:00"],
    ["http://monitor.example.test", "02:00"],
    ["https://user:pass@monitor.example.test", "02:00"],
    [heartbeatUrl + "?token=other", "02:00"],
    [heartbeatUrl + "#other", "02:00"],
  ]) {
    await t.test(JSON.stringify([url, fromUtc]), async (subtest) => {
      const { handler, calls, logs } = fixture(subtest);
      await handler(event, { ...env, JOBS_HEARTBEAT_URL: url, JOBS_HEARTBEAT_FROM_UTC: fromUtc });
      assert.equal(calls.at(-1).name, "publish_portfolio_job");
      assert.equal(logs().at(-1).outcome, "completed");
      assert.equal(logs().at(-1).heartbeat, !url && !fromUtc ? "disabled" : "misconfigured");
    });
  }
});

test("later slots recover a GUS outage and skip an already published Warsaw date", async (t) => {
  const { handler, calls, logs } = fixture(t, { sourceFailures: 1 });
  const run = (offset) => handler({ scheduledTime: scheduledTime + offset * 3_600_000, cron: "0 2,3,4 * * *" }, env);
  await assert.rejects(run(0), /source_unavailable/);
  await run(1);
  await run(2);
  assert.deepEqual(
    logs().map(({ outcome }) => outcome),
    ["failed", "completed", "unclaimed"],
  );
  assert.equal(calls.filter(({ name }) => name === "publish_portfolio_job").length, 1);
});
