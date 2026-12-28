import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { afterEach, describe, test, vi } from "vitest";
import { URL } from "node:url";
import {
  comparisonMarkup,
  comparisonPage,
  comparisonUrl,
  csv,
  gusResponses,
  html,
  renamedCsv,
  releaseIndex,
  previousRelease,
  release,
} from "./fixtures/portfolio-jobs-gus.ts";
import { datasetVersion } from "./inflation-source.mjs";
import { checkGus, GusUnavailable } from "../workers/jobs/gus.ts";

afterEach(() => vi.restoreAllMocks());

const manifest = JSON.parse(readFileSync(new URL("../src/data/inflation-publications.json", import.meta.url), "utf8"));
const observations = manifest.observations.filter(({ dataMonth }) => dataMonth <= "2026-09");
const rateFixings = manifest.rateFixings.slice(0, observations.length);
const active = { observations, rateFixings, datasetVersion: datasetVersion(observations, rateFixings) };
const day = "2026-11-21";
const index = (...urls) => urls.map((url) => `<a href="${url}">Publikacja</a>`).join("");
const htmlResponse = (body) => new globalThis.Response(body, { headers: { "content-type": "text/html" } });

for (const file of [comparisonUrl, renamedCsv]) {
  test(`GUS selects October ahead of the older first link and fixes December from ${file.split("/").at(-1)}`, async () => {
    const { request, visited } = gusResponses({ file });
    const { dataset, content } = await checkGus(active, day, request);
    assert.deepEqual(visited, [releaseIndex, release, comparisonPage, file]);
    const october = dataset.observations.at(-1);
    assert.partialDeepStrictEqual(october, {
      id: "gus-cpi-2026-10-published-2026-11-13",
      dataMonth: "2026-10",
      publicationDate: "2026-11-13",
      series: "CPI_ALL_ITEMS_YOY_BASE_100",
      index: "103.5",
      url: release,
    });
    assert.partialDeepStrictEqual(dataset.rateFixings.at(-1), {
      periodStartMonth: "2026-12",
      observationId: october.id,
    });
    assert.deepEqual(JSON.parse(content).observations.at(-1), october);
  });
}

test("GUS accepts a reissued file with a multi-digit suffix in a January directory", async () => {
  const file = comparisonUrl.replace("2026-11", "2027-01").replace(".csv", "_12.csv");
  const { request, visited } = gusResponses({ file });
  const result = await checkGus(active, "2027-01-15", request);
  assert.equal(visited.at(-1), file);
  assert.equal(result.dataset.observations.at(-1).index, "103.5");
});

// Preserve the original Windows-1250 bytes when changing ASCII fields.
const [header, row] = csv.toString("latin1").split("\n");
const tableWith = (...rows) => Buffer.from([header, ...rows, ""].join("\n"), "latin1");
const missing = /missing the publication month/i;
for (const [reason, table, error] of [
  ["wrong base", tableWith(row.replace("= 100", "= 101")), missing],
  ["wrong variable", tableWith(row.replace("cen", "cen innych")), missing],
  ["wrong territory", tableWith(row.replace("Polska", "Region")), missing],
  ["wrong month", tableWith(row.replace(";10;", ";09;")), missing],
  ["empty index", tableWith(row.replace("103,5", "")), missing],
  ["duplicate month", tableWith(row, row), /Duplicate comparison CSV month/],
]) {
  test(`GUS rejects an HTTP 200 table with ${reason}`, async () => {
    await assert.rejects(checkGus(active, day, gusResponses({ table }).request), error);
  });
}

for (const [value, differs] of [
  ["103,6", true],
  ["103,50", false],
  ["103,5000", false],
  ["103,05", true],
  ["10,35", true],
]) {
  test(`GUS keeps the dated index 103.5 for CSV ${value} and logs only a numerical difference`, async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const { request } = gusResponses({ table: tableWith(row.replace("103,5", value)) });
    const { dataset } = await checkGus(active, day, request);
    assert.equal(dataset.observations.at(-1).index, "103.5");
    const logged = info.mock.calls.some((args) => args.includes("2026-10") && /differ/i.test(args[0]));
    assert.equal(logged, differs);
  });
}

test("GUS preserves the original fixing and source evidence across a table revision and rejects a conflicting release", async () => {
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  const { dataset } = await checkGus(active, day, gusResponses().request);
  const original = JSON.parse(JSON.stringify(dataset));
  const table = tableWith(row.replace("103,5", "103,6"));
  const revised = await checkGus(dataset, day, gusResponses({ table, article: html + " " }).request);
  assert.equal(revised.content, null);
  assert.deepEqual(revised.dataset, original);
  await assert.rejects(
    checkGus(dataset, day, gusResponses({ table, article: html.replace("3,5%", "3,6%") }).request),
    /Refusing to overwrite published .*index/,
  );
  await assert.rejects(
    checkGus(dataset, day, gusResponses({ article: html.replace("13.11.2026", "14.11.2026") }).request),
    /Conflicting publication vintage/,
  );
  assert.deepEqual(dataset, original);
});

