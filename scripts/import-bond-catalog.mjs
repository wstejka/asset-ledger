import { parseArgs } from "node:util";
import { recoverCatalogIssue } from "../workers/catalog/import.ts";

try {
  const { values } = parseArgs({
    options: {
      month: { type: "string" },
      letter: { type: "string" },
      apply: { type: "boolean", default: false },
    },
  });
  if (!values.month || !values.letter) {
    throw new Error("Usage: npm run import:catalog -- --month YYYY-MM --letter <official-URL> [--apply]");
  }
  const outcome = await recoverCatalogIssue(values.month, values.letter, process.env, values.apply);
  console.log(JSON.stringify(outcome, null, 2));
  if (outcome.result.status !== "verified" || outcome.saved?.result === "conflict") process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
