import { Buffer } from "node:buffer";

export const release =
  "https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-w-pazdzierniku-2026-r-,2,180.html";
export const csv = Buffer.from(
  "U3Bvc/NiIHByZXplbnRhY2ppO05hendhIHptaWVubmVqO0plZG5vc3RrYSB0ZXJ5dG9yaWFsbmE7Um9rO01pZXNpuWM7V2FydG+c5gpBbmFsb2dpY3pueSBtaWVzabljIHBvcHJ6ZWRuaWVnbyByb2t1ID0gMTAwO1dza2GfbmlrIGNlbiB0b3dhcvN3IGkgdXOzdWcga29uc3VtcGN5am55Y2g7UG9sc2thOzIwMjY7MTA7MTAzLDUK",
  "base64",
);
export const html = `<h2 class="title">Wskaźniki cen towarów i usług konsumpcyjnych w październiku 2026 r.</h2>
<section class="gray-box block-content"><div class="date">13.11.2026</div>
<p>Ceny towarów i usług konsumpcyjnych w październiku 2026 r. wzrosły o 3,5% w porównaniu z analogicznym miesiącem ub. roku.</p>
<a id="archive"></a></section>`;

export const previousRelease = release.replace("pazdzierniku", "wrzesniu").replace(",180.html", ",179.html");

export const comparisonPage =
  "https://publikacje.new.stat.gov.pl/portal-publikacje/miesieczne-wskazniki-cen-towarow-i-uslug-konsumpcyjnych-od-1982-r";
export const comparisonUrl =
  "https://publikacje.new.stat.gov.pl/sites/default/files/2026-11/miesieczne_wskazniki_cen_towarow_i_uslug_konsumpcyjnych_od_1982_roku.csv";
export const comparisonMarkup = (...urls: string[]) =>
  urls
    .map(
      (url) => `<a href="/file/test/download?token=fixture">
  <span class="file-ext">csv</span>
  <span class="file-url d-none">${url}</span>
</a>`,
    )
    .join("");

export const releaseIndex = "https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/";
export const renamedCsv = comparisonUrl.replace(".csv", "_2.csv");

export function gusResponses({
  file = comparisonUrl,
  files = [file, file, file.replace("stat.gov.pl", "evil.test")],
  article = html,
  table = csv,
}: { file?: string; files?: string[]; article?: string; table?: typeof csv } = {}) {
  const visited: string[] = [];
  const request: typeof fetch = (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    visited.push(url);
    const page = (body: string) => Promise.resolve(new Response(body, { headers: { "content-type": "text/html" } }));
    switch (url) {
      case releaseIndex:
        return page(`<a href="${previousRelease}">Poprzednia</a><a href="${release}">Najnowsza</a>`);
      case release:
        return page(article);
      case comparisonPage:
        return page(comparisonMarkup(...files));
      case file:
        return Promise.resolve(
          new Response(new Uint8Array(table), { headers: { "content-type": "application/octet-stream" } }),
        );
      default:
        throw new Error(`Unexpected GUS fixture URL ${url}`);
    }
  };
  return { request, visited };
}

// Same publication identity as the September seed (104.1), but a conflicting dated index.
export function septemberConflict() {
  const september = previousRelease.replace("-w-wrzesniu-", "-we-wrzesniu-");
  const article = html.replaceAll("w październiku", "we wrześniu").replace("13.11.2026", "14.10.2026");
  const table = Buffer.from(csv.toString("latin1").replace(";10;103,5", ";09;103,5"), "latin1");
  const { request } = gusResponses({ table });
  const page = (body: string) => new Response(body, { headers: { "content-type": "text/html" } });
  const fetchConflict: typeof fetch = (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === releaseIndex) return Promise.resolve(page(`<a href="${september}">Wrzesień</a>`));
    if (url === september) return Promise.resolve(page(article));
    return request(input, init);
  };
  return fetchConflict;
}
