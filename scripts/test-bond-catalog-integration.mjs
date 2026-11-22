import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, URL } from "node:url";
import { createChunks, stringToBase64URL } from "@supabase/ssr";
import { selectValuationDate } from "../src/lib/bonds/calendar.ts";
import { withIsolatedCatalogSupabase } from "./isolated-catalog-supabase.mjs";
import { localProcessEnvironment, supervise } from "./local-process-supervisor.mjs";
import { verifyCatalogMembership } from "./purchase-edit-rpcs.mjs";

const migration = "20261121180003_check_purchase_catalog_membership.sql";
const ownerId = "abc065ec-41a2-4d85-b1e1-6ce588a3b479";
const legacyId = "b0011111-1111-4111-b111-111111111111";
const legacySubmission = "b0001111-1111-4111-b111-111111111112";
const ordinary = {
  bondType: "ROS",
  issue: "ROS0822",
  purchaseDate: "2016-08-15",
  quantity: 2,
  firstYearRate: "5.35",
  margin: "2",
};
const unknown = {
  bond_type: "ROS",
  issue: "ROS0599",
  purchase_date: "2016-08-15",
  quantity: 1,
  first_year_rate: "4",
  margin: "2",
};

function seedBeforeMembership(file, { sql, adminSql }) {
  if (file !== migration) return;
  adminSql(`insert into auth.users (id) values ('${ownerId}');`);
  sql(`
    insert into public.purchases (id,user_id,bond_type,issue,purchase_date,quantity,first_year_rate,margin,submission_id)
    values ('${legacyId}', '${ownerId}', 'ROS','ROS0599','2016-08-15',1,4,2,'${legacySubmission}');
  `);
}

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

async function request(origin, path, { method = "GET", headers, payload } = {}) {
  const response = await fetch(origin + path, {
    method,
    body: payload === undefined ? undefined : JSON.stringify(payload),
    signal: globalThis.AbortSignal.timeout(10_000),
    headers: { "Content-Type": "application/json", ...headers },
    redirect: "manual",
  });
  const raw = await response.text();
  const body = response.headers.get("content-type")?.includes("application/json") ? JSON.parse(raw) : raw;
  return { status: response.status, headers: response.headers, body };
}

function approvedFixture(sql, issue, month) {
  // Synthetic, never uploaded. Worker ingestion is exercised with real issuer fixtures in Phase 2.
  sql(`
    insert into bond_catalog.issues (
      issue,bond_type,rule_group_id,term_years,sale_start,sale_end,descriptive_name,
      first_year_rate,margin,source_ids,letter_url,letter_number,letter_date,letter_sha256
    ) values (
      '${issue}', 'ROS', 'ros-annual-capitalized-6', 6, '${month}-01',
      (date '${month}-01' + interval '1 month - 1 day')::date, 'Test integration fixture',
      '5.35', '2', array['synthetic-fixture'], 'https://www.gov.pl/attachment/00000000-0000-0000-0000-000000000000',
      '1/2016', '${month}-01', repeat('a',64)
    );
  `);
}

function insertFixturePurchase(sql, id, issue, date) {
  sql(`
    insert into public.purchases (id,user_id,bond_type,issue,purchase_date,quantity,first_year_rate,margin)
    values ('${id}','${ownerId}','ROS','${issue}','${date}',1,5.35,2);
  `);
}

