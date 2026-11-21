import { Buffer } from "node:buffer";
import {
  addMonths,
  monthInUrl,
  parseCsvComparison,
  parsePublication,
  preservePublishedObservations,
  releaseLinks,
  sha256,
} from "../../scripts/inflation-source.mjs";
import { cpiContentVersion, parseApprovedCpi, type ApprovedCpi } from "../../src/lib/bonds/approved-cpi.ts";

const releaseIndex = "https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/";
const comparisonCsv =
  "https://stat.gov.pl/download/gfx/portalinformacyjny/pl/defaultstronaopisowa/4741/1/1/miesiecznewskaznikicentowarowiuslugkonsumpcyjnychod1982roku_9.csv";
async function backoff(retryAfter?: string | null): Promise<void> {
  const delay =
    retryAfter && /^\d+$/.test(retryAfter)
      ? Number(retryAfter) * 1000
      : retryAfter
        ? Date.parse(retryAfter) - Date.now()
        : NaN;
  await new Promise((resolve) =>
    setTimeout(resolve, Number.isFinite(delay) ? Math.min(2000, Math.max(200, delay)) : 250),
  );
}

const maxBodyBytes = 4 * 1024 * 1024;

export class GusUnavailable extends Error {}

function acceptedUrl(value: string): URL {
  const url = new URL(value);
  if (url.origin !== "https://stat.gov.pl" || url.username || url.password || url.search || url.hash) {
    throw new Error("Unexpected GUS source URL");
  }
  return url;
}

async function publicBody(url: string, kind: "html" | "csv", request: typeof fetch): Promise<Buffer> {
  const address = acceptedUrl(url);
  for (let attempt = 0; attempt < 2; attempt++) {
    let response: Response;
    try {
      response = await request(address, { redirect: "manual", signal: AbortSignal.timeout(8000) });
    } catch {
      if (attempt === 1) throw new GusUnavailable("GUS request failed");
      await backoff();
      continue;
    }
    if (response.status === 429 || response.status >= 500) {
      await response.body?.cancel();
      if (attempt === 1) throw new GusUnavailable("GUS unavailable");
      await backoff(response.headers.get("retry-after"));
      continue;
    }
    if (!response.ok || (response.url && acceptedUrl(response.url).href !== address.href)) {
      await response.body?.cancel();
      throw new Error("Unexpected GUS response status or final URL");
    }
    const contentType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    const allowed = kind === "html" ? ["text/html"] : ["text/csv", "application/csv", "application/octet-stream"];
    if (
      !contentType ||
      !allowed.includes(contentType) ||
      !response.body ||
      Number(response.headers.get("content-length")) > maxBodyBytes
    ) {
      await response.body?.cancel();
      throw new Error("Unexpected GUS content type or length");
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const next = await reader.read();
        if (next.done) break;
        bytes += next.value.byteLength;
        if (bytes > maxBodyBytes) {
          await reader.cancel();
          throw new Error("GUS response exceeds body limit");
        }
        chunks.push(next.value);
      }
    } finally {
      reader.releaseLock();
    }
    return Buffer.concat(chunks, bytes);
  }
  throw new GusUnavailable("GUS unavailable");
}

function html(bytes: Buffer): string {
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

async function publication(url: string, request: typeof fetch) {
  const bytes = await publicBody(url, "html", request);
  html(bytes);
  const result = parsePublication(bytes, { url, sha256: sha256(bytes), retrievedAt: new Date().toISOString() });
  if (result.dataMonth !== monthInUrl(url)) throw new Error("GUS publication does not match its URL");
  return { result, bytes };
}

export interface GusCheck {
  dataset: ApprovedCpi;
  content: string | null;
}
export type CheckGus = (active: ApprovedCpi, valuationDate: string) => Promise<GusCheck>;

export async function checkGus(active: ApprovedCpi, valuationDate: string, request = fetch): Promise<GusCheck> {
  const index = await publicBody(releaseIndex, "html", request);
  const latestUrl: string | undefined = releaseLinks(html(index), releaseIndex)[0];
  const lastMonth = active.observations.at(-1)?.dataMonth;
  if (!latestUrl || !lastMonth) throw new Error("Missing latest GUS publication");
  const latest = await publication(latestUrl, request);
  if (latest.result.dataMonth < lastMonth || latest.result.publicationDate > valuationDate) {
    throw new Error("Unexpected latest GUS publication date");
  }

  const incoming = [latest.result];
  if (latest.result.dataMonth > addMonths(lastMonth, 1)) {
    const archive = new Map<string, string>();
    for (const url of releaseLinks(html(latest.bytes), latestUrl)) {
      const dataMonth = monthInUrl(url);
      if (!dataMonth || dataMonth <= lastMonth || dataMonth >= latest.result.dataMonth) continue;
      if (archive.has(dataMonth)) throw new Error("Ambiguous publication in GUS archive");
      archive.set(dataMonth, url);
    }
    for (let month = addMonths(lastMonth, 1); month < latest.result.dataMonth; month = addMonths(month, 1)) {
      const url = archive.get(month);
      if (!url) throw new Error("Gap in GUS publication history");
      incoming.push((await publication(url, request)).result);
    }
  }

  const comparison = parseCsvComparison(await publicBody(comparisonCsv, "csv", request));
  const normalize = (value: string) => value.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
  for (const item of incoming) {
    const compared = comparison.get(item.dataMonth);
    if (!compared) throw new Error("GUS comparison table is missing the publication month");
    if (typeof item.index !== "string") throw new Error("Invalid GUS publication index");
    // The dated release is authoritative under D8. The table can show a revised number.
    if (normalize(compared) !== normalize(item.index)) {
      // eslint-disable-next-line no-console -- Record only the public GUS publication month.
      console.info("GUS CPI table differs from dated release", item.dataMonth);
    }
  }

  const observations = preservePublishedObservations(active.observations, incoming);
  if (observations.length === active.observations.length) return { dataset: active, content: null };
  const rateFixings = observations.map((item: ApprovedCpi["observations"][number]) => ({
    periodStartMonth: addMonths(item.dataMonth, 2),
    observationId: item.id,
    basis: "standard-monthly-release-in-preceding-calendar-month",
  }));
  const content = JSON.stringify({ observations, rateFixings });
  const { dataset } = await parseApprovedCpi({
    datasetVersion: await cpiContentVersion(content),
    content,
    lastSourceCheckAt: null,
    latestRun: null,
  });
  return { dataset, content };
}
