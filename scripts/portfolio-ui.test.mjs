import { seedCatalog, seedLookup } from "./fixtures/bond-catalog.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import {
  createPortfolioClock,
  createPortfolioReader,
  createPortfolioRefresher,
  draftFromPurchase,
  draftWithIssue,
  makeSubmission,
  reconcilePurchaseEdit,
  sendPurchase,
  sendPurchaseEdit,
  validatePurchaseDraft as validateWithCatalog,
} from "../src/lib/portfolio-client.ts";
import { formatPln, formatPortfolioDate } from "../src/lib/portfolio-format.ts";
import { portfolioJobStatus, summarizePortfolio } from "../src/lib/portfolio-summary.ts";
import { filterPurchasesByDate } from "../src/lib/purchase-date-filter.ts";

const { Response } = globalThis;
const validatePurchaseDraft = (draft, date) => validateWithCatalog(draft, date, seedLookup);

const beforeMidnight = "2026-11-20T22:59:59.800Z";
const afterMidnight = "2026-11-20T23:00:00.300Z";
const editId = "7199d20b-15ac-4d65-b2a0-da5c43d3d393";
const initialRevision = "cefbfd0c-1097-4c8a-b9be-ef373e8936d7";
const updatedRevision = "f9740ba6-0872-4078-8966-dadc96b2992d";

function list(valuationDate = "2026-11-20", serverInstantUtc = beforeMidnight) {
  return {
    valuationDate,
    serverInstantUtc,
    engineVersion: "test",
    datasetVersion: "test",
    catalog: seedCatalog,
    purchases: [],
  };
}

function valuedPurchase(
  quantity,
  interest,
  {
    id = `7199d20b-15ac-4d65-b2a0-${String(quantity).padStart(12, "0")}`,
    issue = "EDO1136",
    purchaseDate = "2026-11-20",
    revision = initialRevision,
  } = {},
) {
  return {
    id,
    revision,
    bondType: "EDO",
    issue,
    purchaseDate,
    quantity,
    firstYearRate: "6.5",
    margin: "1.25",
    createdAt: `${purchaseDate}T12:00:00.000Z`,
    valuation: {
      valuationDate: "2026-11-20",
      engineVersion: "test",
      datasetVersion: "test",
      capitalPln: `${BigInt(quantity) * 100n}.00`,
      ...interest,
    },
  };
}

function portfolioView(initial, request, now = () => 123) {
  let state = {
    list: initial,
    today: initial.valuationDate,
    error: null,
    refreshing: false,
    awaitingSavedPurchase: false,
  };
  const reader = createPortfolioReader(initial, request, now);
  const clock = createPortfolioClock(initial.serverInstantUtc, now(), now);
  const refresh = createPortfolioRefresher(reader, clock, (change) => {
    state = change(state);
  });
  return {
    get state() {
      return state;
    },
    refresh,
  };
}

test("catalog issue defaults stay editable, preserve an existing draft and clear for a manual issue", () => {
  const existing = {
    issue: "EDO1136",
    purchaseDate: "2026-11-20",
    quantity: "1",
    firstYearRate: "6,51",
    margin: "1,02",
  };
  const published = { ...seedLookup.get("EDO1136"), firstYearRate: "5.35", margin: "0" };
  assert.deepEqual(draftWithIssue(existing, "edo1136", published), {
    ...existing,
    issue: "edo1136",
    firstYearRate: "5,35",
    margin: "0",
  });
  assert.deepEqual(draftWithIssue(existing, "EDO1136"), existing);
  assert.deepEqual(draftWithIssue(existing, "EDO0234", seedLookup.get("EDO0234")), {
    ...existing,
    issue: "EDO0234",
    firstYearRate: "",
    margin: "",
  });
});

function available(interestPln) {
  return { status: "available", interestPln };
}

function unavailable(unavailableReason) {
  return { status: "unavailable", interestPln: null, unavailableReason };
}

const draft = {
  issue: "edo1136",
  purchaseDate: "2026-11-20",
  quantity: "2",
  firstYearRate: "6,500",
  margin: "1.25",
};

