import { checkGus } from "../../workers/jobs/gus.ts";
import { createScheduledPortfolioHandler } from "../../workers/jobs/index.ts";
import { gusResponses, releaseIndex, renamedCsv, septemberConflict } from "./portfolio-jobs-gus.ts";

const scheduled = createScheduledPortfolioHandler((active, day) => {
  const { request } = gusResponses({ file: renamedCsv });
  let indexRequests = 0;
  return checkGus(active, day, (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === releaseIndex && indexRequests++ === 0) {
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          controller.error(new Error("Fixture connection dropped after headers"));
        },
      });
      return Promise.resolve(new Response(body, { headers: { "content-type": "text/html" } }));
    }
    return request(input, init);
  });
});
const failed = createScheduledPortfolioHandler((active, day) =>
  checkGus(active, day, () => Promise.resolve(new Response(null, { status: 503 }))),
);

type Event = Parameters<typeof scheduled>[0];
type Env = Parameters<typeof scheduled>[1];

// workerd exposes the scheduled event outcome, not the rejected promise's message.
// Return ok only when both the exact source conflict and its classification were seen.
async function verifyConflict(event: Event, env: Env) {
  const evidence = { rejectedIndex: false };
  const conflict = createScheduledPortfolioHandler(async (active, day) => {
    try {
      return await checkGus(active, day, septemberConflict());
    } catch (error) {
      evidence.rejectedIndex =
        error instanceof Error &&
        error.message === "Refusing to overwrite published gus-cpi-2026-09-published-2026-10-14.index";
      throw error;
    }
  });
  try {
    await conflict(event, env);
  } catch (error) {
    if (
      evidence.rejectedIndex &&
      error instanceof Error &&
      error.message === "Daily portfolio job failed: invalid_source"
    )
      return;
    throw error;
  }
  throw new Error("Expected conflicting September publication to fail");
}

export default {
  scheduled(event: Event, env: Env) {
    if (event.cron === "2 2 * * *") return verifyConflict(event, env);
    return (event.cron === "1 2 * * *" ? failed : scheduled)(event, env);
  },
};
