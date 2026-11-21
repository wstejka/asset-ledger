import { seedCatalog, seedLookup } from "./fixtures/bond-catalog.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { URL } from "node:url";
import { cpiContentVersion } from "../src/lib/bonds/approved-cpi.ts";
import { createPurchaseHandlers as createLivePurchaseHandlers } from "../src/lib/purchase-api.ts";
import { createPurchase, getPurchases, purchaseCalculationContext } from "../src/lib/services/purchases.ts";
import { purchaseSubmissionSchema } from "../src/lib/purchase-validation.ts";

import { resolveInflation } from "../src/lib/bonds/inflation.ts";

const createPurchaseHandlers = (options) => createLivePurchaseHandlers({ resolveCpi: resolveInflation, ...options });

const origin = "http://localhost:4321";
const input = {
  submissionId: "00000000-0000-4000-8000-000000000001",
  bondType: "EDO",
  issue: "EDO0234",
  purchaseDate: "2024-02-01",
  quantity: 2,
  firstYearRate: "6.800000",
  margin: "1.250000",
};
const basePurchase = {
  id: "00000000-0000-4000-8000-000000000002",
  bondType: input.bondType,
  issue: input.issue,
  purchaseDate: input.purchaseDate,
  quantity: input.quantity,
  firstYearRate: input.firstYearRate,
  margin: input.margin,
  createdAt: "2024-02-01T12:00:00Z",
  valuation: null,
};
const revision = "00000000-0000-4000-8000-000000000004";
const revised = "00000000-0000-4000-8000-000000000005";
const { submissionId: _submissionId, ...purchaseParameters } = input;
const editInput = { ...purchaseParameters, expectedRevision: revision, quantity: 3 };
const listedPurchase = { ...basePurchase, revision };
const firstInstant = new Date("2025-01-31T23:00:00Z");
const missingInstant = new Date("2025-02-01T23:00:00Z");
const clock = () => firstInstant;
const missing = () => null;

function database(result = { purchases: [] }) {
  const calls = [];
  return {
    calls,
    rpc(name, args) {
      calls.push({ name, args });
      if (name === "get_bond_catalog") return Promise.resolve({ data: { issues: seedCatalog }, error: null });
      return Promise.resolve({ data: typeof result === "function" ? result(name, args) : result, error: null });
    },
  };
}

function request(
  db,
  {
    method = "POST",
    body = method === "PATCH" ? editInput : input,
    headers = {},
    user = {},
    url = origin + "/api/purchases" + (method === "PATCH" ? "/" + basePurchase.id : ""),
  } = {},
) {
  return {
    request: new globalThis.Request(url, {
      method,
      headers: { Origin: origin, "Content-Type": "application/json", ...headers },
      body: method === "GET" ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    }),
    locals: { user, supabase: db },
  };
}

test("all methods reject missing verified user or request-scoped client with JSON 401", async () => {
  const handlers = createPurchaseHandlers({ origin, now: clock });
  const db = database();
  for (const method of ["GET", "POST", "PATCH"]) {
    for (const [client, user] of [
      [db, null],
      [null, {}],
    ]) {
      const response = await handlers[method](request(client, { method, user }), basePurchase.id);
      assert.equal(response.status, 401);
      assert.equal((await response.json()).error, "unauthorized");
      assert.equal(response.headers.get("cache-control"), "private, no-store");
    }
  }
  assert.equal(db.calls.length, 0);
});

test("POST requires the exact configured Origin, including rejection of missing and null", async () => {
  const db = database();
  const handlers = createPurchaseHandlers({ origin, now: clock });
  for (const value of ["null", "https://foreign.example", origin + "/", "http://127.0.0.1:4321"]) {
    assert.equal((await handlers.POST(request(db, { headers: { Origin: value } }))).status, 403);
  }
  const absent = request(db);
  absent.request.headers.delete("Origin");
  assert.equal((await handlers.POST(absent)).status, 403);
  assert.equal((await createPurchaseHandlers({ origin: undefined }).POST(request(db))).status, 403);
  assert.equal(db.calls.length, 0);
});

