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

export function portfolioJobStatus(list: Pick<PurchaseList, "valuationDate" | "cpiStatus" | "serverInstantUtc">) {
  if (!list.cpiStatus) return null;
  const now = Date.parse(list.serverInstantUtc);
  const deadline = Date.parse(`${list.valuationDate}T04:30:00Z`);
  const { latestRun, lastSourceCheckAt } = list.cpiStatus;
  const sourceStale = lastSourceCheckAt === null || now - Date.parse(lastSourceCheckAt) >= 86_400_000;
  const sameDay = latestRun?.valuationDate === list.valuationDate;
  const outcome =
    latestRun?.status === "failed" && (sameDay || now < deadline)
      ? "failed"
      : sameDay && latestRun.status === "completed"
        ? "completed"
        : now >= deadline
          ? sameDay
            ? "overdue"
            : "missed"
          : sameDay
            ? "running"
            : "pending";
  return { outcome, sourceStale, lastSourceCheckAt } as const;
}