test("PLN formatting preserves grosze above the safe-integer range, and dates keep their calendar day", () => {
  assert.equal(formatPln("0.00"), "0,00\u00a0PLN");
  assert.equal(formatPln("1000.01"), "1\u00a0000,01\u00a0PLN");
  assert.equal(
    formatPln("90071992547409931234.09"),
    "90\u00a0071\u00a0992\u00a0547\u00a0409\u00a0931\u00a0234,09\u00a0PLN",
  );
  assert.equal(formatPortfolioDate("2026-11-20"), "20.11.2026");
});

test("an empty portfolio has two zero amounts and the list's Warsaw date", () => {
  assert.deepEqual(summarizePortfolio(list("2026-11-21", afterMidnight)), {
    valuationDate: "2026-11-21",
    capitalPln: "0.00",
    interestPln: "0.00",
    unavailableInterestCount: 0,
  });
});

test("a portfolio with known zero interest has no unavailable valuations", () => {
  assert.deepEqual(summarizePortfolio({ ...list(), purchases: [valuedPurchase(1, available("0.00"))] }), {
    valuationDate: "2026-11-20",
    capitalPln: "100.00",
    interestPln: "0.00",
    unavailableInterestCount: 0,
  });
});

test("a partial summary includes matured interest and all capital", () => {
  const purchases = [
    valuedPurchase(1, available("0.00")),
    valuedPurchase(2, available("12.34"), { issue: "EDO1124", purchaseDate: "2014-11-20" }),
    valuedPurchase(3, unavailable("missing_cpi"), { issue: "EDO1124", purchaseDate: "2014-11-20" }),
  ];
  assert.deepEqual(summarizePortfolio({ ...list(), purchases }), {
    valuationDate: "2026-11-20",
    capitalPln: "600.00",
    interestPln: "12.34",
    unavailableInterestCount: 1,
  });
});

test("a known zero remains available when another purchase lacks interest", () => {
  const purchases = [valuedPurchase(1, available("0.00")), valuedPurchase(2, unavailable("invalid_purchase_data"))];
  assert.deepEqual(summarizePortfolio({ ...list(), purchases }), {
    valuationDate: "2026-11-20",
    capitalPln: "300.00",
    interestPln: "0.00",
    unavailableInterestCount: 1,
  });
});

test("a nonempty portfolio with no available interest still has total capital", () => {
  const purchases = [
    valuedPurchase(1, unavailable("missing_cpi"), { issue: "EDO1124", purchaseDate: "2014-11-20" }),
    valuedPurchase(2, unavailable("invalid_purchase_data")),
  ];
  assert.deepEqual(summarizePortfolio({ ...list(), purchases }), {
    valuationDate: "2026-11-20",
    capitalPln: "300.00",
    interestPln: null,
    unavailableInterestCount: 2,
  });
});

test("portfolio totals preserve exact grosze when the sum exceeds Number's safe integer range", () => {
  const purchases = [
    valuedPurchase(1_000_000_000, available("45035996273704.96"), { issue: "EDO1124", purchaseDate: "2014-11-20" }),
    valuedPurchase(2_000_000_000, available("45035996273704.97"), { issue: "EDO1124", purchaseDate: "2014-11-20" }),
  ];
  assert.deepEqual(summarizePortfolio({ ...list(), purchases }), {
    valuationDate: "2026-11-20",
    capitalPln: "300000000000.00",
    interestPln: "90071992547409.93",
    unavailableInterestCount: 0,
  });
});

test("purchase date filtering keeps inclusive boundaries, ties, and the server order", () => {
  const before = valuedPurchase(1, available("12.34"), { purchaseDate: "2024-06-09" });
  const first = valuedPurchase(2, unavailable("missing_cpi"), { purchaseDate: "2024-06-10" });
  const last = valuedPurchase(3, available("0.00"), { purchaseDate: "2024-06-15" });
  const sameDay = valuedPurchase(4, available("1.23"), { purchaseDate: "2024-06-15" });
  const after = valuedPurchase(5, available("0.00"), { purchaseDate: "2024-06-16" });
  const purchases = [after, sameDay, last, first, before];
  const original = globalThis.structuredClone(purchases);

  assert.equal(filterPurchasesByDate(purchases).purchases, purchases);
  assert.deepEqual(filterPurchasesByDate(purchases, "2024-06-10", "2024-06-15").purchases, [sameDay, last, first]);
  assert.deepEqual(filterPurchasesByDate(purchases, "2024-06-15", "2024-06-15").purchases, [sameDay, last]);
  assert.deepEqual(filterPurchasesByDate(purchases, "", "2024-06-10").purchases, [first, before]);
  assert.deepEqual(filterPurchasesByDate(purchases, "2024-06-10").purchases, [after, sameDay, last, first]);
  assert.deepEqual(purchases, original);
});

