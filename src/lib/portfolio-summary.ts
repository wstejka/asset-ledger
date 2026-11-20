import type { PurchaseList } from "../types.ts";
import { centsToPln } from "./bonds/exact-arithmetic.ts";

function plnToCents(amount: string): bigint {
  // Purchase valuations already contain exactly two decimal places.
  return BigInt(amount.replace(".", ""));
}

export function summarizePortfolio({ valuationDate, purchases }: PurchaseList) {
  let capitalCents = 0n;
  let interestCents = 0n;
  let unavailableInterestCount = 0;

  for (const { valuation } of purchases) {
    capitalCents += plnToCents(valuation.capitalPln);
    if (valuation.interestPln === null) {
      unavailableInterestCount++;
      continue;
    }
    interestCents += plnToCents(valuation.interestPln);
  }

  const allInterestUnavailable = unavailableInterestCount > 0 && unavailableInterestCount === purchases.length;
  return {
    valuationDate,
    capitalPln: centsToPln(capitalCents),
    interestPln: allInterestUnavailable ? null : centsToPln(interestCents),
    unavailableInterestCount,
  };
}
