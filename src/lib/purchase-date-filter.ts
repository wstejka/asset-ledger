import type { ValuedPurchase } from "../types.ts";
import { isCalendarDate } from "./bonds/calendar.ts";

type DateFilterResult =
  { purchases: readonly ValuedPurchase[]; error?: never } | { purchases?: never; error: "from" | "to" | "range" };

export function filterPurchasesByDate(
  purchases: readonly ValuedPurchase[],
  from: string | null = "",
  to: string | null = "",
): DateFilterResult {
  // A native date input can report an invalid draft separately from an empty value.
  if (from === null || (from !== "" && !isCalendarDate(from))) return { error: "from" };
  if (to === null || (to !== "" && !isCalendarDate(to))) return { error: "to" };
  if (from && to && from > to) return { error: "range" };
  if (!from && !to) return { purchases };

  return {
    purchases: purchases.filter(({ purchaseDate }) => (!from || purchaseDate >= from) && (!to || purchaseDate <= to)),
  };
}
