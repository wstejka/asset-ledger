import { seedLookup } from "./fixtures/bond-catalog.ts";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { URL } from "node:url";
import { test } from "vitest";
import { runReferenceCases } from "./fixtures/bond-reference-runner.ts";
import { calculatePurchase as calculateWithCatalog } from "../src/lib/bonds/calculate.ts";
import {
  addCalendarYears,
  calendarDaysBetween,
  isCalendarDate,
  selectValuationDate,
  shiftCalendarMonth,
} from "../src/lib/bonds/calendar.ts";
import { createInflationResolver, resolveInflation } from "../src/lib/bonds/inflation.ts";
import { MAX_QUANTITY, purchaseInputSchema as schemaWithCatalog, rateSchema } from "../src/lib/bonds/validation.ts";

const calculatePurchase = (purchase, date, resolver) => calculateWithCatalog(purchase, date, resolver, seedLookup);
const purchaseInputSchema = (date) => schemaWithCatalog(date, seedLookup);

const fixtures = JSON.parse(await readFile(new URL("../docs/reference/bond-calculation-cases.json", import.meta.url)));
const inflationHistory = JSON.parse(
  await readFile(new URL("../src/data/inflation-publications.json", import.meta.url)),
);
const actual = runReferenceCases(fixtures);
for (const [i, entry] of fixtures.cases.entries()) {
  test(`F-01 valuation: ${entry.id}`, () => {
    assert.equal(actual.cases[i].id, entry.id);
    for (const [key, expected] of Object.entries(entry.expected)) {
      assert.equal(actual.cases[i].result[key], expected, key);
    }
    if (entry.expected.status === "unavailable") {
      assert.equal(actual.cases[i].result.unavailableReason, "missing_cpi");
    }
  });
}
for (const [i, entry] of fixtures.dateSelectionCases.entries()) {
  test(`F-01 Warsaw date: ${entry.id}`, () => {
    assert.deepEqual(actual.dates[i], { id: entry.id, valuationDate: entry.expectedValuationDate });
    assert.equal(selectValuationDate(new Date(entry.instantUtc)), entry.expectedValuationDate);
  });
}

const purchase = {
  bondType: "EDO",
  issue: "EDO0234",
  purchaseDate: "2024-02-01",
  quantity: 1,
  firstYearRate: "6.80",
  margin: "1.25",
};
const schema = purchaseInputSchema("2026-11-20");

test("quantity respects PostgreSQL integer bounds and never accepts imprecise amounts", () => {
  for (const quantity of [1, MAX_QUANTITY]) assert.equal(schema.safeParse({ ...purchase, quantity }).success, true);
  for (const quantity of [0, -1, 1.5, MAX_QUANTITY + 1, Number.MAX_SAFE_INTEGER, NaN, Infinity, "1", null]) {
    assert.equal(schema.safeParse({ ...purchase, quantity }).success, false, String(quantity));
  }
  assert.equal(
    calculatePurchase({ ...purchase, quantity: MAX_QUANTITY }, "2024-02-01", () => null).capitalPln,
    "214748364700.00",
  );
});

test("rates normalize exact decimals and reject excess precision, signs, exponent and separators", () => {
  assert.equal(rateSchema.parse("0006.800000"), "6.8");
  assert.equal(rateSchema.parse("9999.999999"), "9999.999999");
  assert.equal(rateSchema.parse("0.000000"), "0");
  for (const rate of [
    "10000",
    "-1",
    "+1",
    "1e2",
    "1,25",
    "1,000.00",
    "1.0000000",
    "NaN",
    "Infinity",
    " 1",
    "1 ",
    "",
    ".5",
    "1.",
    1,
  ]) {
    for (const field of ["firstYearRate", "margin"]) {
      assert.equal(schema.safeParse({ ...purchase, [field]: rate }).success, false, `${field}: ${String(rate)}`);
    }
  }
});

