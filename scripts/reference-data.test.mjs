import test from "node:test";
import { Buffer } from "node:buffer";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { buildBondIssues } from "./build-bond-issues.mjs";
import {
  parsePublication,
  preservePublishedObservations,
  datasetVersion,
  sha256,
  releaseLinks,
  addMonths,
} from "./inflation-source.mjs";
import { validateInflationHistory } from "./validate-inflation-history.mjs";
import { parseCsvComparison } from "./prepare-inflation-history.mjs";

const realHistory = JSON.parse(
  readFileSync(new URL("../src/data/inflation-publications.json", import.meta.url), "utf8"),
);
const registry = readFileSync(new URL("../docs/reference/bond-calculation-rules.md", import.meta.url), "utf8");
const asOf = realHistory.preparedForDate;

function source(title, body, date = "15.10.2015") {
  const bytes = Buffer.from(
    `<title>Unrelated portal shell</title><h2 class="title">${title}</h2><section class="gray-box block-content"><div class="date right">${date}</div>${body}<div class="clear-all"></div><a id="archive"></a>`,
  );
  return {
    bytes,
    metadata: {
      url: "https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-we-wrzesniu-2015-r-,2,46.html",
      sha256: sha256(bytes),
      retrievedAt: "2026-11-20T07:00:00Z",
    },
  };
}
function parsed(fixture) {
  return parsePublication(fixture.bytes, fixture.metadata);
}
function mutated(change) {
  const copy = globalThis.structuredClone(realHistory);
  change(copy);
  copy.datasetVersion = datasetVersion(copy.observations, copy.rateFixings);
  return copy;
}

const title = "Wskaźniki cen towarów i usług konsumpcyjnych we wrześniu 2015 r.";
const table = `<table><tr><th rowspan="2">Wyszczególnienie</th><th colspan="3">IX 2015</th></tr><tr><th>XII 2014=100</th><th>IX 2014= =100</th><th>VIII 2015=100</th></tr><tr><td>O G Ó Ł E M ...</td><td>99,6</td><td>99,2</td><td>99,7</td></tr></table>`;

test("catalog preserves the verified sale window and cache-only exception", () => {
  const catalog = buildBondIssues(registry);
  assert.equal(catalog.issues.length, 389);
  assert.equal(catalog.issues.find((issue) => issue.issue === "EDO1124").saleStart, "2014-11-01");
  assert.equal(catalog.issues.find((issue) => issue.issue === "EDO0226").saleEnd, "2016-02-28");
  assert.equal(catalog.issues.find((issue) => issue.issue === "EDO1125").sourceLimitations[0].kind, "cached-text-only");
  assert.equal(catalog.issues.find((issue) => issue.issue === "EDO0728").sourceIds.length, 2);
});

test("catalog reads named columns rather than fixed table positions", () => {
  const start = registry.indexOf("| issue");
  const end = registry.indexOf("\n\n", start);
  const table = registry
    .slice(start, end)
    .split("\n")
    .map((line) => {
      const cells = line.split("|").slice(1, -1);
      return "|" + [cells[4], cells[2], cells[0], cells[3], cells[1]].join("|") + "|";
    })
    .join("\n");
  assert.deepEqual(buildBondIssues(registry.slice(0, start) + table + registry.slice(end)), buildBondIssues(registry));
});

test("source parser selects exact YoY total column, not previous-month or December index", () => {
  const observation = parsed(source(title, table));
  assert.equal(observation.index, "99.2");
  assert.equal(observation.publicationDate, "2015-10-15");
  assert.equal(observation.evidence.header, "IX 2014=100");
});

test("source parser rejects MoM-only tables and wrong consumer release", () => {
  assert.throws(() => parsed(source(title, table.replace("IX 2014= =100", "IX 2013=100"))), /year-on-year narrative/);
  assert.throws(() => parsed(source("Komunikat w sprawie wskaźnika cen", table)), /standard consumer-price release/);
});

