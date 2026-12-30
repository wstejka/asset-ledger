import { seedCatalog } from "./bond-catalog.ts";
import { fileURLToPath, URL } from "node:url";

const valuationInstants = {
  amounts: "2022-09-22T22:30:00.000Z",
  "missing-cpi": "2023-06-13T22:30:00.000Z",
};
const dashboard = fileURLToPath(new URL("../../src/pages/dashboard.astro", import.meta.url));
const purchaseService = fileURLToPath(new URL("../../src/lib/services/purchases.ts", import.meta.url));
const routes = new Set(
  ["index.ts", "[id].ts"].map((name) =>
    fileURLToPath(new URL(`../../src/pages/api/purchases/${name}`, import.meta.url)),
  ),
);

// This plugin is registered only by the generated local integration config.
export function purchaseValuationFixture(scenario, readInstant) {
  const daily = scenario.startsWith("daily-cpi");
  const instant = daily ? readInstant : valuationInstants[scenario];
  const baseline = scenario === "baseline";
  if (!instant && !baseline) throw new Error("Unknown purchase valuation fixture");
  const handlerOptions = "{ origin: APP_ORIGIN }";
  return [
    {
      name: "purchase-test-valuation-fixture",
      enforce: "pre",
      transform(source, id) {
        const file = id.split("?")[0];
        if (daily && file === dashboard && !id.includes("?")) {
          if (!source.includes("const instant = new Date();")) this.error("Could not inject the CPI dashboard clock");
          return source.replace("const instant = new Date();", `const instant = new Date(${JSON.stringify(instant)});`);
        }
        if (file === purchaseService && !daily) {
          // The legacy purchase suite also runs before the S-07 catalog migration.
          const loadCatalogError = 'if (error) throw new Error("Bond catalog could not be loaded", { cause: error });';
          if (!source.includes(loadCatalogError)) this.error("Could not inject the legacy purchase catalog fixture");
          source = source.replace(
            loadCatalogError,
            `if (error?.code === "PGRST202") return ${JSON.stringify(seedCatalog)};\n  ${loadCatalogError}`,
          );
          const loadError = 'if (error) throw new Error("Approved CPI could not be loaded", { cause: error });';
          const resolver = "createInflationResolver(dataset)";
          if (!source.includes(loadError) || !source.includes(resolver)) {
            this.error("Could not inject purchase CPI fixture");
          }
          // The legacy purchase suite also runs against local databases prepared before S-05.
          const fallback = baseline ? "resolveInflation" : "() => null";
          const compatible = source.replace(
            loadError,
            `if (error?.code === "PGRST202") return purchaseCalculationContext(instant, ${fallback});\n  ${loadError}`,
          );
          return baseline ? compatible : compatible.replace(resolver, "() => null");
        }
        if (!routes.has(file) || baseline) return;
        if (!source.includes(handlerOptions)) this.error("Could not inject purchase handler test dependencies");
        if (daily) {
          const readClock = `{ origin: APP_ORIGIN, now: () => new Date(${JSON.stringify(instant)}) }`;
          if (file.endsWith("/[id].ts")) {
            if (!source.includes("handlers.PATCH(context, context.params.id)"))
              this.error("Could not inject the CPI PATCH clock");
            return source.replace(handlerOptions, readClock);
          }
          if (!source.includes("handlers.GET(context)") || !source.includes("handlers.POST(context)")) {
            this.error("Could not inject the CPI GET and POST clocks");
          }
          // Keep the original creation and replay date independent from GET and PATCH.
          const writeClock = '{ origin: APP_ORIGIN, now: () => new Date("2026-11-20T23:30:00.000Z") }';
          return source
            .replace(handlerOptions, writeClock)
            .replace("handlers.GET(context)", `createPurchaseHandlers(${readClock}).GET(context)`);
        }
        return source.replace(
          handlerOptions,
          `{ origin: APP_ORIGIN, now: () => new Date(${JSON.stringify(instant)}) }`,
        );
      },
    },
  ];
}
