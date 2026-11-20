import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from "node:fs";
import { Buffer } from "node:buffer";
import { TextDecoder } from "node:util";
import { pathToFileURL, URL } from "node:url";
import { resolve } from "node:path";
import {
  SERIES,
  EARLIEST_MONTH,
  addMonths,
  releaseLinks,
  parsePublication,
  preservePublishedObservations,
  datasetVersion,
  sha256,
  requireValue,
} from "./inflation-source.mjs";
import { warsawDate, validateInflationHistory } from "./validate-inflation-history.mjs";

const cachePath = new URL("../.cache/inflation-history/", import.meta.url);
const outputPath = new URL("../src/data/inflation-publications.json", import.meta.url);
const indexUrl = "https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/";
export const csvUrl =
  "https://stat.gov.pl/download/gfx/portalinformacyjny/pl/defaultstronaopisowa/4741/1/1/miesiecznewskaznikicentowarowiuslugkonsumpcyjnychod1982roku_9.csv";

async function source(url, key, offline) {
  const metadataPath = new URL(key + ".json", cachePath);
  if (existsSync(metadataPath) && (offline || !["index", "csv"].includes(key))) {
    const metadata = JSON.parse(readFileSync(metadataPath, "utf8"));
    requireValue(metadata.url === url, `Cached URL differs for ${key}`);
    const bytes = readFileSync(new URL(metadata.cacheFile, cachePath));
    requireValue(sha256(bytes) === metadata.sha256, `Corrupt source cache ${key}`);
    return { bytes, metadata };
  }
  requireValue(!offline, `Source ${key} is not cached; repeat with network access`);
  const parsed = new URL(url);
  requireValue(
    parsed.protocol === "https:" && parsed.hostname === "stat.gov.pl",
    "Only public GUS HTTPS sources are accepted",
  );
  const response = await fetch(url, { signal: globalThis.AbortSignal.timeout(45000), redirect: "error" });
  requireValue(response.ok, `GUS ${response.status} at ${url}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const hash = sha256(bytes);
  const metadata = {
    url,
    sha256: hash,
    retrievedAt: new Date().toISOString(),
    cacheFile: hash + (key === "csv" ? ".csv" : ".html"),
  };
  writeFileSync(new URL(metadata.cacheFile, cachePath), bytes);
  writeFileSync(metadataPath, JSON.stringify(metadata, null, 2) + "\n");
  return { bytes, metadata };
}

function monthInUrl(url) {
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
  const text = new TextDecoder("windows-1250").decode(bytes);
  const lines = text
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => line.split(";").map((cell) => cell.replace(/^"|"$/g, "").trim()));
  const header = lines.shift();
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

export async function prepareHistory({ offline = false } = {}) {
  mkdirSync(cachePath, { recursive: true });
  const index = await source(indexUrl, "index", offline);
  const latestUrl = releaseLinks(index.bytes.toString("utf8"), indexUrl)[0];
  requireValue(latestUrl, "GUS index has no standard monthly CPI release");
  const latest = await source(latestUrl, latestUrl.match(/,2,(\d+)\.html$/)[1], offline);
  const urls = [...new Set([latestUrl, ...releaseLinks(latest.bytes.toString("utf8"), latestUrl)])]
    .filter((url) => monthInUrl(url) >= EARLIEST_MONTH)
    .sort();
  const acquired = [];
  // Four public requests at a time, with each immutable response cached by its byte hash.
  for (let index = 0; index < urls.length; index += 4) {
    const chunk = await Promise.all(
      urls.slice(index, index + 4).map(async (url) => {
        const found = await source(url, url.match(/,2,(\d+)\.html$/)[1], offline);
        const parsed = parsePublication(found.bytes, found.metadata);
        requireValue(parsed.dataMonth === monthInUrl(url), "Article body and archive URL identify different months");
        return parsed;
      }),
    );
    acquired.push(...chunk);
  }
  const previous = existsSync(outputPath) ? JSON.parse(readFileSync(outputPath, "utf8")) : null;
  const observations = preservePublishedObservations(previous?.observations, acquired);
  const rateFixings = observations.map((observation) => ({
    periodStartMonth: addMonths(observation.publicationDate.slice(0, 7), 1),
    observationId: observation.id,
    basis: "standard-monthly-release-in-preceding-calendar-month",
  }));
  const comparison = await source(csvUrl, "csv", offline);
  const current = parseCsvComparison(comparison.bytes);
  const csvDifferences = observations.flatMap((observation) => {
    const index = current.get(observation.dataMonth);
    const canonical = (value) => (value.includes(".") ? value.replace(/0+$/, "").replace(/\.$/, "") : value);
    return index !== undefined && canonical(index) !== canonical(observation.index)
      ? [
          {
            dataMonth: observation.dataMonth,
            publishedIndex: observation.index,
            currentCsvIndex: index,
            observationId: observation.id,
          },
        ]
      : [];
  });
  const manifest = {
    schemaVersion: 1,
    datasetVersion: datasetVersion(observations, rateFixings),
    series: SERIES,
    preparedForDate:
      previous?.datasetVersion === datasetVersion(observations, rateFixings) ? previous.preparedForDate : warsawDate(),
    discovery: { index: index.metadata, latestReleaseUrl: latestUrl },
    observations,
    rateFixings,
    comparison: {
      source: comparison.metadata,
      csvDifferences,
      rule: "comparison-only; published observations remain unchanged",
    },
  };
  validateInflationHistory(manifest, warsawDate());
  const serialized = JSON.stringify(manifest, null, 2) + "\n";
  const temporaryPath = new URL(`../src/data/.inflation-publications-${process.pid}.tmp`, import.meta.url);
  writeFileSync(temporaryPath, serialized);
  renameSync(temporaryPath, outputPath);
  console.log(
    `Prepared ${observations.length} published observations; ${csvDifferences.length} CSV differences retained without changing historical rates.`,
  );
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    requireValue(
      process.argv.slice(2).every((arg) => arg === "--offline"),
      "Usage: prepare-inflation-history.mjs [--offline]",
    );
    await prepareHistory({ offline: process.argv.includes("--offline") });
  } catch (error) {
    console.error(`Inflation preparation failed: ${error.message}`);
    process.exitCode = 1;
  }
}
