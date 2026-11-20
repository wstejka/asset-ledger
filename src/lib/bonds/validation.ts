import { z } from "zod";
import catalog from "../../data/bond-issues.json" with { type: "json" };
import type { BondIssue } from "../../types.ts";
import { assertCalendarDate, isCalendarDate } from "./calendar.ts";

export const MAX_QUANTITY = 2_147_483_647;
const issues = new Map(catalog.issues.map((entry) => [entry.issue, entry]));

/** API and domain rates have a dot separator and at most six fractional digits. */
export const rateSchema = z
  .string()
  .regex(/^\d{1,4}(?:\.\d{1,6})?$/, "Podaj stopę od 0 do 9999.999999, maksymalnie 6 miejsc po przecinku.")
  .transform((value) => {
    const [whole, fraction = ""] = value.split(".");
    const trimmed = fraction.replace(/0+$/, "");
    return `${BigInt(whole).toString()}${trimmed ? `.${trimmed}` : ""}`;
  });

export function getBondIssue(issue: string): BondIssue | undefined {
  return issues.get(issue) as BondIssue | undefined;
}

/** The caller supplies the server-selected financial date, also allowing deterministic tests. */
export function purchaseInputSchema(valuationDate: string) {
  assertCalendarDate(valuationDate);
  return z
    .object({
      bondType: z.enum(["EDO", "ROS", "ROD"]),
      issue: z.string().max(7),
      purchaseDate: z.string().refine(isCalendarDate, "Podaj poprawną datę YYYY-MM-DD."),
      quantity: z.number().int().min(1).max(MAX_QUANTITY),
      firstYearRate: rateSchema,
      margin: rateSchema,
    })
    .strict()
    .superRefine((purchase, ctx) => {
      const issue = getBondIssue(purchase.issue);
      if (!issue) {
        ctx.addIssue({ code: "custom", path: ["issue"], message: "Wybierz obsługiwaną emisję." });
      } else {
        if (issue.bondType !== purchase.bondType) {
          ctx.addIssue({ code: "custom", path: ["bondType"], message: "Typ nie odpowiada emisji." });
        }
        if (purchase.purchaseDate < issue.saleStart || purchase.purchaseDate > issue.saleEnd) {
          ctx.addIssue({ code: "custom", path: ["purchaseDate"], message: "Data poza okresem sprzedaży emisji." });
        }
      }
      if (purchase.purchaseDate < "2014-11-15" || purchase.purchaseDate > valuationDate) {
        ctx.addIssue({
          code: "custom",
          path: ["purchaseDate"],
          message: "Data musi być między 15.11.2014 a dniem wyceny.",
        });
      }
    });
}
