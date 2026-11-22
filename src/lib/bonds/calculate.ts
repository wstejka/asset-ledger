import type { BondCatalog, InflationResolver, PurchaseInput, ValuationResult } from "../../types.ts";
import { addCalendarYears, assertCalendarDate, calendarDaysBetween } from "./calendar.ts";
import {
  add,
  centsToPln,
  decimalFraction,
  fraction,
  inflationAboveBase,
  multiply,
  roundPlnToCents,
} from "./exact-arithmetic.ts";
import { purchaseInputSchema } from "./validation.ts";

export const ENGINE_VERSION = "bonds-v1";

export function calculatePurchase(
  input: PurchaseInput,
  valuationDate: string,
  resolveCpi: InflationResolver,
  catalog: BondCatalog,
): ValuationResult {
  assertCalendarDate(valuationDate);
  const purchase = purchaseInputSchema(valuationDate, catalog).parse(input);
  const issue = catalog.get(purchase.issue);
  if (!issue) throw new Error("Validated issue is missing from the catalog");
  const quantity = BigInt(purchase.quantity);
  const capitalPln = centsToPln(10_000n * quantity);
  let value = fraction(100n);
  for (let year = 0; year < issue.termYears; year++) {
    const start = addCalendarYears(purchase.purchaseDate, year);
    if (valuationDate <= start) break; // No CPI is required for a new period with a=0.
    const end = addCalendarYears(purchase.purchaseDate, year + 1);
    const act = calendarDaysBetween(start, end);
    const elapsed = calendarDaysBetween(start, valuationDate < end ? valuationDate : end);
    let rate = decimalFraction(purchase.firstYearRate);
    if (year > 0) {
      const observation = resolveCpi(start);
      if (observation === null) {
        return { status: "unavailable", capitalPln, interestPln: null, unavailableReason: "missing_cpi" };
      }
      rate = add(decimalFraction(purchase.margin), inflationAboveBase(observation.index));
    }
    const proportion = fraction(BigInt(elapsed), BigInt(act) * 100n);
    value = multiply(value, add(fraction(1n), multiply(rate, proportion)));
    if (valuationDate < end) break;
  }
  // Round one bond's terminal value first, subtract nominal, then multiply by quantity.
  const interestCents = (roundPlnToCents(value) - 10_000n) * quantity;
  return { status: "available", capitalPln, interestPln: centsToPln(interestCents) };
}
