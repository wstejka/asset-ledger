import { ELEMENT_NODE, parse, renderSync, type DocumentNode } from "ultrahtml";
import { querySelectorAll } from "ultrahtml/selector";
import { isCalendarDate } from "../../src/lib/bonds/calendar.ts";
import { MAX_LETTER_BYTES } from "./letters.ts";

const mfOffer = "https://www.gov.pl/web/finanse/biezaca-oferta2";
const newsHomepage = "https://www.obligacjeskarbowe.pl/";
const monthNames = [
  "styczeń",
  "luty",
  "marzec",
  "kwiecień",
  "maj",
  "czerwiec",
  "lipiec",
  "sierpień",
  "wrzesień",
  "październik",
  "listopad",
  "grudzień",
];
const monthGenitives = [
  "stycznia",
  "lutego",
  "marca",
  "kwietnia",
  "maja",
  "czerwca",
  "lipca",
  "sierpnia",
  "września",
  "października",
  "listopada",
  "grudnia",
];
const maxHtmlBytes = 1_500_000;
const letterId = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
const mfLetterPath = new RegExp(`^/attachment/${letterId}$`);
const bondLetterPath = new RegExp(`^/media_files/${letterId}\\.pdf$`);
const issuePattern = /^(EDO|ROS|ROD)(0[1-9]|1[0-2])[0-9]{2}$/;

type Fetch = typeof fetch;
export type SourceFailure = "unavailable" | "format_changed";

export class CatalogSourceError extends Error {
  public readonly code: SourceFailure;

  public constructor(code: SourceFailure) {
    super(`Catalog source ${code}`);
    this.code = code;
  }
}

interface AdvertisedIssue {
  issue: string;
  letterLink?: { url: string } | { error: "format_changed" };
  firstYearRate?: string;
  margin?: string;
}

export interface MonthlyOffer {
  month: string;
  issues: AdvertisedIssue[];
}

export function officialLetterUrl(value: string): URL {
  const url = URL.parse(value);
  if (
    url?.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.search ||
    url.hash ||
    !(
      (url.hostname === "www.gov.pl" && mfLetterPath.test(url.pathname)) ||
      (url.hostname === "www.obligacjeskarbowe.pl" && bondLetterPath.test(url.pathname))
    )
  ) {
    throw new CatalogSourceError("format_changed");
  }
  return url;
}

async function readBounded(response: Response, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  const declared = Number(response.headers.get("Content-Length"));
  if (declared > limit || !response.body) {
    await response.body?.cancel();
    throw new CatalogSourceError("format_changed");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  try {
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      byteLength += chunk.value.byteLength;
      if (byteLength > limit) {
        await reader.cancel();
        throw new CatalogSourceError("format_changed");
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function requestBytes(request: Fetch, url: URL, kind: "html" | "pdf", missingAllowed = false) {
  const mime = kind === "html" ? "text/html" : "application/pdf";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await request(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(8_000),
        headers: { Accept: mime },
      });
      if ((response.url && response.url !== url.href) || (response.status >= 300 && response.status < 400)) {
        await response.body?.cancel();
        throw new CatalogSourceError("format_changed");
      }
      if (!response.ok) {
        await response.body?.cancel();
        if (missingAllowed && (response.status === 404 || response.status === 410)) return null;
        if ((response.status === 429 || response.status >= 500) && attempt === 0) continue;
        throw new CatalogSourceError("unavailable");
      }
      if (response.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== mime) {
        await response.body?.cancel();
        throw new CatalogSourceError("format_changed");
      }
      return await readBounded(response, kind === "html" ? maxHtmlBytes : MAX_LETTER_BYTES);
    } catch (error) {
      if (error instanceof CatalogSourceError) throw error;
      if (attempt === 1) throw new CatalogSourceError("unavailable");
    }
  }
  throw new CatalogSourceError("unavailable");
}

async function htmlAt(request: Fetch, url: URL, missingAllowed = false) {
  const bytes = await requestBytes(request, url, "html", missingAllowed);
  if (!bytes) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new CatalogSourceError("format_changed");
  }
}

const namedEntities = new Map(Object.entries({ nbsp: " ", amp: "&", oacute: "ó", Oacute: "Ó" }));

function htmlText(html: string) {
  return html
    .replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/giu, " ")
    .replace(/<[^>]+>/gu, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/giu, (entity, name: string) => {
      if (!name.startsWith("#")) return namedEntities.get(name) ?? entity;
      const code = name[1].toLowerCase() === "x" ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
      if (!Number.isSafeInteger(code) || code > 0x10ffff || code < 0) return entity;
      return String.fromCodePoint(code);
    })
    .normalize("NFC")
    .replace(/[\s\u200b]+/gu, " ")
    .trim();
}

function htmlAnchors(html: string) {
  return Array.from(html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/giu), ([, attributes, body]) => ({
    href: /(?:^|\s)href\s*=\s*["']([^"']+)["']/iu.exec(attributes)?.[1],
    text: htmlText(body),
  }));
}

