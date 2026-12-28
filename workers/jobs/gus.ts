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

const releaseOrigin = "https://stat.gov.pl";
const releaseIndex = `${releaseOrigin}/obszary-tematyczne/ceny-handel/wskazniki-cen/`;
const comparisonOrigin = "https://publikacje.new.stat.gov.pl";
const comparisonPage = `${comparisonOrigin}/portal-publikacje/miesieczne-wskazniki-cen-towarow-i-uslug-konsumpcyjnych-od-1982-r`;
const comparisonCsvPath =
  /^\/sites\/default\/files\/\d{4}-(?:0[1-9]|1[0-2])\/miesieczne_wskazniki_cen_towarow_i_uslug_konsumpcyjnych_od_1982_roku(?:_\d+)?\.csv$/;
type GusOrigin = typeof releaseOrigin | typeof comparisonOrigin;
async function backoff(retryAfter?: string | null): Promise<void> {
  const delay =
    retryAfter && /^\d+$/.test(retryAfter)
      ? Number(retryAfter) * 1000
      : retryAfter
        ? Date.parse(retryAfter) - Date.now()
        : NaN;
  if (delay > 2000) throw new GusUnavailable("GUS Retry-After exceeds the retry budget");
  await new Promise((resolve) => setTimeout(resolve, Number.isNaN(delay) ? 250 : Math.max(200, delay)));
}

const maxBodyBytes = 4 * 1024 * 1024;

export class GusUnavailable extends Error {}

function acceptedUrl(value: string, origin: GusOrigin): URL {
  const url = new URL(value);
  if (url.origin !== origin || url.username || url.password || url.search || url.hash) {
    throw new Error("Unexpected GUS source URL");
  }
  return url;
}

async function readBody(body: ReadableStream<Uint8Array>): Promise<Buffer> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const next = await reader.read().catch((cause: unknown) => {
        throw new GusUnavailable("GUS response stream failed", { cause });
      });
      if (next.done) return Buffer.concat(chunks, bytes);
      bytes += next.value.byteLength;
      if (bytes > maxBodyBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error("GUS response exceeds body limit");
      }
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
}

async function publicBody(
  url: string,
  kind: "html" | "csv",
  request: typeof fetch,
  origin: GusOrigin = releaseOrigin,
): Promise<Buffer> {
  const address = acceptedUrl(url, origin);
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
      await response.body?.cancel().catch(() => undefined);
      if (attempt === 1) throw new GusUnavailable("GUS unavailable");
      await backoff(response.headers.get("retry-after"));
      continue;
    }
    if (!response.ok || (response.url && response.url !== address.href)) {
      await response.body?.cancel().catch(() => undefined);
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
      await response.body?.cancel().catch(() => undefined);
      throw new Error("Unexpected GUS content type or length");
    }
    try {
      return await readBody(response.body);
    } catch (error) {
      if (!(error instanceof GusUnavailable) || attempt === 1) throw error;
      await backoff();
    }
  }
  throw new GusUnavailable("GUS unavailable");
}

function html(bytes: Buffer): string {
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

function comparisonFileUrl(page: Buffer): string {
  const candidates = new Set<string>();
  for (const [, attributes, content] of html(page).matchAll(/<span\b([^>]*)>([^<]*)<\/span\s*>/gi)) {
    const classes = /(?:^|\s)class\s*=\s*(["'])(.*?)\1/i.exec(attributes)?.[2];
    if (!classes?.split(/\s+/).includes("file-url")) continue;
    const candidate = content.trim();
    if (
      candidate.startsWith(`${comparisonOrigin}/`) &&
      comparisonCsvPath.test(candidate.slice(comparisonOrigin.length))
    ) {
      candidates.add(candidate);
    }
  }
  if (!candidates.size) throw new Error("Missing official GUS comparison CSV");
  if (candidates.size !== 1) throw new Error("Ambiguous official GUS comparison CSV");
  return [...candidates][0];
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
export type CheckGus = (active: ApprovedCpi, valuationDate: string, request: typeof fetch) => Promise<GusCheck>;

function latestReleaseUrl(index: Buffer): string {
  let latestMonth = "";
  let latestUrl: string | undefined;
  let ambiguous = false;
  for (const url of releaseLinks(html(index), releaseIndex)) {
    const month = monthInUrl(url);
    if (!month || month < latestMonth) continue;
    ambiguous = month === latestMonth;
    latestMonth = month;
    latestUrl = url;
  }
  if (!latestUrl) throw new Error("Missing latest GUS publication");
  if (ambiguous) throw new Error("Ambiguous latest GUS publication");
  return latestUrl;
}

export async function checkGus(active: ApprovedCpi, valuationDate: string, request = fetch): Promise<GusCheck> {
  const latestUrl = latestReleaseUrl(await publicBody(releaseIndex, "html", request));
  const lastMonth = active.observations.at(-1)?.dataMonth;
  if (!lastMonth) throw new Error("Missing active CPI publication");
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

  const comparisonPageBytes = await publicBody(comparisonPage, "html", request, comparisonOrigin);
  const comparisonUrl = comparisonFileUrl(comparisonPageBytes);
  const comparison = parseCsvComparison(await publicBody(comparisonUrl, "csv", request, comparisonOrigin));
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