test("narrative YoY conversion ignores the separate monthly change and goods/services breakdown", () => {
  const fixture = source(
    "Wskaźniki cen towarów i usług konsumpcyjnych w październiku 2026 r.",
    "<p>Ceny towarów i usług konsumpcyjnych w październiku 2026 r. wzrosły o 3,5% w porównaniu z analogicznym miesiącem ub. roku (przy wzroście cen usług o 4,9% i towarów o 2,9%). W stosunku do poprzedniego miesiąca ceny towarów i usług spadły o 0,4%.</p>",
    "13.11.2026",
  );
  assert.equal(parsed(fixture).index, "103.5");
  assert.equal(parsed(fixture).evidence.reportedChangePct, "3.5");
});

test("ambiguous overall narrative is rejected rather than choosing a familiar percentage", () => {
  const body =
    "<p>Ceny towarów i usług konsumpcyjnych wzrosły o 3,5% i spadły o 1,0% w porównaniu z analogicznym miesiącem ub. roku.</p>";
  assert.throws(() => parsed(source(title, body)), /Ambiguous/);
});

test("source parser rejects corrupted cached bytes", () => {
  const fixture = source(title, table);
  fixture.bytes = Buffer.from("corrupted");
  assert.throws(() => parsed(fixture), /SHA-256/);
});

test("archive discovery excludes contrast links and deduplicates archive fragments", () => {
  const url = realHistory.observations[0].url;
  assert.deepEqual(
    releaseLinks(`<a href="${url}?contrast=default">x</a><a href="${url}#archive">x</a><a href="${url}">x</a>`, url),
    [url],
  );
});

function assertManifestCoverage(history) {
  const lastMonth = history.observations
    .map(({ dataMonth }) => dataMonth)
    .sort()
    .at(-1);
  const [year, month] = lastMonth.split("-").map(Number);
  const expectedMonths = (year - 2015) * 12 + month - 9 + 1;
  assert.deepEqual(validateInflationHistory(history, history.preparedForDate), {
    observations: expectedMonths,
    rateFixings: expectedMonths,
    dataFrom: "2015-09",
    dataThrough: lastMonth,
    requiredThrough: addMonths(history.preparedForDate.slice(0, 7), -2),
  });
  const firstMissingPeriod = addMonths(lastMonth, 3);
  assert.throws(
    () => validateInflationHistory(history, `${firstMissingPeriod}-01`),
    new RegExp(`Missing publication for period starting ${firstMissingPeriod}`),
  );
}

test("complete manifest covers required periods and the latest discovered release", () => {
  assertManifestCoverage(realHistory);
});

test("manifest coverage assertions accept a later publication without changing test expectations", () => {
  // Hypothetical extension in memory only: no invented release is saved as reference data.
  const extended = mutated((data) => {
    const last = [...data.observations].sort((a, b) => a.dataMonth.localeCompare(b.dataMonth)).at(-1);
    const dataMonth = addMonths(last.dataMonth, 1);
    const publicationDate = `${addMonths(dataMonth, 1)}-15`;
    const observation = {
      ...last,
      id: `gus-cpi-${dataMonth}-published-${publicationDate}`,
      dataMonth,
      publicationDate,
      sourceId: `gus-standard-cpi-${dataMonth}`,
      url: `https://stat.gov.pl/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-test-${dataMonth},2,999999.html`,
      index: "103.5",
      retrievedAt: `${publicationDate}T12:00:00Z`,
      evidence: { kind: "narrative-yoy", direction: "increase", reportedChangePct: "3.5" },
    };
    data.observations.push(observation);
    data.rateFixings.push({
      periodStartMonth: addMonths(dataMonth, 2),
      observationId: observation.id,
      basis: "standard-monthly-release-in-preceding-calendar-month",
    });
    data.preparedForDate = publicationDate;
    data.discovery.latestReleaseUrl = observation.url;
  });
  assertManifestCoverage(extended);
  assert.equal(extended.observations.length, realHistory.observations.length + 1);
  assert.throws(
    () => validateInflationHistory(extended, `${extended.preparedForDate.slice(0, 7)}-14`),
    /Invalid preparation date/,
  );
});

