import { createHash } from "node:crypto";
import { URL } from "node:url";

export const SERIES = "CPI_ALL_ITEMS_YOY_BASE_100";
export const EARLIEST_MONTH = "2015-09";
const MONTH_NAMES = [
  "styczniu",
  "lutym",
  "marcu",
  "kwietniu",
  "maju",
  "czerwcu",
  "lipcu",
  "sierpniu",
  "wrześniu",
  "październiku",
  "listopadzie",
  "grudniu",
];
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

export function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

export function validDate(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value + "T00:00:00Z")) &&
    new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value
  );
}

export function validMonth(value) {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function addMonths(value, count) {
  requireValue(validMonth(value), `Invalid month ${value}`);
  const [year, month] = value.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1 + count, 1));
  return shifted.toISOString().slice(0, 7);
}

export function monthsBetween(first, last) {
  requireValue(validMonth(first) && validMonth(last) && first <= last, "Invalid month interval");
  const months = [];
  for (let month = first; month <= last; month = addMonths(month, 1)) months.push(month);
  return months;
}

export function textContent(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/[\u00ad\u00ac]/g, "")
    .replace(/[\s\u200b]+/g, " ")
    .trim();
}

export function releaseLinks(html, baseUrl) {
  /** @type {Set<string>} */
  const urls = new Set();
  for (const match of html.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/gi)) {
    const url = new URL(match[1], baseUrl);
    if (
      url.protocol === "https:" &&
      url.hostname === "stat.gov.pl" &&
      !url.search &&
      /\/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-(?!wedlug|pot-).*?,2,\d+\.html$/.test(url.pathname)
    ) {
      url.hash = "";
      urls.add(url.href);
    }
  }
  return [...urls];
}

// Expand the source's row/column spans before selecting the named year-on-year header.
function tableGrid(html) {
  const grid = [];
  for (const [rowIndex, match] of [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].entries()) {
    grid[rowIndex] ??= [];
    let column = 0;
    for (const cell of match[1].matchAll(/<(th|td)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
      while (grid[rowIndex][column] !== undefined) column += 1;
      const span = (name) => Number(cell[2].match(new RegExp(`\\b${name}=["']?(\\d+)`, "i"))?.[1] ?? 1);
      const width = span("colspan");
      const height = span("rowspan");
      requireValue(width > 0 && width <= 50 && height > 0 && height <= 50, "Invalid GUS table span");
      const value = textContent(cell[3]);
      for (let y = 0; y < height; y += 1) {
        grid[rowIndex + y] ??= [];
        for (let x = 0; x < width; x += 1) grid[rowIndex + y][column + x] = value;
      }
      column += width;
    }
  }
  return grid;
}

function tableIndex(article, dataMonth) {
  const [year, month] = dataMonth.split("-").map(Number);
  const header = `${ROMAN[month - 1]}${year - 1}=100`;
  const values = [];
  for (const [tableNumber, table] of [...article.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)].entries()) {
    const grid = tableGrid(table[0]);
    for (const [rowNumber, row] of grid.entries()) {
      if (!row.some((cell) => cell.replace(/[\s.]/g, "").toUpperCase() === "OGÓŁEM")) continue;
      for (let column = 0; column < row.length; column += 1) {
        const hasHeader = grid
          .slice(0, rowNumber)
          .some((above) => above[column]?.replace(/\s/g, "").replace(/=+/g, "=") === header);
        if (hasHeader && /^\d+[,.]\d+$/.test(row[column]))
          values.push({
            index: row[column].replace(",", "."),
            locator: `article table ${tableNumber + 1}; OGÓŁEM; ${ROMAN[month - 1]} ${year - 1}=100`,
            evidence: { kind: "table-yoy", header: `${ROMAN[month - 1]} ${year - 1}=100`, row: "OGÓŁEM" },
          });
      }
    }
  }
  requireValue(values.length <= 1, `Ambiguous year-on-year table for ${dataMonth}`);
  return values[0];
}

function narrativeIndex(intro) {
  const sentences = intro.split(/(?<=[%.])\s+(?=[A-ZĄĆĘŁŃÓŚŹŻ])/u);
  const candidates = [];
  for (const sentence of sentences) {
    if (
      !/ceny towarów i usług konsumpcyjnych/i.test(sentence) ||
      !/analogicznym miesiącem (?:ub\.|poprzedniego) roku/i.test(sentence)
    )
      continue;
    const changes = [...sentence.matchAll(/(wzrosły|spadły|obniżyły się) o (\d+)[,.](\d+)%/g)];
    // The overall change is explicitly outside the parenthesized goods/services breakdown.
    const overall = changes.filter((match) => !sentence.slice(0, match.index).includes("("));
    requireValue(overall.length === 1, "Ambiguous overall year-on-year narrative");
    const [_, direction, integer, fraction] = overall[0];
    const scale = 10n ** BigInt(fraction.length);
    const delta = BigInt(integer + fraction);
    const value = 100n * scale + (direction === "wzrosły" ? delta : -delta);
    requireValue(value >= 0, "Negative CPI index");
    candidates.push({
      index: `${value / scale}.${(value % scale).toString().padStart(fraction.length, "0")}`,
      locator: "article introduction; overall consumer prices; comparison with analogous month of previous year",
      evidence: {
        kind: "narrative-yoy",
        direction: direction === "wzrosły" ? "increase" : "decrease",
        reportedChangePct: `${integer}.${fraction}`,
      },
    });
  }
  requireValue(candidates.length === 1, "Expected one explicit overall year-on-year narrative");
  return candidates[0];
}

