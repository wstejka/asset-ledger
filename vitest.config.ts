import { defineConfig } from "vitest/config";

export const cpiTests = ["scripts/portfolio-jobs-gus.test.mjs", "scripts/portfolio-jobs-freshness.test.mjs"];

export default defineConfig({
  test: {
    include: [
      ...cpiTests,
      "scripts/bond-calculation.test.mjs",
      "scripts/agent-hooks.test.mjs",
      "src/**/*.{test,spec}.ts",
    ],
  },
});
