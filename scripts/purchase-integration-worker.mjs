import { URL } from "node:url";
import { spawn, execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { once } from "node:events";
import { createChunks, stringToBase64URL } from "@supabase/ssr";
import { verifyPurchaseEdits } from "./purchase-edit-rpcs.mjs";
import { verifyPurchaseEditHttp } from "./purchase-edit-http.mjs";
import { client } from "./security-test-support.mjs";
import { localProcessEnvironment } from "./local-process-supervisor.mjs";

const [{ target, users, directory, scenario }] = await once(process, "message");
const origin = "http://localhost:4322";
const pass = (name) => process.send({ type: "pass", name });
class IntegrationAssertion extends Error {}
function requireThat(condition, message) {
  if (!condition) throw new IntegrationAssertion(message);
}
const originalFetch = globalThis.fetch;
globalThis.fetch = (url, options = {}) =>
  originalFetch(url, {
    ...options,
    signal: globalThis.AbortSignal.any([
      globalThis.AbortSignal.timeout(15_000),
      ...(options.signal ? [options.signal] : []),
    ]),
  });
const fixture = {
  bondType: "EDO",
  issue: "EDO0632",
  purchaseDate: "2022-06-15",
  quantity: 2,
  firstYearRate: "6.5",
  margin: "1.25",
};
const row = {
  bond_type: fixture.bondType,
  issue: fixture.issue,
  purchase_date: fixture.purchaseDate,
  quantity: fixture.quantity,
  first_year_rate: fixture.firstYearRate,
  margin: fixture.margin,
};
const newInput = (overrides = {}) => ({ ...fixture, submissionId: randomUUID(), ...overrides });

async function main() {
  const expectedTarget = scenario === "daily-cpi" ? "http://127.0.0.1:55421" : "http://127.0.0.1:54321";
  requireThat(target.url === expectedTarget && !target.adminKey, "Local public-key target required");
  // Refuse a busy port; never accidentally test an unrelated running application.
  let busy = false;
  try {
    await fetch(origin);
    busy = true;
  } catch {
    /* a free port refuses connection */
  }
  requireThat(!busy, "Purchase integration requires its private port 4322 to be free");
  const configPath = join(directory, "wrangler.json");
  const bindings = {
    APP_ENV: "local",
    APP_ORIGIN: origin,
    EXPECTED_SUPABASE_PROJECT_REF: "local",
    SUPABASE_URL: target.url,
    SUPABASE_KEY: target.key,
  };
  await writeFile(
    configPath,
    JSON.stringify({
      name: "asset-ledger-purchase-test",
      main: new URL(import.meta.resolve("@astrojs/cloudflare/entrypoints/server")).pathname,
      compatibility_date: "2026-05-08",
      compatibility_flags: ["nodejs_compat"],
      vars: bindings,
    }),
  );
  // Config-relative secrets isolate this run from the developer's existing .dev.vars.
  await writeFile(
    join(directory, ".dev.vars"),
    Object.entries(bindings)
      .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
      .join("\n"),
  );
  const astroConfig = join(directory, "astro.config.mjs");
  await writeFile(
    astroConfig,
    `
    import original from ${JSON.stringify(new URL("../astro.config.mjs", import.meta.url).href)};
    import cloudflare from ${JSON.stringify(import.meta.resolve("@astrojs/cloudflare"))};
    import { purchaseValuationFixture } from ${JSON.stringify(new URL("./fixtures/purchase-valuation.mjs", import.meta.url).href)};
    const valuationFixture = purchaseValuationFixture(${JSON.stringify(scenario)});
    export default {
      ...original,
      vite: {...original.vite, plugins: [...original.vite.plugins, ...valuationFixture]},
      adapter: cloudflare({configPath: ${JSON.stringify(configPath)}, imageService: 'passthrough', persistState: false, inspectorPort: false}),
    };
  `,
  );
  const app = spawn(
    process.execPath,
    [
      new URL("../node_modules/astro/bin/astro.mjs", import.meta.url).pathname,
      "dev",
      "--ignore-lock",
      "--config",
      relative(process.cwd(), astroConfig),
      "--host",
      "127.0.0.1",
      "--port",
      new URL(origin).port,
    ],
    {
      env: {
        ...localProcessEnvironment(),
        ...bindings,
        ASTRO_TELEMETRY_DISABLED: "1",
        WRANGLER_SEND_METRICS: "false",
        WRANGLER_WRITE_LOGS: "false",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let spawnFailed = false;
  let startupOutput = "";
  const captureStartup = (chunk) => {
    startupOutput = (startupOutput + chunk.toString()).slice(-16_384);
  };
  app.stdout.on("data", captureStartup);
  app.stderr.on("data", captureStartup);
  app.on("error", () => {
    spawnFailed = true;
  });
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    const configFailure = startupOutput.includes("ConfigNotFound") ? " (Astro config path could not be resolved)" : "";
    requireThat(
      !spawnFailed && app.exitCode === null && app.signalCode === null,
      `Local Astro runtime exited during startup${configFailure}`,
    );
    try {
      const response = await fetch(origin + "/api/purchases");
      if (response.status === 401) {
        ready = true;
        break;
      }
    } catch {
      /* startup is covered by the outer process-group deadline */
    }
    await delay(250);
  }
  requireThat(ready, "Local workerd app did not become ready");
  app.stdout.off("data", captureStartup);
  app.stderr.off("data", captureStartup);
  app.stdout.resume();
  app.stderr.resume();
  startupOutput = "";
  pass("isolated Astro workerd app starts with local public configuration");
  const [owner, other] = [client(target), client(target)];
  const cookies = [];
  for (const [index, user] of users.entries()) {
    const { data, error } = await [owner, other][index].auth.signInWithPassword({
      email: user.email,
      password: user.password,
    });
    requireThat(!error && data.session, "Synthetic login failed");
    cookies.push(
      createChunks("sb-127-auth-token", "base64-" + stringToBase64URL(JSON.stringify(data.session)))
        .map(({ name, value }) => `${name}=${value}`)
        .join("; "),
    );
  }
  const request = async (
    input,
    {
      who = 0,
      originHeader = origin,
      contentType = "application/json",
      raw,
      method = input === undefined ? "GET" : "POST",
      id,
    } = {},
  ) => {
    const headers = { "content-type": contentType };
    if (who !== null) headers.cookie = cookies[who];
    if (originHeader !== undefined && originHeader !== false) headers.origin = originHeader;
    const path = id === undefined ? "/api/purchases" : `/api/purchases/${id}`;
    const response = await fetch(origin + path, {
      method,
      headers,
      redirect: "manual",
      body: method === "GET" ? undefined : (raw ?? JSON.stringify(input)),
    });
    requireThat(response.headers.get("content-type")?.includes("application/json"), "API always returns JSON");
    requireThat(response.headers.get("cache-control")?.includes("no-store"), "API prevents response caching");
    return { status: response.status, body: await response.json() };
  };
  if (scenario === "daily-cpi") {
    const { data: cpi, error: cpiError } = await owner.rpc("get_portfolio_cpi");
    requireThat(!cpiError && cpi.latestRun.status === "failed", "App receives approved CPI after failed GUS run");
    const expectedDay = "2027-01-12";
    const januaryPurchase = newInput({ issue: "EDO0136", purchaseDate: "2026-01-09" });
    const created = await request(januaryPurchase);
    requireThat(
      created.status === 201 &&
        created.body.purchase.valuation.valuationDate === "2026-11-21" &&
        created.body.purchase.valuation.datasetVersion === cpi.datasetVersion &&
        created.body.purchase.valuation.capitalPln === "200.00" &&
        created.body.purchase.valuation.status === "available",
      "POST saves a valuation using the approved dataset",
    );
    const list = await request(undefined);
    const before = list.body.purchases.find(({ id }) => id === created.body.purchase.id);
    requireThat(
      list.status === 200 &&
        list.body.valuationDate === expectedDay &&
        list.body.datasetVersion === cpi.datasetVersion &&
        list.body.cpiStatus.latestRun.status === "failed" &&
        before?.valuation.capitalPln === "200.00" &&
        before?.valuation.interestPln === null,
      "GET on Warsaw rollover computes today's amounts and preserves failed-source status",
    );
    const amended = await request(
      {
        bondType: januaryPurchase.bondType,
        issue: januaryPurchase.issue,
        purchaseDate: januaryPurchase.purchaseDate,
        quantity: 3,
        firstYearRate: januaryPurchase.firstYearRate,
        margin: januaryPurchase.margin,
        expectedRevision: before.revision,
      },
      { method: "PATCH", id: before.id },
    );
    requireThat(amended.status === 200, "PATCH works with approved CPI");
    const replayed = await request(januaryPurchase);
    requireThat(
      replayed.status === 200 && JSON.stringify(replayed.body.purchase) === JSON.stringify(created.body.purchase),
      "POST replay preserves original receipt after PATCH",
    );
    const outside = await request(undefined, { who: 1 });
    requireThat(outside.status === 200 && outside.body.purchases.length === 0, "Another user sees no owner purchases");
    const dashboard = await fetch(origin + "/dashboard", { headers: { cookie: cookies[0] }, redirect: "manual" });
    const page = await dashboard.text();
    requireThat(
      dashboard.ok &&
        page.includes("Podsumowanie portfela") &&
        page.includes(cpi.datasetVersion) &&
        page.includes("Odsetki niedostępne") &&
        page.includes("ostatniego zatwierdzonego CPI"),
      "SSR uses same approved dataset and shows explicit partial interest and stale CPI",
    );
    pass("approved CPI works through real Astro SSR, GET, POST, PATCH, replay and owner isolation");
    return;
  }
  if (scenario !== "baseline") {
    await verifyPurchaseEditHttp({ scenario, owner, request, requireThat, pass });
    return;
  }
  const expectStatus = async (input, options, status) =>
    requireThat((await request(input, options)).status === status, `API expected HTTP ${status}`);
  await expectStatus(undefined, { who: null }, 401);
  await expectStatus(newInput(), { who: null }, 401);
  for (const originHeader of [false, "null", "https://foreign.example"])
    await expectStatus(newInput(), { originHeader }, 403);
  await expectStatus(newInput(), { contentType: "text/plain" }, 415);
  await expectStatus(newInput(), { raw: "{" }, 400);
  for (const patch of [
    { user_id: users[1].id },
    { valuation: {} },
    { issue: "EDO9999" },
    { firstYearRate: "1e2" },
    { margin: "1.1234567" },
    { quantity: 0 },
    { purchaseDate: "2099-01-01" },
    { purchaseDate: "2022-07-01" },
  ]) {
    await expectStatus(newInput(patch), {}, 400);
  }
  pass("session, Origin, content type, strict fields, and input validation");
  const input = newInput();
  const concurrent = await Promise.all([request(input), request(input)]);
  requireThat(
    concurrent
      .map((r) => r.status)
      .sort()
      .join() === "200,201",
    "Concurrent requests return created and replay",
  );
  const purchase = concurrent[0].body.purchase;
  requireThat(purchase.id === concurrent[1].body.purchase.id, "Concurrent same token returns one ID");
  requireThat(concurrent.filter((r) => r.body.created === true).length === 1, "Exactly one concurrent request creates");
  const replay = await request(input);
  requireThat(
    replay.status === 200 && JSON.stringify(replay.body.purchase) === JSON.stringify(purchase),
    "Retry preserves the original snapshot",
  );
  await expectStatus({ ...input, quantity: 3 }, {}, 409);
  const duplicate = await request(newInput());
  requireThat(
    duplicate.status === 201 && duplicate.body.purchase.id !== purchase.id,
    "New token allows identical purchase parameters",
  );
  // Discarding a fully delivered response models the client's unknown transport result.
  const uncertain = newInput();
  await request(uncertain);
  const recovered = await request(uncertain);
  requireThat(recovered.status === 200 && recovered.body.created === false, "Retry recovers an ignored write response");
  pass("concurrent idempotency, deliberate duplicates, conflict, and uncertain response retry");
  const snapshot = {
    valuationDate: purchase.valuation.valuationDate,
    status: "available",
    interestPln: "1.00",
    engineVersion: purchase.valuation.engineVersion,
    datasetVersion: purchase.valuation.datasetVersion,
  };
  const rpc = (p_input, p_valuation = snapshot, c = owner) =>
    c.rpc("create_purchase_with_valuation", { p_input, p_valuation });
  for (const c of [client(target)]) {
    requireThat((await rpc(newInput(), snapshot, c)).error?.code === "42501", "Anonymous create RPC denied");
    requireThat((await c.rpc("get_own_purchases")).error?.code === "42501", "Anonymous list RPC denied");
  }
  for (const badSnapshot of [
    { ...snapshot, interestPln: "-1.00" },
    { ...snapshot, interestPln: "1.001" },
    { ...snapshot, interestPln: "NaN" },
    { ...snapshot, interestPln: "Infinity" },
    { ...snapshot, status: "unavailable", interestPln: "0.00", unavailableReason: "missing_cpi" },
    { ...snapshot, status: "unavailable", interestPln: null, unavailableReason: "unknown" },
    { ...snapshot, engineVersion: null },
  ]) {
    const badInput = newInput();
    const failed = await rpc(badInput, badSnapshot);
    requireThat(Boolean(failed.error), "RPC rejects invalid snapshot");
    const persisted = await owner.from("purchases").select("id").eq("submission_id", badInput.submissionId);
    requireThat(!persisted.error && persisted.data.length === 0, "RPC failure leaves no partial purchase");
  }
  for (const patch of [
    { margin: "1.1234567" },
    { firstYearRate: "10000" },
    { user_id: users[1].id },
    { unknown: true },
  ]) {
    requireThat(
      (await rpc(newInput(patch))).error?.code === "22023",
      "SQL validates rates and rejects excess input fields before casting",
    );
  }
  const foreign = await request(newInput(), { who: 1 });
  requireThat(foreign.status === 201, "Other user can create an owned purchase");
  const foreignRead = await other.from("purchases").select("id").eq("id", purchase.id);
  requireThat(!foreignRead.error && foreignRead.data.length === 0, "Other user cannot read an owner ID");
  const foreignUpdate = await other.from("purchases").update({ quantity: 99 }).eq("id", purchase.id).select("id");
  requireThat(!foreignUpdate.error && foreignUpdate.data.length === 0, "Other user cannot mutate owner purchase");
  pass("RPC grants, strict SQL input, snapshot constraints, and atomic rejection");

  // DDL and the fault live in one rolled-back local transaction. The AFTER
  // INSERT trigger proves rollback after a row existed, rather than prevalidation.
  const faultInput = newInput();
  const faultSql = `
    begin;
    set local statement_timeout = '10s';
    create function pg_temp.purchase_test_after_insert() returns trigger language plpgsql as $trigger$
    begin
      if new.user_id = '${users[0].id}'::uuid and new.submission_id = '${faultInput.submissionId}'::uuid then
        raise exception using errcode = 'P0002', message = 'controlled_after_insert_failure';
      end if;
      return new;
    end;
    $trigger$;
    create trigger purchase_test_after_insert after insert on public.purchases
      for each row execute function pg_temp.purchase_test_after_insert();
    set local role authenticated;
    select set_config('request.jwt.claim.sub', '${users[0].id}', true);
    do $test$
    begin
      begin
        perform public.create_purchase_with_valuation('${JSON.stringify(faultInput)}'::jsonb, '${JSON.stringify(snapshot)}'::jsonb);
        raise exception 'expected after-insert exception';
      exception when sqlstate 'P0002' then
        if sqlerrm <> 'controlled_after_insert_failure' then raise; end if;
      end;
      if exists (select 1 from public.purchases where submission_id = '${faultInput.submissionId}'::uuid) then
        raise exception 'partial purchase survived RPC exception';
      end if;
    end;
    $test$;
    rollback;
  `;
  try {
    execFileSync(
      "docker",
      ["exec", "-i", "supabase_db_asset-ledger", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"],
      {
        input: faultSql,
        timeout: 15_000,
        stdio: ["pipe", "pipe", "pipe"],
      },
    );
  } catch {
    throw new Error("Local AFTER INSERT rollback check failed; SQL output withheld");
  }
  pass("AFTER INSERT RPC exception rolls back purchase and all temporary fault DDL");

  const unavailableInput = newInput();
  const unavailable = await rpc(unavailableInput, {
    ...snapshot,
    status: "unavailable",
    interestPln: null,
    unavailableReason: "missing_cpi",
  });
  requireThat(
    !unavailable.error && unavailable.data.purchase.valuation.interestPln === null,
    "Missing CPI snapshot stores null interest",
  );
  for (const invalidFields of [
    { valuation_status: "available", interest_pln: null },
    { valuation_status: "unavailable", interest_pln: "1.00", unavailable_reason: "missing_cpi" },
    { interest_pln: "0.001" },
    { interest_pln: "NaN" },
    { interest_pln: "Infinity" },
    { engine_version: null },
  ]) {
    const invalid = await owner.from("purchases").update(invalidFields).eq("id", purchase.id);
    requireThat(Boolean(invalid.error), "Direct REST cannot bypass snapshot constraints");
  }
  const updated = await owner
    .from("purchases")
    .update({ quantity: 3 })
    .eq("id", purchase.id)
    .select("valuation_date,valuation_status,interest_pln,unavailable_reason,engine_version,dataset_version")
    .single();
  requireThat(
    !updated.error && Object.values(updated.data).every((value) => value === null),
    "Parameter update invalidates every snapshot column",
  );

  // 1001 legacy rows deliberately share both dates; ID resolves every tie.
  const fixtures = Array.from({ length: 1001 }, () => ({
    ...row,
    id: randomUUID(),
    created_at: "2022-06-15T12:00:00Z",
  }));
  for (let offset = 0; offset < fixtures.length; offset += 200) {
    const inserted = await owner.from("purchases").insert(fixtures.slice(offset, offset + 200));
    requireThat(!inserted.error, "Synthetic legacy fixtures insert");
  }
  const invalidId = randomUUID();
  requireThat(
    !(await owner.from("purchases").insert({ ...row, id: invalidId, purchase_date: "2022-07-01" })).error,
    "Legacy invalid purchase remains representable",
  );
  const list = await request();
  const ownRpc = await owner.rpc("get_own_purchases");
  requireThat(list.status === 200 && !ownRpc.error, "Owner list reads successfully");
  const items = list.body.purchases;
  requireThat(
    items.length === 1006 && ownRpc.data.purchases.length === 1006,
    "API and RPC return every own record beyond REST max_rows",
  );
  const ids = items.map((item) => item.id);
  requireThat(
    new Set(ids).size === ids.length && fixtures.every(({ id }) => ids.includes(id)),
    "List neither loses nor duplicates a fixture ID",
  );
  requireThat(!ids.includes(foreign.body.purchase.id), "API excludes other user's purchase");
  const order = [...items].sort(
    (a, b) =>
      b.purchaseDate.localeCompare(a.purchaseDate) ||
      b.createdAt.localeCompare(a.createdAt) ||
      b.id.localeCompare(a.id),
  );
  requireThat(
    order.every((item, index) => item.id === ids[index]),
    "Date and timestamp ties resolve by descending ID",
  );
  requireThat(
    items.find((item) => item.id === invalidId).valuation.unavailableReason === "invalid_purchase_data",
    "Invalid legacy data is distinguished from missing CPI",
  );
  const validLegacy = items.find((item) => item.id === fixtures[0].id);
  requireThat(
    validLegacy.valuation.capitalPln === "200.00" && validLegacy.valuation.status === "available",
    "Legacy null snapshot is recalculated on GET",
  );
  const rawLegacy = await owner
    .from("purchases")
    .select("valuation_date,valuation_status")
    .eq("id", fixtures[0].id)
    .single();
  requireThat(
    !rawLegacy.error && Object.values(rawLegacy.data).every((value) => value === null),
    "GET never persists a recalculated snapshot",
  );
  const current = items.find((item) => item.id === unavailable.data.purchase.id);
  requireThat(
    current.valuation.status === "available",
    "GET ignores an old missing-CPI snapshot and uses current dataset",
  );
  requireThat(
    typeof list.body.serverInstantUtc === "string" &&
      items.every((item) => item.valuation.valuationDate === list.body.valuationDate),
    "One response shares its captured valuation date",
  );
  pass("snapshot invalidation, legacy recomputation, full 1001-row tied ordering, and owner isolation");

  await verifyPurchaseEdits({
    owner,
    other,
    anonymous: client(target),
    ownerId: users[0].id,
    input: newInput(),
    request,
    requireThat,
    pass,
  });
}
try {
  await main();
  process.exit(0);
} catch (error) {
  // Only fixed test descriptions cross IPC. Never serialize a session or API body.
  process.send({
    type: "failure",
    name: error instanceof IntegrationAssertion ? error.message : "Unexpected integration failure; details withheld",
  });
  process.exit(1);
}