test("strict issue, type, sale window, lower boundary and server-date validation", () => {
  for (const patch of [
    { issue: "EDO9999" },
    { bondType: "ROS" },
    { owner: "someone" },
    { purchaseDate: "2024-01-31" },
    { purchaseDate: "2024-03-01" },
    { purchaseDate: "2024-02-29" },
    { issue: "EDO1124", purchaseDate: "2014-11-14" },
    { purchaseDate: "2024-02-30" },
  ])
    assert.equal(schema.safeParse({ ...purchase, ...patch }).success, false, JSON.stringify(patch));
  assert.equal(purchaseInputSchema("2024-02-01").safeParse({ ...purchase, purchaseDate: "2024-02-02" }).success, false);
  assert.equal(schema.safeParse({ ...purchase, issue: "EDO1124", purchaseDate: "2014-11-15" }).success, true);
  assert.throws(() => calculatePurchase({ ...purchase, purchaseDate: "2024-02-29" }, "2025-02-28", () => null));
});

test("calendar rejects rollover dates and counts calendar days across DST and leap years", () => {
  for (const value of [
    "2024-02-30",
    "2023-02-29",
    "0000-01-01",
    "2024-13-01",
    "2024-00-01",
    "2024-1-01",
    "2024-01-00",
    "2024-01-01T00:00:00Z",
  ]) {
    assert.equal(isCalendarDate(value), false, value);
  }
  assert.equal(isCalendarDate("2024-02-29"), true);
  assert.equal(calendarDaysBetween("2024-03-30", "2024-04-01"), 2);
  assert.equal(calendarDaysBetween("2024-10-26", "2024-10-28"), 2);
  assert.equal(calendarDaysBetween("2024-02-01", "2025-02-01"), 366);
  assert.throws(() => addCalendarYears("2024-02-29", 1));
  assert.throws(() => selectValuationDate("not-an-instant"));
  assert.throws(() => selectValuationDate("2024-01-01T00:00:00"));
});

test("a=0 and first anniversary do not consult a CPI provider", () => {
  const unexpected = () => {
    throw new Error("unneeded CPI lookup");
  };
  assert.equal(calculatePurchase(purchase, "2024-02-01", unexpected).interestPln, "0.00");
  assert.equal(calculatePurchase(purchase, "2025-02-01", unexpected).interestPln, "6.80");
});

// F-01 covers February 1 itself. Its neighbors use 365/366 of year one and 1/365 of year two.
for (const [id, before, after] of [
  ["edo0234-first-anniversary", "6.78", "6.82"],
  ["ros0230-first-anniversary", "6.73", "6.77"],
  ["rod0236-first-anniversary", "7.03", "7.07"],
]) {
  const { bondType, issue, purchaseDate, quantity, firstYearRate, margin } = fixtures.cases.find(
    (entry) => entry.id === id,
  );
  const input = { bondType, issue, purchaseDate, quantity, firstYearRate, margin };

  for (const [date, interestPln] of [
    ["2025-01-31", before],
    ["2025-02-02", after],
  ]) {
    test(`${issue} on ${date} around the first anniversary`, () => {
      const lookups = [];
      const result = calculatePurchase(input, date, (start) => {
        const observation = resolveInflation(start);
        lookups.push(start);
        assert.equal(observation.dataMonth, "2024-12");
        assert.equal(observation.publicationDate, "2025-01-15");
        assert.equal(observation.index, "104.7");
        return observation;
      });

      assert.deepEqual(lookups, date === "2025-01-31" ? [] : ["2025-02-01"]);
      assert.deepEqual(result, { status: "available", capitalPln: "100.00", interestPln });
    });
  }
}

test("EDO0234 on 2025-02-02 accrues on capitalized interest with synthetic CPI", () => {
  // At 5.25%, one day on 106.80 PLN rounds to two cents, but on 100 PLN to just one.
  const result = calculatePurchase(purchase, "2025-02-02", () => ({
    id: "synthetic-104",
    dataMonth: "2024-12",
    publicationDate: "2025-01-15",
    index: "104.0",
    sourceId: "test",
  }));
  assert.deepEqual(result, { status: "available", capitalPln: "100.00", interestPln: "6.82" });
});

