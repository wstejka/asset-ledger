import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL, URL } from "node:url";

const SLUG = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const DECIMAL = /^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/;
const MONEY = /^(?:0|[1-9]\d*)\.\d{2}$/;
const DATE_CATEGORIES = ["winter-midnight", "summer-midnight", "dst-start", "dst-end", "year-boundary"];
const REQUIRED_TAGS = [
  "purchase-today",
  "first-accrual-day",
  "anniversary-before",
  "anniversary",
  "anniversary-after",
  "actual-365",
  "actual-366",
  "leap-day",
  "year-boundary",
  "dst-start",
  "dst-end",
  "multi-year-capitalization",
  "positive-inflation",
  "zero-inflation",
  "deflation-floor",
  "half-cent",
  "below-half-cent",
  "above-half-cent",
  "quantity-rounding",
  "maturity",
  "after-maturity",
  "missing-cpi",
  "purchase-lower-bound",
  "publication-vintage",
];

function requireValue(condition, location, message) {
  if (!condition) throw new Error(`${location}: ${message}`);
}

function object(value, location, keys) {
  requireValue(value !== null && typeof value === "object" && !Array.isArray(value), location, "expected an object");
  for (const key of keys) requireValue(Object.hasOwn(value, key), `${location}.${key}`, "required field is missing");
}

function string(value, location) {
  requireValue(typeof value === "string" && value.trim().length > 0, location, "expected a nonempty string");
}

function calendarDate(value, location) {
  requireValue(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value), location, "expected YYYY-MM-DD");
  const parsed = new Date(`${value}T00:00:00.000Z`);
  requireValue(
    !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value,
    location,
    "invalid calendar date",
  );
}

function month(value, location) {
  requireValue(typeof value === "string" && /^\d{4}-(?:0[1-9]|1[0-2])$/.test(value), location, "expected YYYY-MM");
  calendarDate(`${value}-01`, location);
}

function decimal(value, location) {
  requireValue(
    typeof value === "string" && DECIMAL.test(value),
    location,
    "expected a nonnegative decimal string, at most 6 decimal places",
  );
}

function tags(value, location) {
  requireValue(Array.isArray(value) && value.length > 0, location, "expected nonempty tags");
  requireValue(
    value.every((tag) => typeof tag === "string" && SLUG.test(tag)),
    location,
    "tags must be kebab-case strings",
  );
  requireValue(new Set(value).size === value.length, location, "duplicate tag");
}

function uniqueId(value, location, ids) {
  requireValue(typeof value === "string" && SLUG.test(value), location, "expected a kebab-case ID");
  requireValue(!ids.has(value), location, `duplicate ID ${value}`);
  ids.add(value);
}

function splitRow(line) {
  const cells = [];
  let cell = "";
  for (let index = 1; index < line.length - 1; index += 1) {
    const character = line[index];
    if (character === "\\" && line[index + 1] === "|") {
      cell += "|";
      index += 1;
    } else if (character === "|") {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += character;
    }
  }
  cells.push(cell.trim());
  return cells;
}

function registryTable(markdown, heading, requiredColumns) {
  const lines = markdown.split(/\r?\n/);
  const starts = lines.flatMap((line, index) => (line === `## ${heading}` ? [index + 1] : []));
  requireValue(starts.length === 1, heading, "expected exactly one section");
  const rows = [];
  let tables = 0;
  let inTable = false;
  for (let index = starts[0]; index < lines.length && !lines[index].startsWith("## "); index += 1) {
    const line = lines[index].trim();
    if (line.startsWith("|") && line.endsWith("|")) {
      if (!inTable) tables += 1;
      inTable = true;
      rows.push(splitRow(line));
    } else {
      inTable = false;
    }
  }
  requireValue(tables === 1 && rows.length >= 3, heading, "expected exactly one nonempty registry table");
  const header = rows[0];
  requireValue(new Set(header).size === header.length, heading, "duplicate table column");
  for (const column of requiredColumns) requireValue(header.includes(column), heading, `missing column ${column}`);
  requireValue(
    rows[1].length === header.length && rows[1].every((cell) => /^:?-{3,}:?$/.test(cell)),
    heading,
    "invalid Markdown separator",
  );
  return rows.slice(2).map((row, index) => {
    requireValue(row.length === header.length, `${heading}.row${index + 1}`, "table cell count does not match header");
    return Object.fromEntries(header.map((key, column) => [key, row[column]]));
  });
}