test("purchase date filtering distinguishes invalid bounds and ranges from a valid empty result", () => {
  const purchases = [valuedPurchase(1, available("0.00"), { purchaseDate: "2024-06-15" })];

  assert.deepEqual(filterPurchasesByDate(purchases, "2024-06-16", "2024-06-17"), { purchases: [] });
  assert.deepEqual(filterPurchasesByDate([], "2024-06-15"), { purchases: [] });
  assert.deepEqual(filterPurchasesByDate(purchases, "2024-02-30"), { error: "from" });
  assert.deepEqual(filterPurchasesByDate(purchases, "", "15.06.2024"), { error: "to" });
  assert.deepEqual(filterPurchasesByDate(purchases, "", null), { error: "to" });
  assert.deepEqual(filterPurchasesByDate(purchases, "2024-06-16", "2024-06-15"), { error: "range" });
});

test("the active purchase date range applies to the accepted refresh while the summary uses all purchases", async () => {
  const original = valuedPurchase(1, available("12.34"), { id: editId, purchaseDate: "2024-06-15" });
  const hidden = valuedPurchase(2, unavailable("missing_cpi"), { purchaseDate: "2024-06-20" });
  const edited = { ...original, purchaseDate: "2024-06-16", revision: updatedRevision };
  const initial = { ...list(), purchases: [hidden, original] };
  const fresh = { ...list(), purchases: [hidden, edited] };
  const view = portfolioView(initial, async () => Response.json(fresh));

  assert.deepEqual(filterPurchasesByDate(view.state.list.purchases, "", "2024-06-15").purchases, [original]);
  assert.deepEqual(await view.refresh("after-save"), fresh);
  assert.deepEqual(filterPurchasesByDate(view.state.list.purchases, "", "2024-06-15").purchases, []);
  assert.deepEqual(filterPurchasesByDate(view.state.list.purchases).purchases, fresh.purchases);
  assert.deepEqual(summarizePortfolio(view.state.list), {
    valuationDate: "2026-11-20",
    capitalPln: "300.00",
    interestPln: "12.34",
    unavailableInterestCount: 1,
  });
});

test("purchase draft derives the type, normalizes both decimal separators, and preserves the original fields", () => {
  assert.deepEqual(validatePurchaseDraft(draft, "2026-11-20"), {
    input: { bondType: "EDO", ...draft, issue: "EDO1136", quantity: 2, firstYearRate: "6.5" },
    errors: null,
  });
  assert.equal(draft.firstYearRate, "6,500");
});

test("purchase draft identifies errors in the fields the user can edit", () => {
  const result = validatePurchaseDraft(
    { ...draft, issue: "XYZ9999", quantity: "2e1", margin: "1,234.56" },
    "2026-11-20",
  );
  assert.equal(result.input, null);
  assert.deepEqual(Object.keys(result.errors).sort(), ["issue", "margin", "quantity"]);
  assert.ok(validatePurchaseDraft({ ...draft, purchaseDate: "2026-10-31" }, "2026-11-20").errors.purchaseDate);
  assert.ok(validatePurchaseDraft({ ...draft, purchaseDate: "2026-11-21" }, "2026-11-20").errors.purchaseDate);
});

test("an edit prefills persisted fields without rounding or changing the saved input", () => {
  const purchase = { ...valuedPurchase(2, available("0.00")), firstYearRate: "6.500000", margin: "1.250001" };
  const prefilled = draftFromPurchase(purchase);
  assert.deepEqual(prefilled, {
    issue: "EDO1136",
    purchaseDate: "2026-11-20",
    quantity: "2",
    firstYearRate: "6.500000",
    margin: "1.250001",
  });
  assert.equal(validatePurchaseDraft(prefilled, "2026-11-20").input.firstYearRate, "6.5");
  prefilled.quantity = "3";
  assert.equal(purchase.quantity, 2);
});

