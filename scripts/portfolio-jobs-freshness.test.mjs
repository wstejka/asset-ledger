import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { afterEach, test, vi } from "vitest";
import { fileURLToPath, URL } from "node:url";
import { unstable_readConfig } from "wrangler";
import manifest from "../src/data/inflation-publications.json" with { type: "json" };
import { checkGus } from "../workers/jobs/gus.ts";
import { createScheduledPortfolioHandler } from "../workers/jobs/index.ts";
import { seedCatalog } from "./fixtures/bond-catalog.ts";
import { gusResponses, html, renamedCsv } from "./fixtures/portfolio-jobs-gus.ts";
import { datasetVersion } from "./inflation-source.mjs";

afterEach(() => vi.restoreAllMocks());

const { Response } = globalThis;
const preview = unstable_readConfig({
  config: fileURLToPath(new URL("../workers/jobs/wrangler.jsonc", import.meta.url)),
  env: "preview",
});
const env = {
  APP_ENV: "local",
  EXPECTED_SUPABASE_PROJECT_REF: "local",
  JOBS_ENABLED: "true",
  SUPABASE_URL: "http://127.0.0.1:55421",
  SUPABASE_KEY: "sb_publishable_test_only",
  SUPABASE_JOB_JWT: `e30.${Buffer.from(
    JSON.stringify({
      role: "asset_ledger_portfolio_job",
      exp: Date.parse("2026-12-03T00:00:00Z") / 1000,
    }),
  ).toString("base64url")}.fixture`,
};
const observations = manifest.observations.filter(({ dataMonth }) => dataMonth <= "2026-09");
const rateFixings = manifest.rateFixings.slice(0, observations.length);
const september = {
  content: JSON.stringify({ observations, rateFixings }),
  datasetVersion: datasetVersion(observations, rateFixings),
  lastSourceCheckAt: null,
  latestRun: null,
};
const purchase = {
  id: "42045859-3aa9-4830-932c-fc303e585931",
  revision: "89c37d05-1598-43b1-a5bb-4a470614536e",
  bondType: "EDO",
  issue: "EDO1235",
  purchaseDate: "2025-12-01",
  firstYearRate: "0",
  margin: "0.15",
  quantity: 1,
};

// Synthetic release just after the November 30 check. The October fixing applies in December.
const published = Date.parse("2026-11-30T02:00:01Z");
const next = Date.parse("2026-12-01T02:00:00Z");
const following = Date.parse("2026-12-02T02:00:00Z");
const limit = 86_400_000;

