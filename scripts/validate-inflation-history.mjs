import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL, URL } from "node:url";
import {
  SERIES,
  EARLIEST_MONTH,
  addMonths,
  monthsBetween,
  validDate,
  validMonth,
  requireValue,
  datasetVersion,
  parsePublication,
} from "./inflation-source.mjs";

const historyPath = new URL("../src/data/inflation-publications.json", import.meta.url);
const cachePath = new URL("../.cache/inflation-history/", import.meta.url);

export function warsawDate(instant = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(instant)
      .map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function validateInflationHistory(data, asOfDate = warsawDate()) {
  requireValue(validDate(asOfDate), "Invalid valuation date");
  requireValue(data?.schemaVersion === 1 && data.series === SERIES, "Expected CPI_ALL_ITEMS_YOY_BASE_100 schema v1");
  requireValue(validDate(data.preparedForDate) && data.preparedForDate <= asOfDate, "Invalid preparation date");
  requireValue(Array.isArray(data.observations) && data.observations.length > 0, "Missing observations");
  requireValue(Array.isArray(data.rateFixings), "Missing rate-fixing map");
  requireValue(
    data.datasetVersion === datasetVersion(data.observations, data.rateFixings),
    "Dataset content does not match immutable version",
  );
  const ids = new Map();
  const byMonth = new Map();
  const sources = new Set();
  for (const observation of data.observations) {
    const location = observation?.id ?? "observation";
    requireValue(
      observation && !Object.hasOwn(observation, "synthetic"),
      `${location}: synthetic observations are forbidden`,
    );
    requireValue(
      validMonth(observation.dataMonth) && validDate(observation.publicationDate),
      `${location}: invalid month/date`,
    );
    requireValue(
      observation.id === `gus-cpi-${observation.dataMonth}-published-${observation.publicationDate}`,
      `${location}: unstable observation id`,
    );
    requireValue(observation.series === SERIES, `${location}: wrong series`);
    requireValue(
      !ids.has(observation.id) && !byMonth.has(observation.dataMonth),
      `${location}: duplicate/conflicting vintage`,
    );
    requireValue(observation.dataMonth >= EARLIEST_MONTH, `${location}: before supported lower bound`);
    requireValue(
      observation.publicationDate.slice(0, 7) === addMonths(observation.dataMonth, 1),
      `${location}: publication month requires adjudication`,
    );
    requireValue(
      observation.publicationDate <= data.preparedForDate,
      `${location}: publication not yet available at preparation`,
    );
    requireValue(
      typeof observation.index === "string" &&
        /^(?:0|[1-9]\d*)\.\d{1,6}$/.test(observation.index) &&
        /[1-9]/.test(observation.index),
      `${location}: invalid decimal CPI index`,
    );
    requireValue(
      observation.sourceId === `gus-standard-cpi-${observation.dataMonth}` && !sources.has(observation.sourceId),
      `${location}: invalid/duplicate source`,
    );
    const url = new URL(observation.url);
    requireValue(
      url.protocol === "https:" &&
        url.hostname === "stat.gov.pl" &&
        /\/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-.*?,2,\d+\.html$/.test(url.pathname) &&
        !url.search &&
        !url.hash,
      `${location}: expected standard GUS release URL`,
    );
    requireValue(
      typeof observation.locator === "string" && observation.locator.length > 10,
      `${location}: missing series locator`,
    );
    requireValue(
      typeof observation.sha256 === "string" && /^[a-f0-9]{64}$/.test(observation.sha256),
      `${location}: missing source byte hash`,
    );
    requireValue(
      typeof observation.retrievedAt === "string" &&
        /^\d{4}-\d{2}-\d{2}T.*Z$/.test(observation.retrievedAt) &&
        Number.isFinite(Date.parse(observation.retrievedAt)) &&
        observation.retrievedAt.slice(0, 10) >= observation.publicationDate,
      `${location}: invalid retrieval timestamp`,
    );
    requireValue(
      ["table-yoy", "narrative-yoy"].includes(observation.evidence?.kind),
      `${location}: unverified source interpretation`,
    );
    if (observation.evidence.kind === "table-yoy") {
      const roman = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
      const [year, month] = observation.dataMonth.split("-").map(Number);
      requireValue(
        observation.evidence.row === "OGÓŁEM" && observation.evidence.header === `${roman[month - 1]} ${year - 1}=100`,
        `${location}: invalid total-row YoY evidence`,
      );
    } else {
      requireValue(
        ["increase", "decrease"].includes(observation.evidence.direction) &&
          /^\d+\.\d{1,6}$/.test(observation.evidence.reportedChangePct),
        `${location}: invalid narrative evidence`,
      );
      const [integer, fraction] = observation.evidence.reportedChangePct.split(".");
      const scale = 10n ** BigInt(fraction.length);
      const signed = BigInt(integer + fraction) * (observation.evidence.direction === "increase" ? 1n : -1n);
      const expected = `${(100n * scale + signed) / scale}.${((100n * scale + signed) % scale).toString().padStart(fraction.length, "0")}`;
      requireValue(observation.index === expected, `${location}: narrative-to-index conversion differs`);
    }
    ids.set(observation.id, observation);
    byMonth.set(observation.dataMonth, observation);
    sources.add(observation.sourceId);
  }
  requireValue(
    data.discovery?.latestReleaseUrl ===
      [...byMonth.values()].sort((a, b) => a.dataMonth.localeCompare(b.dataMonth)).at(-1).url,
    "Latest discovered publication is missing from manifest",
  );
  const lastMonth = [...byMonth.keys()].sort().at(-1);
  for (const month of monthsBetween(EARLIEST_MONTH, lastMonth))
    requireValue(byMonth.has(month), `Missing CPI month ${month}`);
  const fixings = new Map();
  for (const fixing of data.rateFixings) {
    requireValue(
      validMonth(fixing?.periodStartMonth) && !fixings.has(fixing.periodStartMonth),
      "Invalid/duplicate rate-fixing month",
    );
    const observation = ids.get(fixing.observationId);
    requireValue(
      observation && fixing.periodStartMonth === addMonths(observation.publicationDate.slice(0, 7), 1),
      `Wrong publication-to-period mapping for ${fixing.periodStartMonth}`,
    );
    requireValue(
      fixing.basis === "standard-monthly-release-in-preceding-calendar-month",
      "Missing fixing selection basis",
    );
    fixings.set(fixing.periodStartMonth, fixing.observationId);
  }
  requireValue(fixings.size === ids.size, "Each selected publication must have one explicit rate fixing");
  const requiredPeriods = monthsBetween("2015-11", asOfDate.slice(0, 7));
  for (const month of requiredPeriods)
    requireValue(fixings.has(month), `Missing publication for period starting ${month}`);
  return {
    observations: ids.size,
    rateFixings: fixings.size,
    dataFrom: EARLIEST_MONTH,
    dataThrough: lastMonth,
    requiredThrough: addMonths(asOfDate.slice(0, 7), -2),
  };
}

export function verifyCachedSources(data) {
  for (const observation of data.observations) {
    const path = new URL(observation.sha256 + ".html", cachePath);
    requireValue(existsSync(path), `Missing local source cache for ${observation.id}; run preparation to acquire it`);
    const parsed = parsePublication(readFileSync(path), observation);
    requireValue(
      JSON.stringify(parsed) === JSON.stringify(observation),
      `Source extraction mismatch for ${observation.id}`,
    );
  }
  return data.observations.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2);
    requireValue(
      args.every((arg) => arg === "--with-cache" || /^--as-of=/.test(arg)),
      "Usage: validate-inflation-history.mjs [--as-of=YYYY-MM-DD] [--with-cache]",
    );
    const data = JSON.parse(readFileSync(historyPath, "utf8"));
    const result = validateInflationHistory(data, args.find((arg) => arg.startsWith("--as-of="))?.slice(8));
    const verified = args.includes("--with-cache") ? verifyCachedSources(data) : 0;
    console.log(
      `Validated ${result.observations} real CPI publications ${result.dataFrom}..${result.dataThrough}; ${result.rateFixings} explicit rate fixings; required through ${result.requiredThrough}.${verified ? ` Reparsed ${verified} cached source byte sets.` : " Source hashes identify acquisition bytes; use --with-cache to reparse them."}`,
    );
  } catch (error) {
    console.error(`Invalid inflation history: ${error.message}`);
    process.exitCode = 1;
  }
}