test("the synchronized clock ignores the initial client wall time and crosses Warsaw midnight during sleep", () => {
  let clientTime = Date.parse("2000-01-01T00:00:00Z"); // Deliberately unrelated to server time.
  const clock = createPortfolioClock(beforeMidnight, clientTime, () => clientTime);
  assert.equal(clock.today(), "2026-11-20");
  clientTime += 199;
  assert.equal(clock.today(), "2026-11-20");
  clientTime += 1;
  assert.equal(clock.today(), "2026-11-21");
  clientTime += 12 * 60 * 60 * 1000;
  assert.equal(clock.today(), "2026-11-21");
  clock.sync("2026-11-21T22:59:59.950Z", clientTime - 75);
  assert.equal(clock.today(), "2026-11-22");
});

test("a refresh that fails or returns an older date cannot replace the previous valuation", async () => {
  const old = list();
  const fresh = list("2026-11-21", afterMidnight);
  const replies = [new Response("failure", { status: 500 }), Response.json(old), Response.json(fresh)];
  const reader = createPortfolioReader(
    list("2026-11-21", "2026-11-20T23:00:00.000Z"),
    async () => replies.shift(),
    () => 10,
  );
  assert.deepEqual(await reader.read(), { error: "read" });
  assert.deepEqual(await reader.read(), { error: "read" });
  assert.deepEqual(await reader.read(), { list: fresh, startedAt: 10 });
});

test("a post-save refresh replaces the in-flight read and ignores its late response even if fetch ignores abort", async () => {
  const requests = [];
  const reader = createPortfolioReader(
    null,
    (path, options) => new Promise((resolve) => requests.push({ path, options, resolve })),
    () => 123,
  );
  const older = reader.read();
  assert.equal(await reader.read(), null);
  const newer = reader.read("after-save");
  assert.equal(requests.length, 2);
  assert.equal(requests[0].options.signal.aborted, true);
  assert.equal(requests[1].path, "/api/purchases");
  assert.equal(requests[1].options.cache, "no-store");

  const fresh = { ...list(), purchases: [valuedPurchase(2, available("12.34"))] };
  requests[1].resolve(Response.json(fresh));
  assert.deepEqual(await newer, { list: fresh, startedAt: 123 });
  const overwritten = { ...fresh, purchases: [valuedPurchase(1, available("0.00"))] };
  requests[0].resolve(Response.json(overwritten));
  assert.equal(await older, null);
});

test("a failed post-edit refresh retains the old amounts until both list and summary can update", async () => {
  const firstPurchase = valuedPurchase(2, available("2.00"), { id: editId });
  const savedPurchase = valuedPurchase(3, available("3.00"), { id: editId, revision: updatedRevision });
  const otherPurchase = valuedPurchase(1, available("2.00"));
  const initial = { ...list(), purchases: [firstPurchase, otherPurchase] };
  const outdated = { ...initial, serverInstantUtc: "2026-11-20T22:59:59.700Z" };
  const fresh = { ...initial, purchases: [savedPurchase, otherPurchase] };
  const replies = [new Response(null, { status: 500 }), Response.json(outdated), Response.json(fresh)];
  const view = portfolioView(initial, async () => replies.shift());

  assert.equal(await view.refresh("after-save"), null);
  assert.equal(view.state.error, "read");
  assert.equal(view.state.awaitingSavedPurchase, true);
  assert.equal(view.state.list, initial);
  assert.equal(summarizePortfolio(view.state.list).interestPln, "4.00");
  assert.equal(await view.refresh(), null);
  assert.equal(view.state.awaitingSavedPurchase, true);

  const accepted = await view.refresh();
  assert.equal(accepted, view.state.list);
  assert.deepEqual(accepted.purchases, [savedPurchase, otherPurchase]);
  assert.deepEqual(summarizePortfolio(accepted), {
    valuationDate: initial.valuationDate,
    capitalPln: "400.00",
    interestPln: "5.00",
    unavailableInterestCount: 0,
  });
  assert.equal(view.state.awaitingSavedPurchase, false);
});

