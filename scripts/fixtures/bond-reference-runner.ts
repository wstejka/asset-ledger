import { seedLookup } from "./bond-catalog.ts";
import type { InflationObservation, PurchaseInput } from "../../src/types.ts";
import { calculatePurchase } from "../../src/lib/bonds/calculate.ts";
import { selectValuationDate, shiftCalendarMonth } from "../../src/lib/bonds/calendar.ts";
import { createInflationResolver } from "../../src/lib/bonds/inflation.ts";

export interface ReferenceCase extends PurchaseInput {
  id: string;
  valuationDate: string;
  inflationObservations: Omit<InflationObservation, "id">[];
}

export interface ReferenceFixtures {
  cases: ReferenceCase[];
  dateSelectionCases: { id: string; instantUtc: string }[];
}

export function runReferenceCases(fixtures: ReferenceFixtures) {
  return {
    cases: fixtures.cases.map((entry) => {
      const { bondType, issue, purchaseDate, quantity, firstYearRate, margin } = entry;
      const observations = entry.inflationObservations.map((observation, i) => ({
        ...observation,
        id: `${entry.id}-${i}`,
      }));
      // F-01 observations carry publication dates. Only this test adapter derives their fixing month.
      const resolver = createInflationResolver({
        datasetVersion: "F-01-test-only",
        observations,
        rateFixings: observations.map((observation) => ({
          periodStartMonth: shiftCalendarMonth(observation.publicationDate.slice(0, 7), 1),
          observationId: observation.id,
        })),
      });
      return {
        id: entry.id,
        result: calculatePurchase(
          { bondType, issue, purchaseDate, quantity, firstYearRate, margin },
          entry.valuationDate,
          resolver,
          seedLookup,
        ),
      };
    }),
    dates: fixtures.dateSelectionCases.map((entry) => ({
      id: entry.id,
      valuationDate: selectValuationDate(entry.instantUtc),
    })),
  };
}