async function startGateway({ url, key, ownerToken, jobToken, sql }) {
  const state = {
    catalogUnavailable: false,
    jobRaces: false,
    events: [],
    pages: 0,
    publications: 0,
    checkedFailure: false,
    snapshotBefore: null,
    purchaseId: null,
  };
  const storedSnapshot = () => sql("select to_jsonb(p) from public.purchases p where id='" + state.purchaseId + "';");
  const user = {
    id: ownerId,
    aud: "authenticated",
    role: "authenticated",
    email: "catalog-integration@example.invalid",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  };
  const server = createServer((incoming, outgoing) => {
    async function handle() {
      const target = new URL(incoming.url, "http://127.0.0.1");
      if (target.pathname === "/auth/v1/user") {
        const verified = incoming.headers.authorization === "Bearer " + ownerToken;
        outgoing.writeHead(verified ? 200 : 401, { "Content-Type": "application/json" });
        outgoing.end(JSON.stringify(verified ? user : { message: "Invalid test session" }));
        return;
      }
      if (target.pathname === "/integration/control" && incoming.headers.authorization === "Bearer " + ownerToken) {
        if (target.searchParams.get("operation") === "outage") {
          const id = target.searchParams.get("id");
          assert.match(id, /^[0-9a-f-]{36}$/);
          state.purchaseId = id;
          state.snapshotBefore = storedSnapshot();
          assert.ok(state.snapshotBefore);
          state.catalogUnavailable = true;
          state.events = [];
        } else {
          assert.equal(
            storedSnapshot(),
            state.snapshotBefore,
            "catalog outage preserved the complete purchase snapshot",
          );
          assert.ok(state.events.includes("get_bond_catalog"));
          assert.ok(!state.events.includes("publish_portfolio_job"), "catalog outage prevented SQL finalization");
          assert.equal(
            sql("select status from portfolio_jobs.portfolio_job_runs order by started_at desc limit 1;"),
            "failed",
          );
          state.checkedFailure = true;
          state.catalogUnavailable = false;
          state.jobRaces = true;
          state.events = [];
        }
        outgoing.writeHead(204).end();
        return;
      }
      if (!target.pathname.startsWith("/rest/v1/") || incoming.headers.apikey !== key) {
        outgoing.writeHead(404).end();
        return;
      }
      const isWorker = incoming.headers.authorization === "Bearer " + jobToken;
      const operation = target.pathname.split("/").at(-1);
      if (isWorker) state.events.push(operation);
      if (operation === "get_bond_catalog" && state.catalogUnavailable) {
        outgoing
          .writeHead(503, { "Content-Type": "application/json" })
          .end(JSON.stringify({ code: "XX001", message: "controlled catalog outage" }));
        return;
      }
      if (state.jobRaces && isWorker && operation === "publish_portfolio_job" && state.publications++ === 0) {
        approvedFixture(sql, "ROS0722", "2016-07");
        insertFixturePurchase(sql, "ffffffff-ffff-4fff-afff-fffffffffff2", "ROS0722", "2016-07-15");
      }
      const chunks = [];
      for await (const chunk of incoming) chunks.push(chunk);
      const headers = new globalThis.Headers();
      for (const name of ["authorization", "content-type", "prefer", "accept"]) {
        if (incoming.headers[name]) headers.set(name, incoming.headers[name]);
      }
      const upstream = await fetch(url + target.pathname.replace(/^\/rest\/v1/, "") + target.search, {
        method: incoming.method,
        headers,
        body: chunks.length ? Buffer.concat(chunks) : undefined,
        signal: globalThis.AbortSignal.timeout(10_000),
        redirect: "error",
      });
      const bytes = Buffer.from(await upstream.arrayBuffer());
      if (state.jobRaces && isWorker && operation === "get_portfolio_job_purchases" && state.pages++ === 0) {
        assert.equal(JSON.parse(bytes).length, 250, "initial valuation page is full");
        approvedFixture(sql, "ROS0922", "2016-09");
        insertFixturePurchase(sql, "ffffffff-ffff-4fff-afff-fffffffffff1", "ROS0922", "2016-09-15");
      }
      const header = upstream.headers.get("content-type");
      outgoing.writeHead(upstream.status, header ? { "Content-Type": header } : {});
      outgoing.end(bytes);
    }
    void handle().catch((error) => {
      state.error = error instanceof Error ? error.message : "test gateway failure";
      if (!outgoing.headersSent) outgoing.writeHead(500);
      outgoing.end();
    });
  });
  const port = await listen(server);
  return { server, state, user, origin: "http://127.0.0.1:" + port };
}