test("the next confirmed purchase keeps its pending status when an earlier post-save read is cancelled", async () => {
  const requests = [];
  const view = portfolioView(
    list(),
    (_path, options) => new Promise((resolve) => requests.push({ signal: options.signal, resolve })),
  );

  const first = view.refresh("after-save");
  const second = view.refresh("after-save");
  assert.equal(requests[0].signal.aborted, true);
  requests[0].resolve(Response.json({ ...list(), purchases: [valuedPurchase(1, available("0.00"))] }));
  assert.equal(await first, null);
  assert.equal(view.state.awaitingSavedPurchase, true);

  const fresh = { ...list(), purchases: [valuedPurchase(1, available("0.00")), valuedPurchase(2, available("12.34"))] };
  requests[1].resolve(Response.json(fresh));
  assert.deepEqual(await second, fresh);
  assert.equal(view.state.awaitingSavedPurchase, false);
});

test("a malformed GET cannot replace the visible list or resolve an uncertain edit", async () => {
  const original = valuedPurchase(2, available("2.00"), { id: editId });
  const initial = { ...list(), purchases: [original] };
  const corrected = valuedPurchase(3, available("3.00"), { id: editId, revision: updatedRevision });
  const legacy = valuedPurchase(1, unavailable("invalid_purchase_data"), {
    issue: "EDO9999",
    purchaseDate: "2022-07-01",
  });
  const { input } = validatePurchaseDraft({ ...draft, quantity: "3" }, initial.valuationDate);
  assert.ok(input);
  const attempt = { ...input, expectedRevision: initialRevision };
  const { interestPln: _interestPln, ...missingInterest } = legacy.valuation;
  const refreshed = { ...initial, purchases: [corrected, legacy] };
  const replies = [
    { ...initial, purchases: [{ revision: updatedRevision }] },
    { ...refreshed, purchases: [corrected, { ...legacy, valuation: missingInterest }] },
    refreshed,
  ];
  const view = portfolioView(initial, async () => Response.json(replies.shift()));

  for (const mode of ["after-save", "replace"]) {
    const accepted = await view.refresh(mode);
    assert.equal(accepted, null);
    assert.equal(view.state.list, initial);
    assert.equal(view.state.error, "read");
    assert.equal(view.state.awaitingSavedPurchase, true);
    assert.equal(reconcilePurchaseEdit(editId, attempt, accepted, "uncertain").status, "read_failed");
  }

  const accepted = await view.refresh("replace");
  assert.deepEqual(accepted, refreshed);
  assert.equal(view.state.list, accepted);
  assert.equal(view.state.awaitingSavedPurchase, false);
  assert.equal(reconcilePurchaseEdit(editId, attempt, accepted, "uncertain").status, "matches");
});

test("a replacement read returns exactly the accepted list after Warsaw midnight, despite a late earlier response", async () => {
  let clientTime = 1_000;
  const requests = [];
  const view = portfolioView(
    list(),
    (_path, options) => new Promise((resolve) => requests.push({ signal: options.signal, resolve })),
    () => clientTime,
  );
  const earlier = view.refresh();
  const replacement = view.refresh("replace");
  assert.equal(requests[0].signal.aborted, true);
  const beforeDayChange = { ...list(), purchases: [valuedPurchase(3, available("3.00"), { id: editId })] };
  clientTime += 500;
  requests[1].resolve(Response.json(beforeDayChange));
  await setImmediate();
  assert.equal(requests.length, 3);
  assert.equal(view.state.today, "2026-11-21");
  requests[0].resolve(Response.json(list()));
  assert.equal(await earlier, null);
  const nextDay = {
    ...list("2026-11-21", afterMidnight),
    purchases: [valuedPurchase(4, available("4.00"), { id: editId, revision: updatedRevision })],
  };
  requests[2].resolve(Response.json(nextDay));
  const accepted = await replacement;
  assert.equal(accepted, view.state.list);
  assert.deepEqual(accepted, nextDay);
});

