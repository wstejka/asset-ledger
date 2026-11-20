import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL, URL } from "node:url";
import { resolve } from "node:path";
import { readReferenceRegistry } from "./validate-bond-reference-cases.mjs";

const rulesPath = new URL("../docs/reference/bond-calculation-rules.md", import.meta.url);
const outputPath = new URL("../src/data/bond-issues.json", import.meta.url);

export function buildBondIssues(markdown) {
  const { issues, sources } = readReferenceRegistry(markdown);
  const records = [...issues.values()].map((issue) => {
    const bondType = issue.issue.slice(0, 3);
    const years = Number(issue.rule_group_id.match(/-(\d+)$/)?.[1]);
    if (!({ ROS: 6, EDO: 10, ROD: 12 }[bondType] === years)) throw new Error(`Unexpected group for ${issue.issue}`);
    const sourceIds = issue.source_ids.split(",").map((id) => id.trim());
    return {
      issue: issue.issue,
      bondType,
      ruleGroupId: issue.rule_group_id,
      termYears: years,
      saleStart: issue.sale_start,
      saleEnd: issue.sale_end,
      sourceId: sourceIds[0],
      sourceIds,
      sourceLimitations: sourceIds.flatMap((id) => {
        const source = sources.get(id);
        return /cache.*bez dostępnej kopii PDF/.test(source.locator)
          ? [{ sourceId: id, kind: "cached-text-only", note: source.locator }]
          : [];
      }),
    };
  });
  const digest = createHash("sha256").update(JSON.stringify(records)).digest("hex");
  return {
    schemaVersion: 1,
    datasetVersion: `bond-issues-sha256-${digest}`,
    registry: "docs/reference/bond-calculation-rules.md",
    issues: records,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.slice(2).some((argument) => argument !== "--check"))
      throw new Error("Usage: build-bond-issues.mjs [--check]");
    const catalog = buildBondIssues(readFileSync(rulesPath, "utf8"));
    if (process.argv.includes("--check")) {
      const saved = JSON.parse(readFileSync(outputPath, "utf8"));
      if (JSON.stringify(saved) !== JSON.stringify(catalog))
        throw new Error("Bond catalog differs from verified registry; regenerate it");
      console.log(`Verified ${catalog.issues.length} bond issues against named registry columns.`);
    } else {
      writeFileSync(outputPath, JSON.stringify(catalog, null, 2) + "\n");
      console.log(`Generated ${catalog.issues.length} bond issues.`);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
