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