test("read distinguishes expired sessions, invalid responses, and an empty successful list", async () => {
  const replies = [
    new Response(null, { status: 401 }),
    new Response("<html></html>"),
    Response.json({ ...list(), purchases: [{ id: editId }] }),
    Response.json(list()),
  ];
  const reader = createPortfolioReader(
    null,
    async () => replies.shift(),
    () => 0,
  );
  assert.deepEqual(await reader.read(), { error: "session" });
  assert.deepEqual(await reader.read(), { error: "read" });
  assert.deepEqual(await reader.read(), { error: "read" });
  assert.deepEqual(await reader.read(), { list: list(), startedAt: 0 });
});

test("a 401 during edit review clears the portfolio and stops later reads", async () => {
  let requests = 0;
  const view = portfolioView(list(), async () => {
    requests++;
    return new Response(null, { status: 401 });
  });
  assert.equal(await view.refresh("replace"), null);
  assert.equal(view.state.list, null);
  assert.equal(view.state.error, "session");
  assert.equal(await view.refresh(), null);
  assert.equal(requests, 1);
});

test("edit reconciliation distinguishes conflicts, normalized matches, newer edits, missing rows and failed reads", () => {
  const attempt = {
    ...validatePurchaseDraft({ ...draft, quantity: "3" }, "2026-11-20").input,
    expectedRevision: initialRevision,
  };
  const matchingPurchase = {
    ...valuedPurchase(3, available("3.00"), { id: editId, revision: updatedRevision }),
    firstYearRate: "6.500000",
    margin: "1.250000",
  };
  const matchingList = { ...list(), purchases: [matchingPurchase] };
  assert.deepEqual(reconcilePurchaseEdit(editId, attempt, matchingList, "uncertain"), { status: "matches" });
  assert.deepEqual(reconcilePurchaseEdit(editId, attempt, matchingList, "conflict"), {
    status: "review",
    current: matchingPurchase,
  });

  const newerPurchase = { ...matchingPurchase, quantity: 4 };
  const afterNewerSave = { ...list(), purchases: [newerPurchase] };
  assert.deepEqual(reconcilePurchaseEdit(editId, attempt, afterNewerSave, "uncertain"), {
    status: "review",
    current: newerPurchase,
  });
  assert.equal(attempt.quantity, 3);
  assert.equal(attempt.expectedRevision, initialRevision);

  const otherRow = valuedPurchase(8, available("8.00"));
  assert.deepEqual(reconcilePurchaseEdit(editId, attempt, { ...list(), purchases: [otherRow] }, "conflict"), {
    status: "missing",
  });
  assert.deepEqual(reconcilePurchaseEdit(editId, attempt, null, "uncertain"), { status: "read_failed" });
});

test("transport loss, replay confirmation, and a deliberate new submission use the intended IDs and bodies", async () => {
  const { input } = validatePurchaseDraft(draft, "2026-11-20");
  const attempt = makeSubmission(input, () => "first-key");
  const bodies = [];
  const request = async (_url, options) => {
    bodies.push(options.body);
    if (bodies.length === 1) throw new Error("response lost");
    return Response.json({ created: false, purchase: { id: "purchase-id" } });
  };
  assert.deepEqual(await sendPurchase(attempt, request), { status: "uncertain" });
  assert.deepEqual(await sendPurchase(attempt, request), { status: "saved" });
  assert.deepEqual(bodies, [JSON.stringify(attempt), JSON.stringify(attempt)]);
  assert.equal(makeSubmission({ ...input, quantity: 3 }, () => "next-key").submissionId, "next-key");
});

test("write never reports a malformed success or server failure as confirmed, and returns field errors", async () => {
  const { input } = validatePurchaseDraft(draft, "2026-11-20");
  const attempt = makeSubmission(input, () => "first-key");
  for (const response of [
    new Response("<html></html>"),
    Response.json({}, { status: 201 }),
    new Response(null, { status: 500 }),
  ]) {
    assert.deepEqual(await sendPurchase(attempt, async () => response), { status: "uncertain" });
  }
  assert.deepEqual(await sendPurchase(attempt, async () => new Response(null, { status: 401 })), { status: "session" });
  const fieldErrors = { purchaseDate: ["Data poza okresem sprzedaży emisji."] };
  const rejected = Response.json({ error: "invalid_purchase", fieldErrors }, { status: 400 });
  assert.deepEqual(await sendPurchase(attempt, async () => rejected), {
    status: "rejected",
    message: "Popraw dane zakupu.",
    fieldErrors,
  });
});

