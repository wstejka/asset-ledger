import { checkGus } from "../../workers/jobs/gus.ts";
import { createScheduledPortfolioHandler } from "../../workers/jobs/index.ts";

import {
  comparisonMarkup,
  comparisonPage,
  comparisonUrl,
  csv,
  html,
  previousRelease,
  release,
} from "./portfolio-jobs-gus.ts";

const scheduled = createScheduledPortfolioHandler((active, day) => {
  let indexRequests = 0;
  return checkGus(active, day, (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === comparisonUrl) {
      return Promise.resolve(new Response(csv, { headers: { "content-type": "application/octet-stream" } }));
    }
    if (url === comparisonPage) {
      return Promise.resolve(
        new Response(comparisonMarkup(comparisonUrl), { headers: { "content-type": "text/html" } }),
      );
    }
    if (url.endsWith("/wskazniki-cen/") && indexRequests++ === 0) {
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          controller.error(new Error("Fixture connection dropped after headers"));
        },
      });
      return Promise.resolve(new Response(body, { headers: { "content-type": "text/html" } }));
    }
    return Promise.resolve(
      new Response(
        url === release ? html : `<a href="${previousRelease}">Poprzednia</a><a href="${release}">Najnowsza</a>`,
        {
          headers: { "content-type": "text/html" },
        },
      ),
    );
  });
});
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
