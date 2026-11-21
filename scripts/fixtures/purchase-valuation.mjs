import { fileURLToPath, URL } from "node:url";

const valuationInstants = {
  "daily-cpi": "2027-01-11T23:30:00.000Z",
  amounts: "2022-09-22T22:30:00.000Z",
  "missing-cpi": "2023-06-13T22:30:00.000Z",
};
const dashboard = fileURLToPath(new URL("../../src/pages/dashboard.astro", import.meta.url));
const routes = new Set(
  ["index.ts", "[id].ts"].map((name) =>
    fileURLToPath(new URL(`../../src/pages/api/purchases/${name}`, import.meta.url)),
  ),
);

// This plugin is registered only by the generated local integration config.
export function purchaseValuationFixture(scenario) {
  const instant = valuationInstants[scenario];
  if (!instant && scenario !== "baseline") throw new Error("Unknown purchase valuation fixture");
  const handlerOptions = "{ origin: APP_ORIGIN }";
  return [
    {
      name: "purchase-test-valuation-fixture",
      enforce: "pre",
      transform(source, id) {
        const file = id.split("?")[0];
        if (scenario === "daily-cpi" && file === dashboard && source.includes("const instant = new Date();")) {
          return source.replace("const instant = new Date();", `const instant = new Date(${JSON.stringify(instant)});`);
        }
        if (!routes.has(file)) return;
        if (!source.includes(handlerOptions)) this.error("Could not inject purchase handler test dependencies");
        if (scenario === "daily-cpi") {
          // Writes must satisfy the database's real date guard. Read-only valuation
          // advances to the next period to observe a missing CPI fixing.
          const writeClock = '{ origin: APP_ORIGIN, now: () => new Date("2026-11-20T23:30:00.000Z") }';
          const readClock = `{ origin: APP_ORIGIN, now: () => new Date(${JSON.stringify(instant)}) }`;
          return source
            .replace(handlerOptions, writeClock)
            .replace("handlers.GET(context)", `createPurchaseHandlers(${readClock}).GET(context)`);
        }
        if (scenario === "baseline") {
          return (
            'import { resolveInflation } from "@/lib/bonds/inflation";\n' +
            source.replace(handlerOptions, "{ origin: APP_ORIGIN, resolveCpi: resolveInflation }")
          );
        }
        return source.replace(
          handlerOptions,
          `{ origin: APP_ORIGIN, now: () => new Date(${JSON.stringify(instant)}), resolveCpi: () => null }`,
        );
      },
    },
  ];
}
