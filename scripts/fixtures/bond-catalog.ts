import seed from "../../src/data/bond-issues.json" with { type: "json" };
import { bondCatalogLookup, parseBondCatalog } from "../../src/lib/bonds/catalog.ts";

export const seedCatalog = parseBondCatalog({
  issues: seed.issues.map(({ issue, bondType, ruleGroupId, termYears, saleStart, saleEnd }) => ({
    issue,
    bondType,
    ruleGroupId,
    termYears,
    saleStart,
    saleEnd,
    descriptiveName: null,
    firstYearRate: null,
    margin: null,
  })),
});
export const seedLookup = bondCatalogLookup(seedCatalog);