function registryMap(rows, key, location) {
  const result = new Map();
  for (const row of rows) {
    uniqueId(row[key], `${location}.${key}`, new Set(result.keys()));
    result.set(row[key], row);
  }
  return result;
}

function sourceList(value, location, sources) {
  const ids = typeof value === "string" ? value.split(",").map((id) => id.trim()) : value;
  requireValue(
    Array.isArray(ids) && ids.length > 0 && new Set(ids).size === ids.length,
    location,
    "expected unique source IDs",
  );
  for (const id of ids) requireValue(sources.has(id), location, `unknown source ${id}`);
  return ids;
}

export function readReferenceRegistry(markdown) {
  const sources = registryMap(
    registryTable(markdown, "Sources", ["source_id", "url", "title", "accessed_on", "locator"]),
    "source_id",
    "Sources",
  );
  const groups = registryMap(
    registryTable(markdown, "Rule groups", ["rule_group_id", "source_ids", "rationale"]),
    "rule_group_id",
    "Rule groups",
  );
  const issues = new Map();
  for (const source of sources.values()) {
    string(source.title, `Sources[${source.source_id}].title`);
    string(source.locator, `Sources[${source.source_id}].locator`);
    requireValue(/^https:\/\//.test(source.url), `Sources[${source.source_id}].url`, "expected HTTPS source");
    calendarDate(source.accessed_on, `Sources[${source.source_id}].accessed_on`);
  }
  for (const group of groups.values()) {
    sourceList(group.source_ids, `Rule groups[${group.rule_group_id}].source_ids`, sources);
    string(group.rationale, `Rule groups[${group.rule_group_id}].rationale`);
  }
  for (const issue of registryTable(markdown, "Scope and coverage", [
    "issue",
    "sale_start",
    "sale_end",
    "rule_group_id",
    "source_ids",
  ])) {
    requireValue(/^(ROS|EDO|ROD)\d{4}$/.test(issue.issue), "Scope and coverage.issue", "invalid issue symbol");
    requireValue(!issues.has(issue.issue), "Scope and coverage.issue", `duplicate issue ${issue.issue}`);
    calendarDate(issue.sale_start, `${issue.issue}.sale_start`);
    calendarDate(issue.sale_end, `${issue.issue}.sale_end`);
    requireValue(issue.sale_start <= issue.sale_end, issue.issue, "sale window ends before it starts");
    requireValue(groups.has(issue.rule_group_id), issue.issue, `unknown group ${issue.rule_group_id}`);
    sourceList(issue.source_ids, `${issue.issue}.source_ids`, sources);
    issues.set(issue.issue, issue);
  }
  return { sources, groups, issues };
}

function evidence(value, location, sources) {
  object(value, location, ["kind", "sourceIds", "locator", "derivation"]);
  requireValue(
    ["official-table", "synthetic-derived"].includes(value.kind),
    `${location}.kind`,
    "expected official-table or synthetic-derived",
  );
  requireValue(Array.isArray(value.sourceIds), `${location}.sourceIds`, "expected source ID array");
  sourceList(value.sourceIds, `${location}.sourceIds`, sources);
  string(value.locator, `${location}.locator`);
  string(value.derivation, `${location}.derivation`);
}

function valuationCase(value, index, context, ids) {
  const location = `cases[${typeof value?.id === "string" ? value.id : index}]`;
  object(value, location, [
    "id",
    "ruleGroupId",
    "bondType",
    "issue",
    "purchaseDate",
    "valuationDate",
    "quantity",
    "firstYearRate",
    "margin",
    "inflationObservations",
    "expected",
    "evidence",
    "tags",
  ]);
  uniqueId(value.id, `${location}.id`, ids);
  const issue = context.issues.get(value.issue);
  requireValue(issue !== undefined, `${location}.issue`, "issue is not in the verified inventory");
  requireValue(
    ["ROS", "EDO", "ROD"].includes(value.bondType) && value.issue.startsWith(value.bondType),
    `${location}.bondType`,
    "type must match issue prefix",
  );
  requireValue(
    context.groups.has(value.ruleGroupId) && issue.rule_group_id === value.ruleGroupId,
    `${location}.ruleGroupId`,
    "group must match verified issue",
  );
  calendarDate(value.purchaseDate, `${location}.purchaseDate`);
  calendarDate(value.valuationDate, `${location}.valuationDate`);
  requireValue(
    value.purchaseDate >= "2014-11-15" &&
      value.purchaseDate >= issue.sale_start &&
      value.purchaseDate <= issue.sale_end,
    `${location}.purchaseDate`,
    "outside supported purchase or issue sales window",
  );
  requireValue(value.valuationDate >= value.purchaseDate, `${location}.valuationDate`, "valuation precedes purchase");
  requireValue(
    Number.isInteger(value.quantity) && value.quantity > 0 && value.quantity <= 2147483647,
    `${location}.quantity`,
    "expected a positive PostgreSQL integer (at most 2147483647)",
  );
  for (const field of ["firstYearRate", "margin"]) {
    decimal(value[field], `${location}.${field}`);
    requireValue(
      value[field].split(".")[0].length <= 4,
      `${location}.${field}`,
      "rate exceeds numeric(10,6) input precision",
    );
  }
  evidence(value.evidence, `${location}.evidence`, context.sources);
  tags(value.tags, `${location}.tags`);
  object(value.expected, `${location}.expected`, ["status", "capitalPln", "interestPln"]);
  requireValue(
    typeof value.expected.capitalPln === "string" && MONEY.test(value.expected.capitalPln),
    `${location}.expected.capitalPln`,
    "expected decimal PLN string with two places",
  );
  requireValue(
    BigInt(value.expected.capitalPln.replace(".", "")) === BigInt(value.quantity) * 10000n,
    `${location}.expected.capitalPln`,
    "capital must equal quantity times nominal 100 PLN",
  );
  requireValue(
    ["available", "unavailable"].includes(value.expected.status),
    `${location}.expected.status`,
    "invalid availability status",
  );
  if (value.expected.status === "available") {
    requireValue(
      typeof value.expected.interestPln === "string" && MONEY.test(value.expected.interestPln),
      `${location}.expected.interestPln`,
      "available result requires a nonnegative two-place PLN string",
    );
  } else {
    requireValue(
      value.expected.interestPln === null,
      `${location}.expected.interestPln`,
      "unavailable result requires null, never zero",
    );
  }
  requireValue(Array.isArray(value.inflationObservations), `${location}.inflationObservations`, "expected an array");
  const months = new Set();
  for (const [observationIndex, observation] of value.inflationObservations.entries()) {
    const at = `${location}.inflationObservations[${observationIndex}]`;
    object(observation, at, ["dataMonth", "publicationDate", "index", "sourceId"]);
    month(observation.dataMonth, `${at}.dataMonth`);
    requireValue(!months.has(observation.dataMonth), `${at}.dataMonth`, "duplicate CPI month");
    months.add(observation.dataMonth);
    calendarDate(observation.publicationDate, `${at}.publicationDate`);
    requireValue(
      observation.publicationDate >= `${observation.dataMonth}-01` &&
        observation.publicationDate <= value.valuationDate,
      `${at}.publicationDate`,
      "publication must not precede data month or follow valuation",
    );
    decimal(observation.index, `${at}.index`);
    requireValue(context.sources.has(observation.sourceId), `${at}.sourceId`, "unknown source ID");
    requireValue(
      observation.synthetic === undefined || typeof observation.synthetic === "boolean",
      `${at}.synthetic`,
      "expected a boolean when present",
    );
    requireValue(
      observation.synthetic !== true || value.evidence.kind === "synthetic-derived",
      `${at}.synthetic`,
      "synthetic CPI cannot support an official-table case",
    );
  }
  if (value.tags.includes("missing-cpi"))
    requireValue(
      value.expected.status === "unavailable",
      `${location}.expected.status`,
      "missing-CPI case must be unavailable",
    );
}

function dateSelectionCase(value, index, ids) {
  const location = `dateSelectionCases[${typeof value?.id === "string" ? value.id : index}]`;
  object(value, location, ["id", "instantUtc", "timeZone", "expectedValuationDate", "tags"]);
  uniqueId(value.id, `${location}.id`, ids);
  requireValue(
    typeof value.instantUtc === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value.instantUtc),
    `${location}.instantUtc`,
    "expected complete UTC ISO timestamp ending Z",
  );
  const parsed = new Date(value.instantUtc);
  const canonical = value.instantUtc.includes(".") ? value.instantUtc : value.instantUtc.replace("Z", ".000Z");
  requireValue(
    !Number.isNaN(parsed.valueOf()) && parsed.toISOString() === canonical,
    `${location}.instantUtc`,
    "invalid UTC timestamp",
  );
  requireValue(value.timeZone === "Europe/Warsaw", `${location}.timeZone`, "expected Europe/Warsaw");
  calendarDate(value.expectedValuationDate, `${location}.expectedValuationDate`);
  tags(value.tags, `${location}.tags`);
}