test("POST distinguishes unsupported content type, malformed JSON and field errors", async () => {
  const db = database();
  const handlers = createPurchaseHandlers({ origin, now: clock });
  for (const contentType of ["text/plain", "application/x-www-form-urlencoded", ""]) {
    assert.equal((await handlers.POST(request(db, { headers: { "Content-Type": contentType } }))).status, 415);
  }
  assert.equal((await handlers.POST(request(db, { body: "{" }))).status, 400);
  const invalid = await handlers.POST(request(db, { body: { ...input, quantity: 0 } }));
  assert.equal(invalid.status, 400);
  assert.ok((await invalid.json()).fieldErrors.quantity.length);
  assert.deepEqual(
    db.calls.map(({ name }) => name),
    ["get_bond_catalog"],
  );
});

test("request rejects forged owner, valuation, date, malformed token and invalid purchase parameters", async () => {
  const schema = purchaseSubmissionSchema("2026-11-20", seedLookup);
  for (const change of [
    { user_id: "forged" },
    { owner: "forged" },
    { valuation: {} },
    { valuationDate: "2000-01-01" },
    { submissionId: "not-a-uuid" },
    { issue: "EDO9999" },
    { purchaseDate: "2024-02-29" },
    { margin: "1e2" },
    { firstYearRate: "6,8" },
  ])
    assert.equal(schema.safeParse({ ...input, ...change }).success, false, JSON.stringify(change));
});

test("POST computes snapshot on server, normalizes rates and returns 201 for new purchase", async () => {
  const db = database((_name, args) => ({
    created: true,
    purchase: { ...basePurchase, valuation: { ...args.p_valuation, capitalPln: "200.00" } },
  }));
  const response = await createPurchaseHandlers({ origin, now: clock }).POST(
    request(db, {
      headers: { "Content-Type": "application/json; charset=utf-8" },
    }),
  );
  assert.equal(response.status, 201);
  const body = await response.json();
  const { engineVersion, datasetVersion } = purchaseCalculationContext(firstInstant);
  assert.deepEqual(body, {
    created: true,
    purchase: {
      ...basePurchase,
      valuation: {
        valuationDate: "2025-02-01",
        engineVersion,
        datasetVersion,
        status: "available",
        capitalPln: "200.00",
        interestPln: "13.60",
      },
    },
  });
  assert.deepEqual(db.calls[1].args.p_input, { ...input, firstYearRate: "6.8", margin: "1.25" });
  assert.equal(db.calls[1].name, "create_purchase_with_valuation");
  assert.equal(Object.hasOwn(db.calls[1].args.p_valuation, "capitalPln"), false);
});

test("replay returns original snapshot unchanged with 200 even when current date differs", async () => {
  const original = {
    ...basePurchase,
    valuation: {
      status: "available",
      capitalPln: "200.00",
      interestPln: "13.60",
      valuationDate: "2025-02-01",
      engineVersion: "old-engine",
      datasetVersion: "old-data",
    },
  };
  const db = database({ created: false, purchase: original });
  const response = await createPurchaseHandlers({ origin, now: () => missingInstant, resolveCpi: missing }).POST(
    request(db),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { created: false, purchase: original });
  assert.equal(db.calls[1].args.p_valuation.status, "unavailable");
});

test("missing CPI is a successful unavailable snapshot, never zero interest", async () => {
  const db = database((_name, args) => ({
    created: true,
    purchase: { ...basePurchase, valuation: { ...args.p_valuation, capitalPln: "200.00" } },
  }));
  const response = await createPurchaseHandlers({ origin, now: () => missingInstant, resolveCpi: missing }).POST(
    request(db),
  );
  assert.equal(response.status, 201);
  const calculation = purchaseCalculationContext(missingInstant);
  assert.deepEqual((await response.json()).purchase.valuation, {
    valuationDate: calculation.valuationDate,
    engineVersion: calculation.engineVersion,
    datasetVersion: calculation.datasetVersion,
    status: "unavailable",
    capitalPln: "200.00",
    interestPln: null,
    unavailableReason: "missing_cpi",
  });
});

test("an explicitly invalid RPC session returns 401 even after middleware verification", async () => {
  const handlers = createPurchaseHandlers({ origin, now: clock });
  for (const error of [
    { code: "PGRST301", message: "private-JWT-detail" },
    { code: "42501", message: "authentication_required" },
  ]) {
    const db = { rpc: () => Promise.resolve({ data: null, error }) };
    for (const method of ["GET", "POST", "PATCH"]) {
      const response = await handlers[method](request(db, { method }), basePurchase.id);
      assert.equal(response.status, 401);
      assert.equal((await response.json()).error, "unauthorized");
    }
  }
});

