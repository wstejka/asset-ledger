import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { localProcessEnvironment, supervise } from "./local-process-supervisor.mjs";
import { withIsolatedCatalogSupabase } from "./isolated-catalog-supabase.mjs";

const through = "20261122130500_preserve_catalog_coverage_findings.sql";
const testScript = fileURLToPath(import.meta.url);
const fixtures = new URL("./fixtures/bond-catalog-import/", import.meta.url);

async function runWorkerd({ url, key, token }) {
  process.env.WRANGLER_SEND_METRICS = "false";
  process.env.WRANGLER_WRITE_LOGS = "false";
  const { unstable_dev } = await import("wrangler");
  const letter = await readFile(new URL("./fixtures/bond-catalog-letters/EDO1136-official.pdf", import.meta.url));
  const worker = await unstable_dev(fileURLToPath(new URL("worker.ts", fixtures)), {
    config: fileURLToPath(new URL("wrangler.jsonc", fixtures)),
    envFiles: [],
    local: true,
    ip: "127.0.0.1",
    port: 0,
    inspectorPort: 0,
    persist: false,
    logLevel: "error",
    vars: {
      APP_ENV: "local",
      EXPECTED_SUPABASE_PROJECT_REF: "local",
      SUPABASE_URL: url,
      SUPABASE_KEY: key,
      SUPABASE_CATALOG_JWT: token,
      LETTER: letter.toString("base64"),
    },
    experimental: {
      disableExperimentalWarning: true,
      disableDevRegistry: true,
      forceLocal: true,
      watch: false,
    },
  });
  try {
    const scenario = async (name, instant) => {
      const target = new URL("http://localhost/");
      if (name) target.searchParams.set("scenario", name);
      if (instant) target.searchParams.set("instant", instant);
      const response = await worker.fetch(target.href, { signal: globalThis.AbortSignal.timeout(20_000) });
      assert.equal(response.status, 200, await response.clone().text());
      return response.json();
    };
    const initial = await scenario();
    assert.equal(initial.result.news, "recognized");
    assert.deepEqual(initial.result.issues, [{ month: "2026-11", issue: "EDO1136", outcome: "unchanged" }]);
    assert.deepEqual((await scenario("outside-news")).result.offers, initial.result.offers);
    assert.equal((await scenario("broken-news")).result.news, "format_changed");
    const heading = await scenario("heading-news");
    assert.equal(heading.result.news, "recognized");
    assert.deepEqual(heading.result.offers.at(-1), { month: "2026-12-01", issues: ["EDO1236", "ROS1232"] });
    const early = await scenario("early");
    assert.deepEqual(
      early.result.issues.filter(({ month }) => month === "2026-12"),
      [
        { month: "2026-12", issue: "EDO1236", outcome: "waiting_for_letter" },
        { month: "2026-12", issue: "ROS1232", outcome: "waiting_for_letter" },
      ],
    );
    const [a, b] = await Promise.all([scenario("present"), scenario("present")]);
    const issueOutcome = (entry, issue) => entry.result.issues.find((item) => item.issue === issue)?.outcome;
    assert.deepEqual([a, b].map((entry) => issueOutcome(entry, "EDO1236")).sort(), ["published", "unchanged"]);
    assert.deepEqual(
      [a, b].map((entry) => issueOutcome(entry, "ROS1232")),
      ["review", "review"],
    );
    assert.equal(issueOutcome(await scenario("present"), "EDO1236"), "unchanged");
    const badLink = await scenario("bad-mf-link");
    assert.equal(badLink.result.mf, "recognized");
    assert.equal(issueOutcome(badLink, "EDO1236"), "unchanged");
    assert.equal(issueOutcome(badLink, "ROS1232"), "format_changed");
    assert.equal(issueOutcome(await scenario("conflict"), "EDO1236"), "conflict");
    assert.equal((await scenario("format")).result.mf, "format_changed");
    assert.equal((await scenario("network")).result.mf, "unavailable");
    const gap = await scenario("gap", "2027-02-28T23:30:00Z");
    assert.deepEqual(gap.result.offers, [{ month: "2027-03-01", issues: ["EDO0337"] }]);
    assert.equal((await scenario("operator-check")).saved, null);
    const recovered = await scenario("operator");
    assert.equal(recovered.result.evidence.issue, "EDO0137");
    assert.equal(recovered.saved.result, "published");
    assert.equal((await scenario("operator")).saved.result, "unchanged");
  } finally {
    await worker.stop();
  }
}