function resolveLink(href: string | undefined, base: string) {
  const url = href ? URL.parse(href, base) : null;
  if (!url) throw new CatalogSourceError("format_changed");
  return officialLetterUrl(url.href);
}

function monthOf(name: string, year: string, names: string[]) {
  const index = names.indexOf(name.toLowerCase());
  const month = `${year}-${String(index + 1).padStart(2, "0")}`;
  if (!isCalendarDate(`${month}-01`)) throw new CatalogSourceError("format_changed");
  return month;
}

function uniqueCodes(value: string) {
  return [...new Set(value.match(/\b(?:EDO|ROS|ROD)(?:0[1-9]|1[0-2])[0-9]{2}\b/gu))];
}

function checkCodes(codes: string[], month: string) {
  for (const code of codes) {
    const term = code.startsWith("EDO") ? 10 : code.startsWith("ROS") ? 6 : 12;
    if (code.slice(3, 5) !== month.slice(5) || Number(code.slice(5)) !== (Number(month.slice(0, 4)) + term) % 100) {
      throw new CatalogSourceError("format_changed");
    }
  }
  if (!codes.length || new Set(codes.map((code) => code.slice(0, 3))).size !== codes.length) {
    throw new CatalogSourceError("format_changed");
  }
}

function normalizeOfferRate(value: string) {
  return value.includes(",") ? value.replace(/0+$/u, "").replace(/,$/u, "").replace(",", ".") : value;
}

function mfLetterLink(links: ReturnType<typeof htmlAnchors>, month: string): AdvertisedIssue["letterLink"] {
  const link = links.at(0);
  if (!link) return undefined;
  const label = /^([\p{L}]+) (\d{4}) List emisyjny/iu.exec(link.text);
  if (links.length > 1 || !label) return { error: "format_changed" };
  try {
    if (monthOf(label[1], label[2], monthNames) === month) {
      return { url: resolveLink(link.href, mfOffer).href };
    }
  } catch (error) {
    if (!(error instanceof CatalogSourceError)) throw error;
  }
  return { error: "format_changed" };
}

export function parseMfOffer(html: string): MonthlyOffer {
  const plain = htmlText(html);
  const heading = /Oferta na ([\p{L}]+) (\d{4}) r\./iu.exec(plain);
  const sales = /w ofercie Ministerstwa Finansów znajdują się obligacje\s*:(.+?)Na czym polega zamiana/iu.exec(plain);
  if (!heading || !sales) throw new CatalogSourceError("format_changed");
  const month = monthOf(heading[1], heading[2], monthNames);
  const codes = uniqueCodes(sales[1]);
  checkCodes(codes, month);
  const links = htmlAnchors(html).filter(({ text }) => /\blist emisyjny\b/iu.test(text));
  if (links.length > 24) throw new CatalogSourceError("format_changed");

  return {
    month,
    issues: codes.map((issue, index) => {
      const matching = links.filter(({ text }) => uniqueCodes(text).includes(issue));
      const start = sales[1].indexOf(issue) + issue.length;
      const next = codes.at(index + 1);
      const description = sales[1].slice(start, next ? sales[1].indexOf(next, start) : undefined);
      const first = /w pierwszym,? rocznym okresie odsetkowym[^.%]{0,120}? (\d{1,4}(?:,\d{1,6})?)\s*%/iu.exec(
        description,
      );
      const margin = /marży w wysokości (\d{1,4}(?:,\d{1,6})?)\s*%/iu.exec(description);
      return {
        issue,
        letterLink: mfLetterLink(matching, month),
        firstYearRate: first ? normalizeOfferRate(first[1]) : undefined,
        margin: margin ? normalizeOfferRate(margin[1]) : undefined,
      };
    }),
  };
}

export function parseEarlyOffers(html: string): MonthlyOffer[] {
  const document = parse(html) as DocumentNode;
  const listings = querySelectorAll(document, ".article-box__listing").filter((node) => node.type === ELEMENT_NODE);
  if (!listings.length) throw new CatalogSourceError("format_changed");
  const announcements = listings.flatMap((listing) => listing.children);
  const result = new Map<string, MonthlyOffer>();
  for (const announcement of announcements) {
    const line = htmlText(renderSync(announcement));
    if (!/\brozpoczyna się sprzedaż obligacji\b/iu.test(line)) continue;
    const match = /\bZ dniem (\d{1,2}) ([\p{L}]+) (\d{4}) r\. rozpoczyna się sprzedaż obligacji\s*:(.+)$/iu.exec(line);
    if (!match) throw new CatalogSourceError("format_changed");
    const month = monthOf(match[2], match[3], monthGenitives);
    if (!isCalendarDate(`${month}-${match[1].padStart(2, "0")}`)) throw new CatalogSourceError("format_changed");
    const codes = uniqueCodes(match[4]);
    checkCodes(codes, month);
    const earlier = result.get(month);
    if (
      earlier &&
      earlier.issues
        .map(({ issue }) => issue)
        .sort()
        .join(",") !== codes.toSorted().join(",")
    ) {
      throw new CatalogSourceError("format_changed");
    }
    result.set(month, { month, issues: codes.map((issue) => ({ issue })) });
    if (result.size > 4) throw new CatalogSourceError("format_changed");
  }
  return [...result.values()];
}