test("conflict gives 409; database and transport errors give fixed uncertain-write 500", async () => {
  const handlers = createPurchaseHandlers({ origin, now: clock });
  const conflict = {
    rpc: (name) =>
      name === "get_bond_catalog"
        ? Promise.resolve({ data: { issues: seedCatalog }, error: null })
        : Promise.resolve({ data: null, error: { code: "P0001", message: "submission_id_conflict" } }),
  };
  assert.equal((await handlers.POST(request(conflict))).status, 409);
  for (const db of [
    { rpc: () => Promise.resolve({ data: null, error: { code: "XX001", message: "private-db-detail" } }) },
    { rpc: () => Promise.reject(new Error("private-session-detail")) },
  ]) {
    const response = await handlers.POST(request(db));
    assert.equal(response.status, 500);
    const body = await response.json();
    assert.equal(body.error, "write_uncertain");
    assert.match(body.message, /tym samym identyfikatorem/);
    assert.doesNotMatch(JSON.stringify(body), /private-/);
  }
});

test("GET recomputes current values independently of snapshots and captures one server instant", async () => {
  let captures = 0;
  const db = database({
    purchases: [
      listedPurchase,
      {
        ...listedPurchase,
        id: "00000000-0000-4000-8000-000000000003",
        valuation: {
          status: "available",
          capitalPln: "200.00",
          interestPln: "999.99",
          valuationDate: "2024-02-01",
          engineVersion: "old",
          datasetVersion: "old",
        },
      },
    ],
  });
  const response = await createPurchaseHandlers({
    origin,
    now: () => {
      captures++;
      return firstInstant;
    },
  }).GET(request(db, { method: "GET" }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(captures, 1);
  assert.equal(body.valuationDate, "2025-02-01");
  assert.equal(body.serverInstantUtc, firstInstant.toISOString());
  assert.ok(body.purchases.every((purchase) => purchase.valuation.interestPln === "13.60"));
  assert.ok(body.purchases.every((purchase) => purchase.revision === revision));
  assert.deepEqual(
    db.calls.map(({ name }) => name),
    ["get_own_purchases", "get_bond_catalog"],
  );
});

test("GET preserves invalid historical purchases with known capital and a distinct reason", async () => {
  const db = database({ purchases: [{ ...listedPurchase, issue: "EDO9999" }, listedPurchase] });
  const result = await getPurchases(db, missingInstant, missing);
  assert.equal(result.purchases.length, 2);
  assert.equal(result.purchases[0].valuation.unavailableReason, "invalid_purchase_data");
  assert.equal(result.purchases[0].valuation.capitalPln, "200.00");
  assert.equal(result.purchases[1].valuation.unavailableReason, "missing_cpi");
  assert.equal(result.purchases[1].valuation.interestPln, null);
});

test("GET distinguishes empty portfolio from database, schema and CPI failures", async () => {
  const handlers = createPurchaseHandlers({ origin, now: () => missingInstant });
  assert.deepEqual((await (await handlers.GET(request(database(), { method: "GET" }))).json()).purchases, []);
  for (const db of [
    database(null),
    database({ purchases: [basePurchase] }),
    database({ purchases: [{ ...listedPurchase, revision: "invalid" }] }),
    { rpc: () => Promise.resolve({ data: null, error: { code: "broken" } }) },
  ]) {
    const response = await handlers.GET(request(db, { method: "GET" }));
    assert.equal(response.status, 500);
    assert.equal((await response.json()).error, "read_failed");
  }
  const failedCpi = createPurchaseHandlers({
    origin,
    now: () => missingInstant,
    resolveCpi: () => {
      throw new Error("provider-private-detail");
    },
  });
  assert.equal(
    (await failedCpi.GET(request(database({ purchases: [listedPurchase] }), { method: "GET" }))).status,
    500,
  );
  assert.equal(
    (
      await handlers.GET(
        request(database(), { method: "GET", url: origin + "/api/purchases?valuationDate=2000-01-01" }),
      )
    ).status,
    400,
  );
});

test("service preserves full RPC list beyond REST row limit without paging or writes", async () => {
  const purchases = Array.from({ length: 1001 }, (_, index) => ({
    ...listedPurchase,
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  }));
  const db = database({ purchases });
  const result = await getPurchases(db, firstInstant, resolveInflation);
  assert.deepEqual(
    result.purchases.map(({ id }) => id),
    purchases.map(({ id }) => id),
  );
  assert.deepEqual(
    db.calls.map(({ name }) => name),
    ["get_own_purchases", "get_bond_catalog"],
  );
});

test("provider error before RPC cannot produce a partial write", async () => {
  const db = database();
  await assert.rejects(
    () =>
      createPurchase(
        db,
        input,
        purchaseCalculationContext(missingInstant, () => {
          throw new Error("provider failed");
        }),
        seedLookup,
      ),
    /provider failed/,
  );
  assert.equal(db.calls.length, 0);
});

test("PATCH requires the configured Origin and JSON with a valid path UUID", async () => {
  const db = database();
  const handlers = createPurchaseHandlers({ origin, now: clock });
  const edit = (options, id = basePurchase.id) => handlers.PATCH(request(db, { method: "PATCH", ...options }), id);
  for (const value of ["null", "https://foreign.example", origin + "/"]) {
    assert.equal((await edit({ headers: { Origin: value } })).status, 403);
  }
  const absent = request(db, { method: "PATCH" });
  absent.request.headers.delete("Origin");
  assert.equal((await handlers.PATCH(absent, basePurchase.id)).status, 403);
  assert.equal((await edit({ headers: { "Content-Type": "text/plain" } })).status, 415);
  assert.equal((await edit({ body: "{" })).status, 400);
  assert.equal((await edit({}, "invalid-id")).status, 400);
  assert.equal(
    (await edit({ url: origin + "/api/purchases/" + basePurchase.id + "?valuationDate=2000-01-01" })).status,
    400,
  );
  assert.equal(db.calls.length, 0);
});

test("PATCH strictly validates editable fields, sale window and expected revision", async () => {
  const db = database();
  const handlers = createPurchaseHandlers({ origin, now: clock });
  for (const [change, field] of [
    [{ purchaseDate: "2024-02-29" }, "purchaseDate"],
    [{ expectedRevision: undefined }, "expectedRevision"],
    [{ expectedRevision: "invalid-revision" }, "expectedRevision"],
    [{ quantity: 0 }, "quantity"],
    [{ issue: "EDO9999" }, "issue"],
    [{ firstYearRate: "6,8" }, "firstYearRate"],
    [{ user_id: "forged" }, "_form"],
    [{ id: basePurchase.id }, "_form"],
    [{ valuationDate: "2000-01-01" }, "_form"],
    [{ valuation: {} }, "_form"],
    [{ submissionId: input.submissionId }, "_form"],
  ]) {
    const response = await handlers.PATCH(
      request(db, { method: "PATCH", body: { ...editInput, ...change } }),
      basePurchase.id,
    );
    assert.equal(response.status, 400);
    const body = await response.json();
    assert.equal(body.error, "invalid_purchase");
    assert.ok(body.fieldErrors[field]?.length);
  }
  assert.deepEqual(new Set(db.calls.map(({ name }) => name)), new Set(["get_bond_catalog"]));
});

test("PATCH writes a server-computed valuation using the Warsaw date and returns the resulting revision", async () => {
  const result = { purchaseId: basePurchase.id, revision: revised };
  const { engineVersion, datasetVersion } = purchaseCalculationContext(firstInstant);
  const db = database(result);
  let captures = 0;
  const handlers = createPurchaseHandlers({
    origin,
    now: () => {
      captures++;
      return firstInstant;
    },
  });
  const response = await handlers.PATCH(
    request(db, { method: "PATCH", headers: { "Content-Type": "application/json; charset=utf-8" } }),
    basePurchase.id,
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), result);
  assert.equal(captures, 1);
  assert.deepEqual(db.calls, [
    { name: "get_bond_catalog", args: undefined },
    {
      name: "update_purchase_with_valuation",
      args: {
        p_id: basePurchase.id,
        p_expected_revision: revision,
        p_input: { ...purchaseParameters, firstYearRate: "6.8", margin: "1.25", quantity: 3 },
        p_valuation: {
          valuationDate: "2025-02-01",
          engineVersion,
          datasetVersion,
          status: "available",
          interestPln: "20.40",
        },
      },
    },
  ]);
});

test("PATCH maps missing purchases, revision conflicts and uncertain writes without disclosing internals", async () => {
  const handlers = createPurchaseHandlers({ origin, now: clock });
  for (const [status, code, rpc] of [
    [404, "purchase_not_found", () => Promise.resolve({ error: { code: "P0001", message: "purchase_not_found" } })],
    [
      409,
      "purchase_revision_conflict",
      () => Promise.resolve({ error: { code: "P0001", message: "purchase_revision_conflict" } }),
    ],
    [500, "write_uncertain", () => Promise.resolve({ error: { code: "XX001", message: "private-db-detail" } })],
    [500, "write_uncertain", () => Promise.reject(new Error("private-connection-detail"))],
    [500, "write_uncertain", () => Promise.resolve({ data: { purchaseId: basePurchase.id }, error: null })],
  ]) {
    const response = await handlers.PATCH(
      request(
        {
          rpc: (name) =>
            name === "get_bond_catalog" ? Promise.resolve({ data: { issues: seedCatalog }, error: null }) : rpc(),
        },
        { method: "PATCH" },
      ),
      basePurchase.id,
    );
    assert.equal(response.status, status);
    const body = await response.json();
    assert.equal(body.error, code);
    assert.doesNotMatch(JSON.stringify(body), /private-/);
  }
});

test("POST and PATCH reload CPI and recalculate once when the database rejects a stale version", async () => {
  const manifest = JSON.parse(
    readFileSync(new URL("../src/data/inflation-publications.json", import.meta.url), "utf8"),
  );
  const versions = await Promise.all(
    ["2026-09", "2026-10"].map(async (through) => {
      const observations = manifest.observations.filter(({ dataMonth }) => dataMonth <= through);
      const content = JSON.stringify({ observations, rateFixings: manifest.rateFixings.slice(0, observations.length) });
      return { content, datasetVersion: await cpiContentVersion(content), lastSourceCheckAt: null, latestRun: null };
    }),
  );
  const handlers = createLivePurchaseHandlers({ origin, now: () => new Date("2026-12-10T12:00:00Z") });
  const { submissionId: _key, ...parameters } = { ...input, issue: "EDO1235", purchaseDate: "2025-12-01" };

  for (const method of ["POST", "PATCH"]) {
    const rpcName = method === "POST" ? "create_purchase_with_valuation" : "update_purchase_with_valuation";
    const body =
      method === "POST"
        ? { ...parameters, submissionId: input.submissionId }
        : { ...parameters, expectedRevision: revision };
    for (const alwaysStale of [false, true]) {
      const reads = [];
      const writes = [];
      let catalogReads = 0;
      const db = {
        async rpc(name, args) {
          if (name === "get_bond_catalog") {
            catalogReads++;
            return { data: { issues: seedCatalog }, error: null };
          }
          if (name === "get_portfolio_cpi") {
            reads.push(name);
            return { data: versions[reads.length - 1], error: null };
          }
          assert.equal(name, rpcName);
          writes.push(args);
          if (writes.length === 1 || alwaysStale) {
            return { error: { code: "P0001", message: "purchase_cpi_changed" } };
          }
          const data =
            method === "POST"
              ? {
                  created: true,
                  purchase: {
                    ...basePurchase,
                    ...parameters,
                    valuation: { ...args.p_valuation, capitalPln: "200.00" },
                  },
                }
              : { purchaseId: basePurchase.id, revision: revised };
          return { data, error: null };
        },
      };
      const response = await handlers[method](request(db, { method, body }), basePurchase.id);
      assert.equal(response.status, alwaysStale ? 500 : method === "POST" ? 201 : 200);
      assert.equal(catalogReads, 1);
      assert.equal(reads.length, 2);
      assert.equal(writes.length, 2);
      assert.deepEqual(writes[0].p_input, writes[1].p_input);
      if (method === "PATCH") assert.equal(writes[1].p_expected_revision, revision);
      assert.deepEqual(
        writes.map(({ p_valuation }) => [p_valuation.datasetVersion, p_valuation.status]),
        [
          [versions[0].datasetVersion, "unavailable"],
          [versions[1].datasetVersion, "available"],
        ],
      );
    }
  }
});
