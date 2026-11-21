import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { localProcessEnvironment, supervise } from "./local-process-supervisor.mjs";

const fixtures = new URL("./fixtures/bond-catalog-letters/", import.meta.url);
const examples = [
  {
    issue: "EDO1136",
    bondType: "EDO",
    descriptiveName: "emerytalne dziesięcioletnie oszczędnościowe obligacje skarbowe",
    termYears: 10,
    ruleGroupId: "edo-annual-capitalized-10",
    firstYearRate: "5.35",
    margin: "2",
    letterNumber: "108/2026",
    letterSha256: "6faa71e944a288d4f5b91f46b8a95ac5c30fdc1f0aa5c5d064fb21e28e333f0c",
  },
  {
    issue: "ROS1132",
    bondType: "ROS",
    descriptiveName: "rodzinne sześcioletnie oszczędnościowe obligacje skarbowe",
    termYears: 6,
    ruleGroupId: "ros-annual-capitalized-6",
    firstYearRate: "5",
    margin: "2",
    letterNumber: "109/2026",
    letterSha256: "272cf4e45e71f5ec94a6c3837699fa228ac956a9d423c2d8b310270da55ec7d6",
  },
  {
    issue: "ROD1138",
    bondType: "ROD",
    descriptiveName: "rodzinne dwunastoletnie oszczędnościowe obligacje skarbowe",
    termYears: 12,
    ruleGroupId: "rod-annual-capitalized-12",
    firstYearRate: "5.6",
    margin: "2.5",
    letterNumber: "110/2026",
    letterSha256: "a5a91eee6ff0723bbf32ee237fc77c51bd8d8e29c352e05b6380b0057efa92aa",
  },
];

async function run() {
  process.env.WRANGLER_SEND_METRICS = "false";
  process.env.WRANGLER_WRITE_LOGS = "false";
  const { unstable_dev } = await import("wrangler");
  const worker = await unstable_dev(fileURLToPath(new URL("worker.ts", fixtures)), {
    config: fileURLToPath(new URL("wrangler.jsonc", fixtures)),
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
  try {
    async function check(bytes, issue, fixture) {
      const url = new URL("http://localhost/");
      url.searchParams.set("issue", issue);
      if (fixture) url.searchParams.set("check", fixture);
      const response = await worker.fetch(url.href, {
        method: "POST",
        body: bytes,
        signal: globalThis.AbortSignal.timeout(5_000),
      });
      assert.equal(response.status, 200, (await response.clone().text()).slice(0, 300));
      return response.json();
    }

    for (const sample of examples) {
      const bytes = await readFile(new URL(sample.issue + "-official.pdf", fixtures));
      assert.deepEqual(await check(bytes, sample.issue), {
        status: "verified",
        ...sample,
        saleStart: "2026-11-01",
        saleEnd: "2026-11-30",
        letterDate: "2026-10-26",
      });
    }
    const edo = await readFile(new URL("EDO1136-official.pdf", fixtures));
    const { letterSha256: _sha, ...baseline } = examples[0];
    assert.deepEqual(await check(edo, "EDO1136", "future-letter"), {
      status: "verified",
      ...baseline,
      issue: "EDO1236",
      saleStart: "2026-12-01",
      saleEnd: "2026-12-31",
      letterDate: "2026-11-23",
      letterNumber: "116/2026",
      firstYearRate: "5.75",
      margin: "2.25",
    });
    const rejections = {
      operator: "unsupported_terms",
      subscript: "unsupported_terms",
      "ACT-denominator": "unsupported_terms",
      "CPI-floor": "unsupported_terms",
      rounding: "unsupported_terms",
      "sale-window": "unexpected_sale_window",
      "missing-annex": "unsupported_terms",
      "annex-identity": "unsupported_terms",
    };
    for (const [fixture, reason] of Object.entries(rejections)) {
      assert.deepEqual(await check(edo, "EDO1136", fixture), { status: "review", reason }, fixture);
    }
    const rod = await readFile(new URL("ROD1138-official.pdf", fixtures));
    assert.deepEqual(await check(rod, "ROD1138", "leap-day"), {
      status: "review",
      reason: "unexpected_sale_window",
    });
    assert.deepEqual(await check("invalid PDF", "EDO1136"), { status: "review", reason: "unreadable_letter" });
    assert.deepEqual(await check(edo, "ROS1132"), { status: "review", reason: "unexpected_identity" });
  } finally {
    await worker.stop();
  }
}

if (process.argv.includes("--worker")) {
  try {
    await run();
  } catch (error) {
    process.send?.({ error: error instanceof Error ? error.message : "Unknown workerd fixture failure" });
    process.exitCode = 1;
  }
} else {
  let diagnostic;
  try {
    await supervise(process.execPath, [fileURLToPath(import.meta.url), "--worker"], {
      timeoutMs: 60_000,
      env: localProcessEnvironment(),
      onMessage(message) {
        diagnostic = message.error;
      },
    });
    console.log("PASS workerd: official EDO/ROS/ROD, repeatable template and rejected letter changes");
  } catch (error) {
    throw new Error(diagnostic ?? "Catalog letter workerd test could not complete", { cause: error });
  }
}