export function validateReferenceData(data, rulesMarkdown) {
  object(data, "root", ["schemaVersion", "cases", "dateSelectionCases"]);
  requireValue(data.schemaVersion === 1, "schemaVersion", "unsupported version");
  requireValue(Array.isArray(data.cases) && data.cases.length > 0, "cases", "expected a nonempty array");
  requireValue(
    Array.isArray(data.dateSelectionCases) && data.dateSelectionCases.length > 0,
    "dateSelectionCases",
    "expected a nonempty array",
  );
  const context = readReferenceRegistry(rulesMarkdown);
  const ids = new Set();
  data.cases.forEach((value, index) => valuationCase(value, index, context, ids));
  data.dateSelectionCases.forEach((value, index) => dateSelectionCase(value, index, ids));
  for (const id of context.groups.keys())
    requireValue(
      data.cases.some((value) => value.ruleGroupId === id),
      "cases",
      `missing verified rule group ${id}`,
    );
  for (const tag of REQUIRED_TAGS)
    requireValue(
      data.cases.some((value) => value.tags.includes(tag)),
      "cases.tags",
      `missing required coverage ${tag}`,
    );
  for (const tag of DATE_CATEGORIES) {
    const members = data.dateSelectionCases.filter((value) => value.tags.includes(tag));
    for (const member of members)
      requireValue(
        ["before-boundary", "after-boundary"].filter((side) => member.tags.includes(side)).length === 1,
        `dateSelectionCases[${member.id}].tags`,
        "expected exactly one boundary-side marker",
      );
    requireValue(
      new Set(members.map((value) => value.instantUtc)).size >= 2,
      "dateSelectionCases.tags",
      `category ${tag} requires distinct instants on both sides`,
    );
    for (const side of ["before-boundary", "after-boundary"])
      requireValue(
        members.some((value) => value.tags.includes(side)),
        "dateSelectionCases.tags",
        `category ${tag} is missing ${side}`,
      );
  }
  return {
    valuationCases: data.cases.length,
    dateSelectionCases: data.dateSelectionCases.length,
    ruleGroups: context.groups.size,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const casesPath = process.argv[2]
      ? resolve(process.argv[2])
      : new URL("../docs/reference/bond-calculation-cases.json", import.meta.url);
    const rulesPath = process.argv[3]
      ? resolve(process.argv[3])
      : new URL("../docs/reference/bond-calculation-rules.md", import.meta.url);
    const result = validateReferenceData(JSON.parse(readFileSync(casesPath, "utf8")), readFileSync(rulesPath, "utf8"));
    console.log(
      `Validated ${result.valuationCases} valuation cases, ${result.dateSelectionCases} date-selection cases and ${result.ruleGroups} rule groups. This checks data contracts, not financial correctness.`,
    );
  } catch (error) {
    console.error(`Invalid bond reference data: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