export function parsePublication(bytes, metadata) {
  requireValue(sha256(bytes) === metadata.sha256, "Source bytes do not match recorded SHA-256");
  const html = bytes.toString("utf8");
  const title = textContent(html.match(/<h2\b[^>]*class=["']title["'][^>]*>([\s\S]*?)<\/h2>/i)?.[1] ?? "");
  requireValue(
    /^Wskaźniki cen towarów i usług konsumpcyjnych /i.test(title) && !/szybki szacunek/i.test(title),
    "Not a standard consumer-price release",
  );
  const titleMonth = MONTH_NAMES.findIndex((name) => title.includes(name));
  const year = title.match(/\b(20\d{2})\b/)?.[1];
  requireValue(titleMonth >= 0 && year, "Release title does not identify a data month");
  const dataMonth = `${year}-${String(titleMonth + 1).padStart(2, "0")}`;
  const article = html.match(
    /<section\b[^>]*class=["']gray-box block-content["'][^>]*>([\s\S]*?)<a id=["']archive["']/i,
  )?.[1];
  requireValue(article, "Missing article-specific content");
  const dateElement = article.match(/<div\b[^>]*class=["']date(?: right)?["'][^>]*>([\s\S]*?)<\/div>/i)?.[1];
  const date = textContent(dateElement ?? "").match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  requireValue(date, "Missing article publication date");
  const publicationDate = `${date[3]}-${date[2]}-${date[1]}`;
  requireValue(validDate(publicationDate), "Invalid publication date");
  requireValue(
    publicationDate.slice(0, 7) === addMonths(dataMonth, 1),
    `Unexpected publication month for ${dataMonth}; manual source adjudication required`,
  );
  const found =
    tableIndex(article, dataMonth) ?? narrativeIndex(textContent(article.split('<div class="clear-all">')[0]));
  return {
    id: `gus-cpi-${dataMonth}-published-${publicationDate}`,
    dataMonth,
    publicationDate,
    index: found.index,
    series: SERIES,
    sourceId: `gus-standard-cpi-${dataMonth}`,
    url: metadata.url,
    locator: found.locator,
    retrievedAt: metadata.retrievedAt,
    sha256: metadata.sha256,
    evidence: found.evidence,
  };
}

export function preservePublishedObservations(previous, incoming) {
  const observations = new Map((previous ?? []).map((item) => [item.id, item]));
  const byMonth = new Map((previous ?? []).map((item) => [item.dataMonth, item.id]));
  for (const observation of incoming) {
    const old = observations.get(observation.id);
    requireValue(
      !byMonth.has(observation.dataMonth) || byMonth.get(observation.dataMonth) === observation.id,
      `Conflicting publication vintage for ${observation.dataMonth}; explicit adjudication required`,
    );
    if (old) {
      for (const key of ["dataMonth", "publicationDate", "index", "series", "sourceId"]) {
        requireValue(old[key] === observation[key], `Refusing to overwrite published ${observation.id}.${key}`);
      }
      continue; // Keep original retrieval/hash/evidence even if the portal's surrounding markup changes.
    }
    observations.set(observation.id, observation);
    byMonth.set(observation.dataMonth, observation.id);
  }
  return [...observations.values()].sort((a, b) => a.dataMonth.localeCompare(b.dataMonth));
}

export function datasetVersion(observations, rateFixings) {
  return `inflation-sha256-${sha256(JSON.stringify({ observations, rateFixings }))}`;
}

export function monthInUrl(url) {
  const names = [
    "styczniu",
    "lutym",
    "marcu",
    "kwietniu",
    "maju",
    "czerwcu",
    "lipcu",
    "sierpniu",
    "wrzesniu",
    "pazdzierniku",
    "listopadzie",
    "grudniu",
  ];
  const path = new URL(url).pathname;
  const year = path.match(/-(20\d{2})-/)?.[1];
  const month = names.findIndex((name) => path.includes("-" + name + "-"));
  return year && month >= 0 ? `${year}-${String(month + 1).padStart(2, "0")}` : null;
}

export function parseCsvComparison(bytes) {
  const text = new globalThis.TextDecoder("windows-1250", { fatal: true }).decode(bytes);
  const lines = text
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => line.split(";").map((cell) => cell.replace(/^"|"$/g, "").trim()));
  const header = lines.shift();
  requireValue(header, "Empty GUS comparison CSV");
  const find = (name) => header.findIndex((cell) => cell.normalize("NFC") === name);
  const columns = {
    indicator: find("Sposób prezentacji"),
    variable: find("Nazwa zmiennej"),
    territory: find("Jednostka terytorialna"),
    year: find("Rok"),
    month: find("Miesiąc"),
    value: find("Wartość"),
  };
  requireValue(
    Object.values(columns).every((index) => index >= 0),
    "Unrecognized GUS comparison CSV columns",
  );
  /** @type {Map<string, string>} */
  const values = new Map();
  for (const row of lines) {
    if (
      row[columns.indicator] !== "Analogiczny miesiąc poprzedniego roku = 100" ||
      row[columns.variable] !== "Wskaźnik cen towarów i usług konsumpcyjnych" ||
      row[columns.territory] !== "Polska"
    )
      continue;
    if (!/^\d+(?:,\d+)?$/.test(row[columns.value] ?? "")) continue;
    const month = `${row[columns.year]}-${row[columns.month].padStart(2, "0")}`;
    requireValue(!values.has(month), `Duplicate comparison CSV month ${month}`);
    values.set(month, row[columns.value].replace(",", "."));
  }
  return values;
}
