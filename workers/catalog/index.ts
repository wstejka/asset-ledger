import { importScheduledCatalog, type CatalogDependencies, type CatalogEnvironment } from "./import.ts";

export function createCatalogScheduled(dependencies: CatalogDependencies = {}) {
  return async (event: { scheduledTime: number }, env: CatalogEnvironment) => {
    if (env.CATALOG_ENABLED === "false") return;
    if (env.CATALOG_ENABLED !== "true") throw new Error("Expected an explicit catalog enable flag");
    const run = await importScheduledCatalog(new Date(event.scheduledTime), env, dependencies);
    // eslint-disable-next-line no-console -- Cron observability; logs contain only run IDs, issue codes and outcomes.
    console.log("Bond catalog run", run);
  };
}

export default { scheduled: createCatalogScheduled() };
