import { createScheduledPortfolioHandler } from "../../../workers/jobs/index.ts";

// CPI ingestion has its own real-workerd tests. Keep this run on the approved CPI dataset.
const run = createScheduledPortfolioHandler((dataset) => Promise.resolve({ dataset, content: null }));
type Environment = Parameters<typeof run>[1];

export default {
  async fetch(request: Request, env: Environment) {
    try {
      const scheduledTime = Date.parse(await request.text());
      await run({ scheduledTime, cron: "0 2 * * *" }, env);
      return new Response(null, { status: 204 });
    } catch (error) {
      return new Response(error instanceof Error ? error.message : "Portfolio job failed", { status: 500 });
    }
  },
};
