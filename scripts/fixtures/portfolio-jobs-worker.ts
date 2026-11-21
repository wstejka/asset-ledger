import { Buffer } from "node:buffer";
import { checkGus } from "../../workers/jobs/gus.ts";
import { createScheduledPortfolioHandler } from "../../workers/jobs/index.ts";

const release =
  "https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-w-pazdzierniku-2026-r-,2,180.html";
const csv = Buffer.from(
  "U3Bvc/NiIHByZXplbnRhY2ppO05hendhIHptaWVubmVqO0plZG5vc3RrYSB0ZXJ5dG9yaWFsbmE7Um9rO01pZXNpuWM7V2FydG+c5gpBbmFsb2dpY3pueSBtaWVzabljIHBvcHJ6ZWRuaWVnbyByb2t1ID0gMTAwO1dza2GfbmlrIGNlbiB0b3dhcvN3IGkgdXOzdWcga29uc3VtcGN5am55Y2g7UG9sc2thOzIwMjY7MTA7MTAzLDUK",
  "base64",
);
const html = `<h2 class="title">Wskaźniki cen towarów i usług konsumpcyjnych w październiku 2026 r.</h2>
<section class="gray-box block-content"><div class="date">13.11.2026</div>
<p>Ceny towarów i usług konsumpcyjnych w październiku 2026 r. wzrosły o 3,5% w porównaniu z analogicznym miesiącem ub. roku.</p>
<a id="archive"></a></section>`;

const scheduled = createScheduledPortfolioHandler((active, day) =>
  checkGus(active, day, (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.endsWith(".csv")) return Promise.resolve(new Response(csv, { headers: { "content-type": "text/csv" } }));
    return Promise.resolve(
      new Response(url === release ? html : `<a href="${release}">Publikacja</a>`, {
        headers: { "content-type": "text/html" },
      }),
    );
  }),
);
const failed = createScheduledPortfolioHandler((active, day) =>
  checkGus(active, day, () => Promise.resolve(new Response(null, { status: 503 }))),
);

type Event = Parameters<typeof scheduled>[0];
type Env = Parameters<typeof scheduled>[1];

export default {
  scheduled(event: Event, env: Env) {
    return (event.cron === "1 2 * * *" ? failed : scheduled)(event, env);
  },
};
