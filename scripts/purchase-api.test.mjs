import assert from "node:assert/strict";
import test from "node:test";
import { createPurchaseHandlers } from "../src/lib/purchase-api.ts";
import { createPurchase, getPurchases, purchaseCalculationContext } from "../src/lib/services/purchases.ts";
import { purchaseSubmissionSchema } from "../src/lib/purchase-validation.ts";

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
      return Promise.resolve({ data: typeof result === "function" ? result(name, args) : result, error: null });
    },
  };
}

function request(db, { method = "POST", body = input, headers = {}, user = {}, url = origin + "/api/purchases" } = {}) {
  return {
    request: new globalThis.Request(url, {
      method,
      headers: { Origin: origin, "Content-Type": "application/json", ...headers },
      body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
    }),
    locals: { user, supabase: db },
  };
}

test("both methods reject missing verified user or request-scoped client with JSON 401", async () => {
  const handlers = createPurchaseHandlers({ origin, now: clock });
  const db = database();
  for (const method of ["GET", "POST"]) {
    for (const [client, user] of [
      [db, null],
      [null, {}],
    ]) {
      const response = await handlers[method](request(client, { method, user }));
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
  assert.equal(db.calls.length, 0);
});

test("request rejects forged owner, valuation, date, malformed token and invalid purchase parameters", async () => {
  const schema = purchaseSubmissionSchema("2026-11-20");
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
  assert.equal(body.created, true);
  assert.equal(body.purchase.valuation.interestPln, "13.60");
  assert.equal(body.purchase.valuation.valuationDate, "2025-02-01");
  assert.deepEqual(db.calls[0].args.p_input, { ...input, firstYearRate: "6.8", margin: "1.25" });
  assert.equal(db.calls[0].name, "create_purchase_with_valuation");
  assert.equal(Object.hasOwn(db.calls[0].args.p_valuation, "capitalPln"), false);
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
  assert.deepEqual((await response.json()).purchase, original);
  assert.equal(db.calls[0].args.p_valuation.status, "unavailable");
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
    for (const method of ["GET", "POST"]) {
      const response = await handlers[method](request(db, { method }));
      assert.equal(response.status, 401);
      assert.equal((await response.json()).error, "unauthorized");
    }
  }
});

test("conflict gives 409; database and transport errors give fixed uncertain-write 500", async () => {
  const handlers = createPurchaseHandlers({ origin, now: clock });
  const conflict = {
    rpc: () => Promise.resolve({ data: null, error: { code: "P0001", message: "submission_id_conflict" } }),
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
      basePurchase,
      {
        ...basePurchase,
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
  assert.deepEqual(db.calls, [{ name: "get_own_purchases", args: undefined }]);
});

test("GET preserves invalid historical purchases with known capital and a distinct reason", async () => {
  const db = database({ purchases: [{ ...basePurchase, issue: "EDO9999" }, basePurchase] });
  const result = await getPurchases(db, purchaseCalculationContext(missingInstant, missing));
  assert.equal(result.purchases.length, 2);
  assert.equal(result.purchases[0].valuation.unavailableReason, "invalid_purchase_data");
  assert.equal(result.purchases[0].valuation.capitalPln, "200.00");
  assert.equal(result.purchases[1].valuation.unavailableReason, "missing_cpi");
  assert.equal(result.purchases[1].valuation.interestPln, null);
});

test("GET distinguishes empty portfolio from database, schema and CPI failures", async () => {
  const handlers = createPurchaseHandlers({ origin, now: () => missingInstant });
  assert.deepEqual((await (await handlers.GET(request(database(), { method: "GET" }))).json()).purchases, []);
  for (const db of [database(null), { rpc: () => Promise.resolve({ data: null, error: { code: "broken" } }) }]) {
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
  assert.equal((await failedCpi.GET(request(database({ purchases: [basePurchase] }), { method: "GET" }))).status, 500);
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
    ...basePurchase,
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  }));
  const db = database({ purchases });
  const result = await getPurchases(db, purchaseCalculationContext(firstInstant));
  assert.deepEqual(
    result.purchases.map(({ id }) => id),
    purchases.map(({ id }) => id),
  );
  assert.equal(db.calls.length, 1);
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
      ),
    /provider failed/,
  );
  assert.equal(db.calls.length, 0);
});
