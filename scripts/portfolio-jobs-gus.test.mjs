import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { URL } from "node:url";
import {
  comparisonMarkup,
  comparisonPage,
  comparisonUrl,
  csv,
  html,
  previousRelease,
  release,
} from "./fixtures/portfolio-jobs-gus.ts";
import { datasetVersion } from "./inflation-source.mjs";
import { checkGus, GusUnavailable } from "../workers/jobs/gus.ts";

const manifest = JSON.parse(readFileSync(new URL("../src/data/inflation-publications.json", import.meta.url), "utf8"));
const observations = manifest.observations.filter(({ dataMonth }) => dataMonth <= "2026-09");
const rateFixings = manifest.rateFixings.slice(0, observations.length);
const active = { observations, rateFixings, datasetVersion: datasetVersion(observations, rateFixings) };
const day = "2026-11-21";
const index = (...urls) => urls.map((url) => `<a href="${url}">Publikacja</a>`).join("");
const htmlResponse = (body) => new globalThis.Response(body, { headers: { "content-type": "text/html" } });

test("GUS chooses the latest standard release by month even when an older release is first", async () => {
  const visited = [];
  const result = await checkGus(active, day, async (url) => {
    visited.push(url.href);
    if (url.href === comparisonUrl)
      return new globalThis.Response(csv, { headers: { "content-type": "application/octet-stream" } });
    if (url.href === comparisonPage)
      return htmlResponse(
        comparisonMarkup(comparisonUrl, comparisonUrl, comparisonUrl.replace("stat.gov.pl", "evil.test")),
      );
    if (url.href === release) return htmlResponse(html);
    return htmlResponse(index(previousRelease, release));
  });
  assert.equal(result.dataset.observations.at(-1).dataMonth, "2026-10");
  assert.ok(result.content);
  assert.ok(visited.includes(release));
  assert.ok(!visited.includes(previousRelease));
  assert.deepEqual(visited.slice(-2), [comparisonPage, comparisonUrl]);
});

test("GUS refuses missing and ambiguous official comparison files without attempting a download", async (t) => {
  for (const [urls, expected] of [
    [
      [
        comparisonUrl.replace("stat.gov.pl", "other.test"),
        comparisonUrl.replace(".csv", "-inna-seria.csv"),
        comparisonUrl + "?token=fixture",
      ],
      /Missing official GUS comparison CSV/,
    ],
    [[comparisonUrl, comparisonUrl.replace("2026-11", "2026-12")], /Ambiguous official GUS comparison CSV/],
  ]) {
    await t.test(expected.source, async () => {
      const visited = [];
      await assert.rejects(
        checkGus(active, day, async (url) => {
          visited.push(url.href);
          if (url.href === release) return htmlResponse(html);
          if (url.href === comparisonPage) return htmlResponse(comparisonMarkup(...urls));
          return htmlResponse(index(release));
        }),
        expected,
      );
      assert.equal(visited.length, 3);
      assert.equal(visited.at(-1), comparisonPage);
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
