import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";

process.env.WRANGLER_SEND_METRICS = "false";
process.env.WRANGLER_WRITE_LOGS = "false";
const { unstable_dev } = await import("wrangler");
const fixtures = JSON.parse(await readFile(new URL("../docs/reference/bond-calculation-cases.json", import.meta.url)));
let worker;
try {
  worker = await unstable_dev(fileURLToPath(new URL("./fixtures/bonds-worker.ts", import.meta.url)), {
    config: fileURLToPath(new URL("./fixtures/bonds-wrangler.jsonc", import.meta.url)),
    envFiles: [],
    local: true,
    ip: "127.0.0.1",
    port: 0,
    inspectorPort: 0,
    persist: false,
    logLevel: "error",
    experimental: {
      disableExperimentalWarning: true,
      disableDevRegistry: true,
      forceLocal: true,
      watch: false,
    },
  });
  const response = await worker.fetch("http://localhost/", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(fixtures),
    signal: globalThis.AbortSignal.timeout(30_000),
  });
  assert.equal(response.status, 200, await response.clone().text());
  const actual = await response.json();
  assert.equal(actual.cases.length, fixtures.cases.length);
  assert.equal(actual.dates.length, fixtures.dateSelectionCases.length);
  for (const [i, entry] of fixtures.cases.entries()) {
    const result = actual.cases[i];
    assert.equal(result.id, entry.id);
    for (const [key, value] of Object.entries(entry.expected)) {
      assert.equal(result.result[key], value, `${entry.id}: ${key}`);
    }
    if (result.result.status === "unavailable") assert.equal(result.result.unavailableReason, "missing_cpi");
  }
  for (const [i, entry] of fixtures.dateSelectionCases.entries()) {
    assert.deepEqual(actual.dates[i], { id: entry.id, valuationDate: entry.expectedValuationDate });
  }
  console.log(`PASS workerd: ${actual.cases.length} F-01 valuations; ${actual.dates.length} Warsaw dates`);
} finally {
  await worker?.stop();
}
