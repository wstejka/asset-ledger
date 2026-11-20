import { fileURLToPath, URL } from "node:url";

const valuationInstants = {
  amounts: "2022-09-22T22:30:00.000Z",
  "missing-cpi": "2023-06-13T22:30:00.000Z",
};
const routes = new Set(
  ["index.ts", "[id].ts"].map((name) =>
    fileURLToPath(new URL(`../../src/pages/api/purchases/${name}`, import.meta.url)),
  ),
);

// This plugin is registered only by the generated local integration config.
export function purchaseValuationFixture(scenario) {
  if (scenario === "baseline") return [];
  const instant = valuationInstants[scenario];
  if (!instant) throw new Error("Unknown purchase valuation fixture");
  const handlerOptions = "{ origin: APP_ORIGIN }";
  return [
    {
      name: "purchase-test-valuation-fixture",
      enforce: "pre",
      transform(source, id) {
        if (!routes.has(id.split("?")[0])) return;
        if (!source.includes(handlerOptions)) this.error("Could not inject purchase handler test dependencies");
        return source.replace(
          handlerOptions,
          `{ origin: APP_ORIGIN, now: () => new Date(${JSON.stringify(instant)}), resolveCpi: () => null }`,
        );
      },
    },
  ];
}
