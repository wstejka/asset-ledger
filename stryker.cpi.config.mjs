import base from "./stryker.config.json" with { type: "json" };

export default {
  ...base,
  vitest: { configFile: "vitest.cpi.config.ts" },
  // CSV discovery, validation and fixing, then the worker's check and publication.
  mutate: [
    "workers/jobs/gus.ts:17-18",
    "workers/jobs/gus.ts:116-132",
    "workers/jobs/gus.ts:189-218",
    "workers/jobs/index.ts:219-237",
  ],
  htmlReporter: { fileName: "reports/mutation/cpi.html" },
  jsonReporter: { fileName: "reports/mutation/cpi.json" },
  reporters: ["progress", "clear-text", "html", "json"],
};