async function verify() {
  await withIsolatedCatalogSupabase({ through }, async ({ url, sql, jwt, key }) => {
    const token = jwt("asset_ledger_catalog_job");
    let diagnostic;
    try {
      await supervise(process.execPath, [testScript, "--worker"], {
        timeoutMs: 75_000,
        env: localProcessEnvironment(),
        input: { url, key, token },
        onMessage(message) {
          diagnostic = message.error;
        },
      });
    } catch (error) {
      throw new Error(diagnostic ?? "Catalog import did not finish in local workerd", { cause: error });
    }
    const report = JSON.parse(
      sql(`
      select jsonb_build_object(
        'seed', (select first_year_rate from bond_catalog.issues where issue='EDO1136'),
        'published', (select jsonb_agg(jsonb_build_array(issue,first_year_rate) order by issue)
          from bond_catalog.issues where seed_version is null),
        'changedRates', (select array_agg(evidence->>'firstYearRate')
          from bond_catalog.import_results where issue='EDO1236' and outcome='conflict'),
        'gaps', (select array_agg(to_char(sale_month,'YYYY-MM') order by sale_month)
          from bond_catalog.import_coverage where status='gap'),
        'nextMonth', (select status from bond_catalog.import_coverage where sale_month=date '2027-04-01'),
        'running', (select count(*) from bond_catalog.import_runs where outcome is null),
        'appCanPublish', has_function_privilege('authenticated', 'public.record_bond_catalog_issue(uuid,date,text,text,text,jsonb)', 'EXECUTE'),
        'jobCanPublish', has_function_privilege('asset_ledger_portfolio_job', 'public.record_bond_catalog_issue(uuid,date,text,text,text,jsonb)', 'EXECUTE')
      );
    `),
    );
    assert.deepEqual(report, {
      seed: null,
      published: [
        ["EDO0137", "5.35"],
        ["EDO1236", "5.35"],
      ],
      changedRates: ["5.75"],
      gaps: ["2027-01", "2027-02"],
      nextMonth: "awaiting_offer",
      running: 0,
      appCanPublish: false,
      jobCanPublish: false,
    });
    const coverage = () =>
      JSON.parse(
        sql(`
      select jsonb_build_object('status',status,'issue',issues->0)
      from bond_catalog.import_coverage where sale_month = date '2027-01-01';
    `),
      );
    function recordJanuaryResult(outcome, rate) {
      sql(`
        do $$
        declare
          r uuid := public.start_bond_catalog_run('scheduled', timestamptz '2027-01-04T06:00:00Z', date '2027-01-01');
          letter jsonb;
        begin
          perform public.record_bond_catalog_discovery(r, 'recognized', 'recognized', '[{"month":"2027-01-01","issues":["EDO0137"]}]');
          if '${outcome}' = 'verified' then
            select evidence into strict letter from bond_catalog.import_results where issue = 'EDO0137' and outcome = 'published';
            letter := jsonb_set(letter, '{firstYearRate}', to_jsonb('${rate ?? ""}'::text));
          end if;
          perform public.record_bond_catalog_issue(r, date '2027-01-01', 'EDO0137', '${outcome}', null, letter);
          perform public.finish_bond_catalog_run(r, 'completed');
        end $$;
      `);
    }
    recordJanuaryResult("verified", "5.75");
    for (const outcome of ["unavailable", "waiting_for_letter", "format_changed"]) {
      recordJanuaryResult(outcome);
      const { status, issue } = coverage();
      assert.equal(status, "incomplete");
      assert.equal(issue.latestOutcome, outcome);
      assert.equal(issue.latestDefinitiveOutcome, "conflict");
    }
    recordJanuaryResult("verified", "5.35");
    assert.equal(coverage().status, "complete");
    assert.equal(coverage().issue.latestDefinitiveOutcome, "unchanged");

    const reject = await fetch(url + "/rpc/start_bond_catalog_run", {
      method: "POST",
      headers: { Authorization: "Bearer " + jwt("authenticated"), "Content-Type": "application/json" },
      body: JSON.stringify({ p_mode: "operator", p_at: "2027-01-01T00:00:00Z", p_month: "2027-01-01" }),
      signal: globalThis.AbortSignal.timeout(2_000),
    });
    await reject.body?.cancel();
    assert.ok(!reject.ok, "App users cannot start a catalog import through PostgREST");
  });
  console.log(
    "PASS workerd + isolated Supabase: early offer, waiting, publication, concurrency, conflict, gaps and operator recovery",
  );
}

if (process.argv.includes("--worker")) {
  process.once("message", async (input) => {
    try {
      await runWorkerd(input);
    } catch (error) {
      process.send?.({ error: error instanceof Error ? error.message : "Catalog test scenario failed" });
      process.exitCode = 1;
    } finally {
      process.disconnect?.();
    }
  });
} else {
  await verify();
}
