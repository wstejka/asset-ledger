import { z } from "zod";
import type { BondCatalog, BondIssue } from "../../types.ts";
import { isCalendarDate } from "./calendar.ts";

const groups = {
  EDO: { termYears: 10, ruleGroupId: "edo-annual-capitalized-10" },
  ROS: { termYears: 6, ruleGroupId: "ros-annual-capitalized-6" },
  ROD: { termYears: 12, ruleGroupId: "rod-annual-capitalized-12" },
} as const;

const calendarDate = z.string().refine(isCalendarDate);
const catalogRate = z
  .string()
  .regex(/^(0|[1-9][0-9]{0,3})(\.[0-9]{0,5}[1-9])?$/)
  .nullable();
const issueSchema = z
  .strictObject({
    issue: z.string().regex(/^(EDO|ROS|ROD)(0[1-9]|1[0-2])[0-9]{2}$/),
    bondType: z.enum(["EDO", "ROS", "ROD"]),
    ruleGroupId: z.string(),
    termYears: z.number().int(),
    saleStart: calendarDate,
    saleEnd: calendarDate,
    descriptiveName: z.string().trim().min(1).max(300).nullable(),
    firstYearRate: catalogRate,
    margin: catalogRate,
  })
  .refine((issue) => {
    const group = groups[issue.bondType];
    return (
      issue.issue.startsWith(issue.bondType) &&
      issue.ruleGroupId === group.ruleGroupId &&
      issue.termYears === group.termYears &&
      issue.saleStart <= issue.saleEnd &&
      (issue.descriptiveName === null) === (issue.firstYearRate === null) &&
      (issue.firstYearRate === null) === (issue.margin === null)
    );
  });

export const catalogIssuesSchema = z
  .array(issueSchema)
  .nonempty()
  .refine((issues) => new Set(issues.map(({ issue }) => issue)).size === issues.length);

const catalogPayloadSchema = z.strictObject({ issues: catalogIssuesSchema });

export function parseBondCatalog(value: unknown): BondIssue[] {
  return catalogPayloadSchema.parse(value).issues;
}

export function bondCatalogLookup(issues: readonly BondIssue[]): BondCatalog {
  return new Map(issues.map((issue) => [issue.issue, issue]));
}
