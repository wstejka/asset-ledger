import { z } from "zod";
import type { BondCatalog } from "../types.ts";
import { purchaseInputSchema } from "./bonds/validation.ts";

export function purchaseSubmissionSchema(valuationDate: string, catalog: BondCatalog) {
  return purchaseInputSchema(valuationDate, catalog).safeExtend({ submissionId: z.uuid() });
}

export const purchaseIdSchema = z.uuid();

export function purchaseEditSchema(valuationDate: string, catalog: BondCatalog) {
  return purchaseInputSchema(valuationDate, catalog).safeExtend({ expectedRevision: z.uuid() });
}

export function purchaseFieldErrors(error: z.ZodError): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const field = typeof issue.path[0] === "string" ? issue.path[0] : "_form";
    (errors[field] ??= []).push(issue.message);
  }
  return errors;
}

export const purchaseDeleteSchema = z.strictObject({ expectedRevision: z.uuid() });