test("GUS ignores unrelated spans and accepts whitespace around the official file URL", async () => {
  const { request } = gusResponses();
  const response = await checkGus(active, day, (url, init) => {
    if (url.href !== comparisonPage) return request(url, init);
    return htmlResponse(`
      <span>Other downloads</span>
      <span class="file-label">${renamedCsv}</span>
      <span class = "hidden file-url">  ${comparisonUrl}  </span >
    `);
  });
  assert.equal(response.dataset.observations.at(-1).index, "103.5");
});

test("GUS treats an integer CSV index and a decimal release as equal", async () => {
  const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
  const { request } = gusResponses({
    article: html.replace("3,5%", "3,0%"),
    table: tableWith(row.replace("103,5", "103")),
  });
  const result = await checkGus(active, day, request);
  assert.equal(result.dataset.observations.at(-1).index, "103.0");
  assert.equal(
    info.mock.calls.some((args) => args.includes("2026-10")),
    false,
  );
});

describe("GUS refuses missing and ambiguous official comparison files without attempting a download", () => {
  for (const [urls, expected] of [
    [
      [
        comparisonUrl.replace("stat.gov.pl", "other.test"),
        comparisonUrl.replace("stat.gov.pl", "mirror.test"),
        comparisonUrl.replace("/sites/", "/archive/sites/"),
        comparisonUrl.replace("2026-11", "2026-00"),
        comparisonUrl.replace(".csv", "-inna-seria.csv"),
        comparisonUrl + "?token=fixture",
      ],
      /Missing official GUS comparison CSV/,
    ],
    [[comparisonUrl, renamedCsv], /Ambiguous official GUS comparison CSV/],
    [[comparisonUrl, comparisonUrl.replace("2026-11", "2026-12")], /Ambiguous official GUS comparison CSV/],
  ]) {
    test(`${expected.source}: ${urls.at(-1)}`, async () => {
      const { request, visited } = gusResponses({ files: urls });
      await assert.rejects(checkGus(active, day, request), expected);
      assert.deepEqual(visited, [releaseIndex, release, comparisonPage]);
    });
  }
});

test("GUS rejects two distinct candidates for the latest month", async () => {
  const otherRelease = release.replace(",180.html", ",181.html");
  let requests = 0;
  await assert.rejects(
    checkGus(active, day, async () => {
      requests++;
      return htmlResponse(index(previousRelease, release, otherRelease));
    }),
    /Ambiguous latest GUS publication/,
  );
  assert.equal(requests, 1);
});

function brokenResponse() {
  return htmlResponse(
    new globalThis.ReadableStream({
      start(controller) {
        controller.enqueue(Uint8Array.of(60));
      },
      pull(controller) {
        controller.error(new Error("Fixture stream disconnected"));
      },
    }),
  );
}

test("GUS retries a response stream that disconnects after headers and discards partial bytes", async () => {
  let indexRequests = 0;
  const result = await checkGus(active, day, async (url) => {
    if (url.href === comparisonUrl)
      return new globalThis.Response(csv, { headers: { "content-type": "application/octet-stream" } });
    if (url.href === comparisonPage) return htmlResponse(comparisonMarkup(comparisonUrl));
    if (url.href === release) return htmlResponse(html);
    assert.equal(url.href, releaseIndex);
    return ++indexRequests === 1 ? brokenResponse() : htmlResponse(index(release));
  });
  assert.equal(indexRequests, 2);
  assert.equal(result.dataset.observations.at(-1).dataMonth, "2026-10");
});

test("GUS classifies a second stream failure as source unavailable", async () => {
  let requests = 0;
  await assert.rejects(
    checkGus(active, day, async () => {
      requests++;
      return brokenResponse();
    }),
    GusUnavailable,
  );
  assert.equal(requests, 2);
});

test("GUS does not retry early when Retry-After exceeds its time budget", async () => {
  let requests = 0;
  await assert.rejects(
    checkGus(active, day, async () => {
      requests++;
      return new globalThis.Response(null, { status: 429, headers: { "retry-after": "30" } });
    }),
    GusUnavailable,
  );
  assert.equal(requests, 1);
});

test("GUS rejects oversized content without retrying", async () => {
  let requests = 0;
  await assert.rejects(
    checkGus(active, day, async () => {
      requests++;
      return htmlResponse(new Uint8Array(4 * 1024 * 1024 + 1));
    }),
    /GUS response exceeds body limit/,
  );
  assert.equal(requests, 1);
});