test("missing CPI differs from zero inflation and a provider failure", () => {
  const zero = () => ({
    id: "zero",
    dataMonth: "2024-12",
    publicationDate: "2025-01-15",
    index: "100.0",
    sourceId: "test",
  });
  assert.deepEqual(
    calculatePurchase(purchase, "2025-02-02", () => null),
    {
      status: "unavailable",
      capitalPln: "100.00",
      interestPln: null,
      unavailableReason: "missing_cpi",
    },
  );
  assert.equal(calculatePurchase(purchase, "2025-02-02", zero).interestPln, "6.80");
  assert.throws(
    () =>
      calculatePurchase(purchase, "2025-02-02", () => {
        throw new Error("provider failed");
      }),
    /provider failed/,
  );
  assert.equal(
    calculatePurchase({ ...purchase, firstYearRate: "0", margin: "0" }, "2026-02-01", zero).interestPln,
    "0.00",
  );
});

test("runtime manifest resolves original January publication, not the revised CSV", () => {
  assert.equal(resolveInflation("2025-03-01").index, "105.3");
  assert.equal(resolveInflation("2015-11-15").index, "99.2");
  assert.equal(
    calculatePurchase(
      {
        ...purchase,
        bondType: "ROD",
        issue: "ROD0336",
        purchaseDate: "2024-03-01",
        firstYearRate: "7.05",
        margin: "2",
      },
      "2025-06-09",
      resolveInflation,
    ).interestPln,
    "9.19",
  );
});

test("CPI history can grow without fixing the missing-period assertion to a calendar date", () => {
  const lastPeriod = inflationHistory.rateFixings
    .map(({ periodStartMonth }) => periodStartMonth)
    .sort()
    .at(-1);
  const nextPeriod = shiftCalendarMonth(lastPeriod, 1);
  const observation = {
    id: `test-growth-${nextPeriod}`,
    dataMonth: shiftCalendarMonth(nextPeriod, -2),
    publicationDate: `${shiftCalendarMonth(nextPeriod, -1)}-15`,
    index: "103.5",
    sourceId: "test-only-growth",
  };
  // Extend only an in-memory copy; this is not an acquired production publication.
  const before = createInflationResolver(inflationHistory);
  assert.equal(before(`${nextPeriod}-01`), null);
  const after = createInflationResolver({
    datasetVersion: "test-only-growth",
    observations: [...inflationHistory.observations, observation],
    rateFixings: [...inflationHistory.rateFixings, { periodStartMonth: nextPeriod, observationId: observation.id }],
  });
  assert.deepEqual(after(`${nextPeriod}-01`), observation);
  assert.equal(after(`${shiftCalendarMonth(nextPeriod, 1)}-01`), null);
  assert.deepEqual(after("2025-03-01"), before("2025-03-01"));
  assert.equal(before(`${nextPeriod}-01`), null);
});

test("CPI selection follows explicit ids and publication month rather than a data-month offset", () => {
  const original = {
    id: "original",
    dataMonth: "2024-11",
    publicationDate: "2025-01-15",
    index: "101",
    sourceId: "test",
  };
  const revised = { ...original, id: "revised", publicationDate: "2025-02-15", index: "199" };
  const dataset = {
    datasetVersion: "test",
    observations: [original, revised],
    rateFixings: [{ periodStartMonth: "2025-02", observationId: "original" }],
  };
  const resolve = createInflationResolver(dataset);
  assert.equal(resolve("2025-02-28").index, "101");
  assert.equal(resolve("2025-03-01"), null);
  assert.throws(() =>
    createInflationResolver({ ...dataset, rateFixings: [{ periodStartMonth: "2025-02", observationId: "unknown" }] }),
  );
  assert.throws(() =>
    createInflationResolver({ ...dataset, rateFixings: [{ periodStartMonth: "2025-02", observationId: "revised" }] }),
  );
  assert.throws(() => createInflationResolver({ ...dataset, observations: [original, original] }));
  assert.throws(() =>
    createInflationResolver({ ...dataset, rateFixings: [...dataset.rateFixings, ...dataset.rateFixings] }),
  );
});
