import manifest from "../../data/inflation-publications.json" with { type: "json" };
import type { InflationDataset, InflationResolver } from "../../types.ts";
import { assertCalendarDate, shiftCalendarMonth } from "./calendar.ts";
import { decimalFraction } from "./exact-arithmetic.ts";

export const INFLATION_DATASET_VERSION = manifest.datasetVersion;

/** Explicit rate fixings preserve the original publication even after data-month revisions. */
export function createInflationResolver(dataset: InflationDataset): InflationResolver {
  const observations = new Map(dataset.observations.map((observation) => [observation.id, observation]));
  if (observations.size !== dataset.observations.length) throw new Error("Duplicate CPI observation id");
  const fixings = new Map<string, string>();
  for (const fixing of dataset.rateFixings) {
    assertCalendarDate(`${fixing.periodStartMonth}-01`);
    if (fixings.has(fixing.periodStartMonth)) throw new Error("Duplicate CPI rate fixing");
    const observation = observations.get(fixing.observationId);
    if (!observation) throw new Error("CPI rate fixing references an unknown observation");
    assertCalendarDate(observation.publicationDate);
    assertCalendarDate(`${observation.dataMonth}-01`);
    if (observation.publicationDate.slice(0, 7) !== shiftCalendarMonth(fixing.periodStartMonth, -1)) {
      throw new Error("CPI publication must precede the period by one calendar month");
    }
    decimalFraction(observation.index);
    fixings.set(fixing.periodStartMonth, fixing.observationId);
  }
  return (periodStart) => {
    assertCalendarDate(periodStart);
    const id = fixings.get(periodStart.slice(0, 7));
    return id === undefined ? null : (observations.get(id) ?? null);
  };
}

export const resolveInflation = createInflationResolver(manifest);