function parseMonthlySections(html: string): MonthlyOffer[] {
  const links = htmlAnchors(html).filter(({ text }) => /\blist emisyjny\b/iu.test(text));
  const offers: MonthlyOffer[] = [];
  for (const section of html.split(/<h3\b[^>]*>/iu).slice(1)) {
    const title = htmlText(section.split(/<\/h3>/iu)[0]);
    const heading = /^Oferta oszczędnościowych obligacji skarbowych [-–] (\p{L}+) (\d{4}) r\.$/iu.exec(title);
    if (!heading) continue;
    const month = monthOf(heading[1], heading[2], monthNames);
    if (offers.some((o) => o.month === month) || offers.length >= 3 || links.length > 32)
      throw new CatalogSourceError("format_changed");
    const issues: AdvertisedIssue[] = [];
    for (const block of section.split(/<h4\b[^>]*>/iu).slice(1)) {
      const [label, details = ""] = block.split(/<\/h4>/iu);
      const match = /^\d+-letnie .*\b((?:EDO|ROS|ROD)\d{4})$/u.exec(htmlText(label));
      if (!match) continue;
      const issue = match[1];
      const text = htmlText(details);
      const first = /Pierwszy roczny okres odsetkowy:\s*(\d{1,4}(?:,\d{1,6})?)\s*%/iu.exec(text);
      const margin = /suma stałej marży (\d{1,4}(?:,\d{1,6})?)\s*% i inflacji/iu.exec(text);
      if (!first || !margin) throw new CatalogSourceError("format_changed");
      issues.push({
        issue,
        firstYearRate: normalizeOfferRate(first[1]),
        margin: normalizeOfferRate(margin[1]),
        letterLink: mfLetterLink(
          links.filter((l) => uniqueCodes(l.text).includes(issue)),
          month,
        ),
      });
    }
    checkCodes(
      issues.map((i) => i.issue),
      month,
    );
    offers.push({ month, issues });
  }
  return offers;
}

export async function currentOffers(request: Fetch) {
  const html = (await htmlAt(request, new URL(mfOffer))) ?? "";
  const sections = parseMonthlySections(html);
  return sections.length ? sections : [parseMfOffer(html)];
}

export async function earlyOffers(request: Fetch) {
  const html = (await htmlAt(request, new URL(newsHomepage))) ?? "";
  if (!html.includes("RecentNews-")) return parseEarlyOffers(html);
  const links = htmlAnchors(html).filter((a) => /rozpoczyna się sprzedaż obligacji/iu.test(a.text));
  if (links.length > 4) throw new CatalogSourceError("format_changed");
  const offers: MonthlyOffer[] = [];
  for (const { href, text } of links) {
    if (!href || !/^\/aktualnosci\/[a-z0-9-]+\/?$/u.test(href)) throw new CatalogSourceError("format_changed");
    const article = await htmlAt(request, new URL(href, newsHomepage));
    const main = /<main\b[^>]*>([\s\S]+?)<\/main>/iu.exec(article ?? "");
    const heading = /Z dniem (\d{1,2}) (\p{L}+) (\d{4}) r\. rozpoczyna się sprzedaż obligacji:/iu.exec(text);
    if (!main || !heading) throw new CatalogSourceError("format_changed");
    const body = htmlText(main[1]);
    if (!body.includes(heading[0])) throw new CatalogSourceError("format_changed");
    const month = monthOf(heading[2], heading[3], monthGenitives);
    if (!isCalendarDate(month + "-" + heading[1].padStart(2, "0")) || offers.some((o) => o.month === month))
      throw new CatalogSourceError("format_changed");
    const codes = uniqueCodes(body.replace(/\b(EDO|ROS|ROD)\s+(\d{4})\b/gu, "$1$2"));
    checkCodes(codes, month);
    offers.push({ month, issues: codes.map((issue) => ({ issue })) });
  }
  return offers;
}
export async function issueLetterUrl(request: Fetch, issue: string) {
  if (!issuePattern.test(issue)) throw new CatalogSourceError("format_changed");
  const page = new URL(`/listy-emisyjne/?id=${issue.toLowerCase()}`, newsHomepage);
  const html = await htmlAt(request, page, true);
  if (!html) return null;
  const plain = htmlText(html);
  const found = /List emisyjny obligacji ((?:EDO|ROS|ROD)\d{4})/u.exec(plain)?.[1];
  if (!found && /\bfilter-block__content\b/u.test(html)) return null;
  if (found !== issue) throw new CatalogSourceError("format_changed");
  const links = htmlAnchors(html).filter(({ text }) => /^Pobierz list emisyjny PDF$/iu.test(text));
  if (links.length === 0) return null;
  if (links.length !== 1) throw new CatalogSourceError("format_changed");
  return resolveLink(links[0].href, newsHomepage);
}

export async function downloadLetter(request: Fetch, url: URL) {
  return requestBytes(request, officialLetterUrl(url.href), "pdf", true);
}