test("PATCH sends the frozen revision and complete normalized fields, and checks the receipt id", async () => {
  const { input } = validatePurchaseDraft(draft, "2026-11-20");
  const attempt = { ...input, expectedRevision: initialRevision };
  const result = await sendPurchaseEdit(editId, attempt, async (path, options) => {
    assert.equal(path, `/api/purchases/${editId}`);
    assert.equal(options.method, "PATCH");
    assert.equal(options.headers["Content-Type"], "application/json");
    assert.deepEqual(JSON.parse(options.body), attempt);
    return Response.json({ purchaseId: editId, revision: updatedRevision });
  });
  assert.deepEqual(result, { status: "saved" });

  for (const receipt of [{ purchaseId: "another-id", revision: updatedRevision }, { purchaseId: editId }]) {
    assert.deepEqual(await sendPurchaseEdit(editId, attempt, async () => Response.json(receipt)), {
      status: "uncertain",
    });
  }
});

test("PATCH exposes conflict, missing, expired session, rejected fields and uncertain write separately", async () => {
  const attempt = {
    ...validatePurchaseDraft(draft, "2026-11-20").input,
    expectedRevision: initialRevision,
  };
  for (const [status, result] of [
    [409, "conflict"],
    [404, "missing"],
    [401, "session"],
    [500, "uncertain"],
  ]) {
    assert.deepEqual(await sendPurchaseEdit(editId, attempt, async () => new Response(null, { status })), {
      status: result,
    });
  }
  const fieldErrors = { quantity: ["Popraw liczbę sztuk."] };
  const rejected = Response.json({ error: "invalid_purchase", fieldErrors }, { status: 400 });
  assert.deepEqual(await sendPurchaseEdit(editId, attempt, async () => rejected), {
    status: "rejected",
    message: "Popraw dane zakupu.",
    fieldErrors,
  });
  assert.deepEqual(
    await sendPurchaseEdit(editId, attempt, async () => {
      throw new Error("lost response");
    }),
    { status: "uncertain" },
  );
});

test("daily batch indicators distinguish the Warsaw deadline, missing runs and stale CPI", () => {
  const base = {
    valuationDate: "2026-11-21",
    serverInstantUtc: "2026-11-20T23:10:00Z",
    cpiStatus: { lastSourceCheckAt: "2026-11-20T03:00:00Z", latestRun: null },
  };
  assert.equal(portfolioJobStatus(base).outcome, "pending");
  assert.equal(portfolioJobStatus(base).sourceStale, false);
  const overdue = { ...base, serverInstantUtc: "2026-11-21T04:30:00Z" };
  assert.equal(portfolioJobStatus(overdue).outcome, "missed");
  assert.equal(portfolioJobStatus(overdue).sourceStale, true);
  for (const [status, expected] of [
    ["running", "overdue"],
    ["failed", "failed"],
    ["completed", "completed"],
  ]) {
    assert.equal(
      portfolioJobStatus({
        ...overdue,
        cpiStatus: {
          ...base.cpiStatus,
          latestRun: { valuationDate: base.valuationDate, status, finishedAt: null },
        },
      }).outcome,
      expected,
    );
  }
});

test("CPI source confirmation expires at 24 h even when today's run completed", () => {
  const cpiStatus = {
    lastSourceCheckAt: "2026-11-20T05:00:00Z",
    latestRun: { valuationDate: "2026-11-21", status: "completed", finishedAt: "2026-11-21T02:00:00Z" },
  };
  for (const [serverInstantUtc, stale] of [
    ["2026-11-21T04:59:59.999Z", false],
    ["2026-11-21T05:00:00.000Z", true],
  ]) {
    const status = portfolioJobStatus({ valuationDate: "2026-11-21", serverInstantUtc, cpiStatus });
    assert.equal(status.outcome, "completed");
    assert.equal(status.sourceStale, stale);
  }
});