function scenario({ failWrite = false, rejectCheck = false, invalidSource = false } = {}) {
  assert.deepEqual(preview.triggers.crons, ["0 2 * * *"]);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  const responses = gusResponses({
    file: renamedCsv,
    files: invalidSource ? [] : undefined,
    article: html.replace("13.11.2026", "30.11.2026"),
  });
  let now;
  let candidate;
  let checked;
  let committed;
  let confirmed;
  let rejectedWrite;
  let failure;
  const handler = createScheduledPortfolioHandler(
    async (active, day) => {
      if (now < published) return { dataset: active, content: null };
      candidate = await checkGus(active, day, responses.request);
      return candidate;
    },
    {
      now: () => now,
      async request(url, init) {
        assert.equal(url.origin, env.SUPABASE_URL);
        const args = JSON.parse(init.body);
        switch (url.pathname.split("/").at(-1)) {
          case "begin_portfolio_job":
            return Response.json({
              attemptId: "2f3278d1-c0d7-4185-b765-5af1ef6bb12e",
              attemptNumber: 1,
              valuationDate: new Date(now).toISOString().slice(0, 10),
              datasetVersion: september.datasetVersion,
            });
          case "get_portfolio_cpi":
            return Response.json(september);
          case "record_portfolio_cpi_check":
            checked = { at: now, outcome: args.p_outcome };
            return Response.json(!(rejectCheck && now >= published));
          case "get_portfolio_job_purchases":
            return Response.json([purchase]);
          case "get_bond_catalog":
            return Response.json({ issues: seedCatalog });
          case "publish_portfolio_job":
            if (failWrite && now >= published) {
              rejectedWrite = args;
              return new Response(null, { status: 503 });
            }
            committed = args;
            return new Response(null, { status: 204 });
          case "fail_portfolio_job":
            failure = args.p_error_code;
            return Response.json(true);
          default:
            assert.fail(`Unexpected RPC ${url.pathname}`);
        }
      },
    },
  );

  return {
    async run(start) {
      now = start;
      const run = handler({ scheduledTime: start, cron: preview.triggers.crons[0] }, env);
      if (now >= published && (invalidSource || rejectCheck)) {
        const expected = invalidSource ? "invalid_source" : "valuation_failed";
        await assert.rejects(run, new RegExp(expected));
        assert.equal(failure, expected);
        assert.equal(checked.outcome, invalidSource ? "unchanged" : "new_publication");
        assert.equal(committed.p_dataset_version, september.datasetVersion);
        return;
      }
      if (failWrite && now >= published) {
        await assert.rejects(run, /valuation_failed/);
        assert.deepEqual(checked, { at: start, outcome: "new_publication" });
        assert.equal(rejectedWrite.p_dataset_version, candidate.dataset.datasetVersion);
        assert.equal(committed.p_dataset_version, september.datasetVersion);
        return;
      }
      await run;
      if (now < published) {
        assert.deepEqual(checked, { at: start, outcome: "unchanged" });
        assert.equal(committed.p_dataset_version, september.datasetVersion);
        return;
      }
      assert.deepEqual(checked, { at: start, outcome: "new_publication" });
      assert.notEqual(committed.p_dataset_version, september.datasetVersion);
      assert.equal(committed.p_dataset_version, candidate.dataset.datasetVersion);
      assert.equal(committed.p_content, candidate.content);
      // First year at 0%. One subsequent day earns PLN 100 × (3.5% + 0.15%) / 365 = PLN 0.01.
      assert.deepEqual(committed.p_valuations, [
        {
          id: purchase.id,
          revision: purchase.revision,
          status: "available",
          interest_pln: start === next ? "0.00" : "0.01",
        },
      ]);
    },
    // Model independent visibility of the dataset and the purchase after the RPC returns.
    read(at, { staleCpi = false, staleValuation = false } = {}) {
      const current = committed?.p_dataset_version;
      const cpi = staleCpi ? september.datasetVersion : current;
      const valuation = staleValuation ? september.datasetVersion : current;
      if (candidate && cpi === candidate.dataset.datasetVersion && valuation === cpi) confirmed ??= at;
      const elapsed = (confirmed ?? at) - published;
      if (confirmed === at || (confirmed === undefined && elapsed > limit))
        // eslint-disable-next-line no-console -- Keep simulated timestamps visible for manual acceptance.
        console.debug(
          `CPI simulation: publication ${new Date(published).toISOString()}, last check ${new Date(checked.at).toISOString()}, ${confirmed ? "confirmed" : "pending"} after ${elapsed / 1000}s, over 24h: ${elapsed > limit}. S-06 remains blocked.`,
        );
      return { applied: confirmed !== undefined, elapsed, overdue: elapsed > limit };
    },
  };
}

for (const [label, start, delay, elapsed, overdue] of [
  ["at 24h", next, 1000, 86_400_000, false],
  ["one second late", next, 2000, 86_401_000, true],
  ["after a missed run", following, 1000, 172_800_000, true],
]) {
  test(`CPI freshness uses the first matching portfolio read ${label}`, async () => {
    const job = scenario();
    await job.run(published - 1000);
    if (start === following) {
      assert.deepEqual(job.read(following), { applied: false, elapsed: 172_799_000, overdue: true });
    }
    await job.run(start);
    assert.deepEqual(job.read(start, { staleCpi: true }), {
      applied: false,
      elapsed: start === next ? 86_399_000 : 172_799_000,
      overdue: start === following,
    });
    assert.equal(job.read(start, { staleValuation: true }).applied, false);
    const first = job.read(start + delay);
    assert.deepEqual(first, { applied: true, elapsed, overdue });
    assert.deepEqual(job.read(start + delay + 1000), first);
  });
}

test("CPI freshness remains unconfirmed and overdue after a successful check but failed write", async () => {
  const job = scenario({ failWrite: true });
  await job.run(published - 1000);
  await job.run(next);
  assert.deepEqual(job.read(next + 2000), { applied: false, elapsed: 86_401_000, overdue: true });
});

for (const reason of ["invalidSource", "rejectCheck"]) {
  test(`CPI cannot be published after ${reason}`, async () => {
    const job = scenario({ [reason]: true });
    await job.run(published - 1000);
    await job.run(next);
    assert.deepEqual(job.read(next + 2000), { applied: false, elapsed: 86_401_000, overdue: true });
  });
}
