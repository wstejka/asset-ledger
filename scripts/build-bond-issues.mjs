import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL, URL } from "node:url";
import { resolve } from "node:path";
import { readReferenceRegistry } from "./validate-bond-reference-cases.mjs";

const rulesPath = new URL("../docs/reference/bond-calculation-rules.md", import.meta.url);
const outputPath = new URL("../src/data/bond-issues.json", import.meta.url);

// This migration is frozen at the verified F-01 registry version.
const seedPath = new URL("../supabase/migrations/20261121180001_seed_bond_catalog.sql", import.meta.url);
const seedVersion = "bond-issues-sha256-2d8c969161a8b4f2c1e13aa8fa61a6504a56f4c47a80d9802f550b4939e187b6";

export function renderBondCatalogSeed(catalog) {
  if (catalog.datasetVersion !== seedVersion) throw new Error("The original F-01 catalog seed is frozen");
  const rows = catalog.issues.map((issue) => JSON.stringify(issue)).join(",\n");
  return `-- Generated with node scripts/build-bond-issues.mjs --write-sql-seed.
do $seed$
declare
  seed_content constant text := replace($issues$[
${rows}
]$issues$, chr(10), '');
  expected_version constant text := '${seedVersion}';
begin
  if 'bond-issues-sha256-' || encode(sha256(convert_to(seed_content, 'UTF8')), 'hex') <> expected_version then
    raise exception 'bond_catalog_seed_version_mismatch';
  end if;

  insert into bond_catalog.issues (
    issue, bond_type, rule_group_id, term_years, sale_start, sale_end, source_ids, source_limitations, seed_version
  )
  select j ->> 'issue', j ->> 'bondType', j ->> 'ruleGroupId', (j ->> 'termYears')::integer,
    (j ->> 'saleStart')::date, (j ->> 'saleEnd')::date,
    array(select jsonb_array_elements_text(j -> 'sourceIds')), j -> 'sourceLimitations', expected_version
  from jsonb_array_elements(seed_content::jsonb) as j
  on conflict (issue) do nothing;

  if exists (
    select 1 from jsonb_array_elements(seed_content::jsonb) as j
    left join bond_catalog.issues i on i.issue = j ->> 'issue'
    where i.seed_version is distinct from expected_version or (j ->> 'sourceId') is distinct from i.source_ids[1]
      or j is distinct from jsonb_build_object(
        'issue', i.issue, 'bondType', i.bond_type, 'ruleGroupId', i.rule_group_id, 'termYears', i.term_years,
        'saleStart', to_char(i.sale_start, 'YYYY-MM-DD'), 'saleEnd', to_char(i.sale_end, 'YYYY-MM-DD'),
        'sourceId', i.source_ids[1], 'sourceIds', i.source_ids, 'sourceLimitations', i.source_limitations
      )
  ) then
    raise exception 'bond_catalog_seed_conflict';
  end if;
end;
$seed$;
`;
}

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
    const args = process.argv.slice(2);
    if (args.length > 1 || args.some((arg) => !["--check", "--write-sql-seed"].includes(arg)))
      throw new Error("Usage: build-bond-issues.mjs [--check | --write-sql-seed]");
    const catalog = buildBondIssues(readFileSync(rulesPath, "utf8"));
    if (process.argv.includes("--check")) {
      const saved = JSON.parse(readFileSync(outputPath, "utf8"));
      if (JSON.stringify(saved) !== JSON.stringify(catalog))
        throw new Error("Bond catalog differs from verified registry; regenerate it");
      console.log(`Verified ${catalog.issues.length} bond issues against named registry columns.`);
    } else if (args.includes("--write-sql-seed")) {
      writeFileSync(seedPath, renderBondCatalogSeed(catalog));
      console.log(`Generated the frozen SQL seed for ${catalog.issues.length} bond issues.`);
    } else {
      writeFileSync(outputPath, JSON.stringify(catalog, null, 2) + "\n");
      console.log(`Generated ${catalog.issues.length} bond issues.`);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