test("missing month and duplicate/conflicting vintage fail even with a recalculated dataset hash", () => {
  assert.throws(
    () =>
      validateInflationHistory(
        mutated((data) => {
          data.observations.splice(12, 1);
        }),
        asOf,
      ),
    /Missing CPI month/,
  );
  assert.throws(
    () =>
      validateInflationHistory(
        mutated((data) => {
          data.observations.push(globalThis.structuredClone(data.observations[0]));
        }),
        asOf,
      ),
    /duplicate\/conflicting vintage/,
  );
});

test("synthetic values and wrong table header are rejected as production evidence", () => {
  assert.throws(
    () =>
      validateInflationHistory(
        mutated((data) => {
          data.observations[0].synthetic = true;
        }),
        asOf,
      ),
    /synthetic/,
  );
  assert.throws(
    () =>
      validateInflationHistory(
        mutated((data) => {
          data.observations[0].evidence.header = "VIII 2014=100";
        }),
        asOf,
      ),
    /total-row YoY/,
  );
});

test("wrong fixing month and absent latest release fail closed", () => {
  assert.throws(
    () =>
      validateInflationHistory(
        mutated((data) => {
          data.rateFixings[0].periodStartMonth = "2015-10";
        }),
        asOf,
      ),
    /Wrong publication-to-period mapping/,
  );
  assert.throws(
    () =>
      validateInflationHistory(
        mutated((data) => {
          data.observations.pop();
          data.rateFixings.pop();
        }),
        asOf,
      ),
    /Latest discovered publication/,
  );
});

test("original January vintages remain exact, including preliminary years predating D8 examples", () => {
  const expected = {
    "2016-01": "99.3",
    "2017-01": "101.8",
    "2018-01": "101.9",
    "2019-01": "100.9",
    "2020-01": "104.4",
    "2021-01": "102.7",
    "2022-01": "109.2",
    "2023-01": "117.2",
    "2024-01": "103.9",
    "2025-01": "105.3",
    "2026-01": "102.2",
  };
  for (const [month, index] of Object.entries(expected))
    assert.equal(realHistory.observations.find((observation) => observation.dataMonth === month).index, index, month);
});

test("reimport never rewrites an accepted publication or silently changes its vintage", () => {
  const original = realHistory.observations.find((observation) => observation.dataMonth === "2025-01");
  const laterMarkup = { ...original, sha256: "a".repeat(64), retrievedAt: "2026-11-21T00:00:00Z" };
  assert.deepEqual(preservePublishedObservations([original], [laterMarkup]), [original]);
  assert.throws(
    () => preservePublishedObservations([original], [{ ...original, index: "104.9" }]),
    /Refusing to overwrite/,
  );
  assert.throws(
    () =>
      preservePublishedObservations(
        [original],
        [{ ...original, id: "gus-cpi-2025-01-published-2025-03-14", publicationDate: "2025-03-14" }],
      ),
    /Conflicting publication vintage/,
  );
});

test("comparison CSV selects Poland overall YoY and skips empty unpublished cells", () => {
  const csv =
    "Nazwa zmiennej;Jednostka terytorialna;Sposób prezentacji;Rok;Miesiąc;Wartość\n" +
    "Wskaźnik cen towarów i usług konsumpcyjnych;Polska;Analogiczny miesiąc poprzedniego roku = 100;2025;1;104,9\n" +
    "Wskaźnik cen towarów i usług konsumpcyjnych;Polska;Poprzedni miesiąc = 100;2025;1;101,0\n" +
    "Wskaźnik cen towarów i usług konsumpcyjnych;Polska;Analogiczny miesiąc poprzedniego roku = 100;2026;11;\n";
  // Labels are CP1250 in the real source, so use ASCII-safe numeric entities nowhere:
  // this fixture encodes the handful of Polish letters used by these exact labels.
  const cp1250 = Buffer.from(
    [...csv].map(
      (character) =>
        ({ ź: 0x9f, ą: 0xb9, ś: 0x9c, ć: 0xe6, ó: 0xf3, ł: 0xb3, ę: 0xea })[character] ?? character.charCodeAt(0),
    ),
  );
  assert.deepEqual([...parseCsvComparison(cp1250)], [["2025-01", "104.9"]]);
});