async function astroWorkerd(directory, gatewayUrl, key, instant) {
  // Reserve an ephemeral port while deriving the matching APP_ORIGIN binding.
  const reservation = createServer();
  const port = await listen(reservation);
  await new Promise((resolve) => reservation.close(resolve));
  const origin = "http://127.0.0.1:" + port;
  const identity = {
    APP_ENV: "local",
    APP_ORIGIN: origin,
    EXPECTED_SUPABASE_PROJECT_REF: "local",
    SUPABASE_URL: gatewayUrl,
    SUPABASE_KEY: key,
  };
  const wrangler = join(directory, "wrangler.json");
  await writeFile(
    wrangler,
    JSON.stringify({
      name: "asset-ledger-s07-astro",
      main: fileURLToPath(import.meta.resolve("@astrojs/cloudflare/entrypoints/server")),
      compatibility_date: "2026-05-08",
      compatibility_flags: ["nodejs_compat"],
      vars: identity,
    }),
  );
  const config = join(directory, "astro.config.mjs");
  const roots = [
    "src/pages/dashboard.astro",
    "src/pages/api/purchases/index.ts",
    "src/pages/api/purchases/[id].ts",
  ].map((path) => fileURLToPath(new URL("../" + path, import.meta.url)));
  await writeFile(
    config,
    `
    import original from ${JSON.stringify(new URL("../astro.config.mjs", import.meta.url).href)};
    import cloudflare from ${JSON.stringify(import.meta.resolve("@astrojs/cloudflare"))};
    const targets = ${JSON.stringify(roots)};
    const clock = ${JSON.stringify(instant)};
    export default {
      ...original,
      vite: {...original.vite, plugins: [...original.vite.plugins, {
        name: "isolated-catalog-valuation-clock", enforce: "pre",
        transform(source, id) {
          const entry = targets.indexOf(id.split("?")[0]);
          if (entry === 0) {
            return source.replace("const instant = new Date();", "const instant = new Date(" + JSON.stringify(clock) + ");");
          }
          if (entry > 0) {
            return source.replace("{ origin: APP_ORIGIN }", "{ origin: APP_ORIGIN, now: () => new Date(" + JSON.stringify(clock) + ") }");
          }
        },
      }]},
      adapter: cloudflare({configPath: ${JSON.stringify(wrangler)}, imageService: "passthrough", persistState: false, inspectorPort: false}),
    };
  `,
  );
  const app = spawn(
    process.execPath,
    [
      fileURLToPath(new URL("../node_modules/astro/bin/astro.mjs", import.meta.url)),
      "dev",
      "--ignore-lock",
      "--config",
      relative(process.cwd(), config),
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    {
      env: {
        ...localProcessEnvironment(),
        ...identity,
        ASTRO_TELEMETRY_DISABLED: "1",
        WRANGLER_SEND_METRICS: "false",
        WRANGLER_WRITE_LOGS: "false",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let startup = "";
  function capture(chunk) {
    startup = (startup + chunk.toString()).slice(-4096);
  }
  app.stdout.on("data", capture);
  app.stderr.on("data", capture);
  for (let attempt = 0; attempt < 100; attempt++) {
    assert.equal(app.exitCode, null, "Local Astro runtime exited during startup: " + startup);
    const probe = await request(origin, "/api/purchases").catch(() => null);
    if (probe?.status === 401 && probe.body?.error === "unauthorized") {
      app.stdout.off("data", capture);
      app.stderr.off("data", capture);
      app.stdout.resume();
      app.stderr.resume();
      return origin;
    }
    await delay(250);
  }
  throw new Error("Local Astro workerd did not become ready");
}

const testScript = fileURLToPath(import.meta.url);
async function exercise({ gatewayUrl, key, ownerToken, jobToken, user, directory, instant }) {
  process.env.WRANGLER_SEND_METRICS = "false";
  process.env.WRANGLER_WRITE_LOGS = "false";
  const origin = await astroWorkerd(directory, gatewayUrl, key, instant);
  const { unstable_dev } = await import("wrangler");
  const worker = await unstable_dev(
    fileURLToPath(new URL("./fixtures/bond-catalog-integration/worker.ts", import.meta.url)),
    {
      config: fileURLToPath(new URL("./fixtures/bond-catalog-integration/wrangler.jsonc", import.meta.url)),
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
        JOBS_ENABLED: "true",
        SUPABASE_URL: gatewayUrl,
        SUPABASE_KEY: key,
        SUPABASE_JOB_JWT: jobToken,
      },
      experimental: { disableExperimentalWarning: true, disableDevRegistry: true, forceLocal: true, watch: false },
    },
  );
  try {
    const cookie = createChunks(
      "sb-127-auth-token",
      "base64-" +
        stringToBase64URL(
          JSON.stringify({
            access_token: ownerToken,
            refresh_token: "fixture",
            token_type: "bearer",
            user,
            expires_at: Math.floor(Date.now() / 1000) + 600,
          }),
        ),
    )
      .map(({ name, value }) => name + "=" + value)
      .join("; ");
    const app = (path, method = "GET", payload) =>
      request(origin, path, {
        method,
        payload,
        headers: { origin, cookie },
      });
    const list = await app("/api/purchases");
    assert.equal(list.status, 200);
    assert.ok(list.body.catalog.length > 1000, "catalog projection is not limited by PostgREST max rows");
    assert.equal(list.headers.get("cache-control"), "private, no-store");
    assert.equal(
      list.body.purchases.find(({ id }) => id === legacyId).valuation.unavailableReason,
      "invalid_purchase_data",
    );
    assert.equal(
      (await app("/api/purchases", "POST", { ...ordinary, purchaseDate: "2099-08-15", submissionId: randomUUID() }))
        .status,
      400,
    );
    const input = { ...ordinary, submissionId: randomUUID() };
    const first = await app("/api/purchases", "POST", input);
    assert.equal(first.status, 201);
    const { id } = first.body.purchase;
    const read = await app("/api/purchases");
    const { revision } = read.body.purchases.find((purchase) => purchase.id === id);
    const patch = await app("/api/purchases/" + id, "PATCH", { ...ordinary, quantity: 3, expectedRevision: revision });
    assert.equal(patch.status, 200);
    assert.notEqual(patch.body.revision, revision);
    assert.equal(
      (await app("/api/purchases/" + id, "PATCH", { ...ordinary, quantity: 4, expectedRevision: revision })).status,
      409,
    );
    const replay = await app("/api/purchases", "POST", input);
    assert.deepEqual(replay.body, { ...first.body, created: false });
    assert.equal(replay.status, 200);
    assert.equal((await app("/api/purchases", "POST", { ...input, quantity: 3 })).status, 409);
    const ssr = await app("/dashboard");
    assert.equal(ssr.status, 200);
    assert.match(ssr.body, /ROS0822/);
    assert.match(ssr.body, /Podsumowanie portfela/);
    assert.equal(ssr.headers.get("cache-control"), "private, no-store");
    const direct = (path, method, payload) =>
      request(gatewayUrl, path, {
        method,
        payload,
        headers: { apikey: key, authorization: "Bearer " + ownerToken, prefer: "return=representation" },
      });
    await verifyCatalogMembership({ request: direct, ownedPurchase: id, legacyId, unknown });
    const valuation = {
      valuationDate: list.body.valuationDate,
      engineVersion: list.body.engineVersion,
      datasetVersion: "stale-test-dataset",
      status: "available",
      interestPln: "123.45",
    };
    const replayLegacy = await direct("/rest/v1/rpc/create_purchase_with_valuation", "POST", {
      p_input: {
        submissionId: legacySubmission,
        bondType: "ROS",
        issue: unknown.issue,
        purchaseDate: unknown.purchase_date,
        quantity: 1,
        firstYearRate: "4",
        margin: "2",
      },
      p_valuation: valuation,
    });
    assert.equal(replayLegacy.status, 200, JSON.stringify(replayLegacy.body));
    assert.equal(replayLegacy.body.created, false);
    assert.equal(replayLegacy.body.purchase.id, legacyId);
    assert.equal(replayLegacy.body.purchase.quantity, 1);
    assert.equal(replayLegacy.body.purchase.valuation, null);
    const staleCpi = await direct("/rest/v1/rpc/create_purchase_with_valuation", "POST", {
      p_input: { ...input, submissionId: randomUUID() },
      p_valuation: valuation,
    });
    assert.equal(staleCpi.body.message, "purchase_cpi_changed");

    const control = (operation) =>
      request(gatewayUrl, "/integration/control?operation=" + operation, {
        method: "POST",
        headers: { authorization: "Bearer " + ownerToken },
      });
    const event = (time = instant) =>
      worker.fetch("http://localhost", {
        method: "POST",
        body: time,
        signal: globalThis.AbortSignal.timeout(30_000),
      });
    const yesterday = new Date(Date.parse(instant) - 36 * 60 * 60 * 1000).toISOString();
    const previousDay = await event(yesterday);
    assert.equal(previousDay.status, 500);
    assert.match(await previousDay.text(), /publication_conflict/);
    assert.equal((await control("outage&id=" + id)).status, 204);
    const unavailable = await app("/api/purchases");
    assert.equal(unavailable.status, 500);
    assert.equal(unavailable.body.error, "read_failed");
    const unavailableSsr = await app("/dashboard");
    assert.equal(unavailableSsr.status, 200);
    assert.ok(
      unavailableSsr.body.replace(/<!--.*?-->/gu, "").includes("Nie udało się pobrać danych portfela"),
      "SSR renders the catalog outage as an existing portfolio read error",
    );
    const failed = await event();
    assert.equal(failed.status, 500);
    assert.match(await failed.text(), /valuation_failed/);
    assert.equal((await control("races")).status, 204);

    const published = await event();
    assert.equal(published.status, 204, await published.text());
    const final = await app("/api/purchases");
    assert.equal(final.status, 200);
    assert.equal(final.body.valuationDate, selectValuationDate(new Date(instant)));
    assert.equal(final.body.purchases.find(({ id: current }) => current === id).quantity, 3);
    assert.equal(final.body.purchases.find(({ issue }) => issue === "ROS0922").valuation.status, "available");
    assert.equal(final.body.purchases.find(({ issue }) => issue === "ROS0722").valuation.status, "available");
    assert.equal(final.body.datasetVersion, read.body.datasetVersion);
  } finally {
    await worker.stop();
  }
}

async function integration() {
  await withIsolatedCatalogSupabase(
    { through: migration, beforeMigration: seedBeforeMembership },
    async ({ url, sql, jwt, key }) => {
      const ownerToken = jwt("authenticated", { sub: ownerId });
      const jobToken = jwt("asset_ledger_portfolio_job");
      const gateway = await startGateway({ url, sql, key, ownerToken, jobToken });
      const directory = await mkdtemp(join(tmpdir(), "asset-ledger-s07-astro-"));
      try {
        approvedFixture(sql, ordinary.issue, "2016-08");
        sql(`
        insert into bond_catalog.issues (issue,bond_type,rule_group_id,term_years,sale_start,sale_end,source_ids,seed_version)
        select 'EDO' || lpad(month::text,2,'0') || lpad(year::text,2,'0'),
          'EDO','edo-annual-capitalized-10',10,'2000-01-01','2000-01-31',array['synthetic'],
          (select seed_version from bond_catalog.issues where seed_version is not null limit 1)
        from generate_series(1,12) month cross join generate_series(0,99) year
        on conflict do nothing;
        insert into public.purchases (id,user_id,bond_type,issue,purchase_date,quantity,first_year_rate,margin)
        select ('00000000-0000-4000-a000-' || lpad(idx::text,12,'0'))::uuid,'${ownerId}',
          'EDO','EDO0234','2024-02-01',1,6.8,1.25 from generate_series(1,250) idx;
      `);
        const instant = new Date().toISOString();
        let diagnostic;
        try {
          await supervise(process.execPath, [testScript, "--worker"], {
            timeoutMs: 120_000,
            env: localProcessEnvironment(),
            input: { gatewayUrl: gateway.origin, key, ownerToken, jobToken, user: gateway.user, directory, instant },
            onMessage(message) {
              if (message.type === "failure") diagnostic = message.error;
            },
          });
        } catch (error) {
          throw new Error(gateway.state.error ?? diagnostic ?? "Catalog integration failed", { cause: error });
        }
        assert.ok(gateway.state.checkedFailure);
        assert.equal(gateway.state.publications, 2, "a purchase after paging caused exactly one full retry");
        assert.equal(gateway.state.pages, 4);
        const operations = gateway.state.events.filter((name) =>
          ["get_portfolio_job_purchases", "get_bond_catalog", "publish_portfolio_job"].includes(name),
        );
        assert.deepEqual(
          operations,
          Array.from({ length: 2 }, () => [
            "get_portfolio_job_purchases",
            "get_portfolio_job_purchases",
            "get_bond_catalog",
            "publish_portfolio_job",
          ]).flat(),
        );
        const rows = JSON.parse(
          sql(
            "select jsonb_object_agg(issue, valuation_status) from public.purchases where issue in ('ROS0822','ROS0922','ROS0722');",
          ),
        );
        assert.deepEqual(rows, { ROS0822: "available", ROS0922: "available", ROS0722: "available" });
        assert.equal(sql("select count(*) from portfolio_jobs.portfolio_job_runs where status = 'completed';"), "1");
      } finally {
        gateway.server.closeAllConnections();
        await new Promise((resolve) => gateway.server.close(resolve));
        await rm(directory, { recursive: true, force: true });
      }
    },
  );
}

if (process.argv.includes("--worker")) {
  const [input] = await once(process, "message");
  try {
    await exercise(input);
    process.exit(0);
  } catch (error) {
    process.send({ type: "failure", error: error instanceof Error ? error.message : "Unknown test failure" }, () =>
      process.exit(1),
    );
  }
} else {
  await integration();
  console.log(
    "PASS catalog membership and replay, actual Astro/workerd routes and SSR, valuation ordering, unavailable lookup and retry",
  );
}
