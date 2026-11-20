import { z } from "zod";
import type {
  CreatePurchaseResult,
  InflationResolver,
  PurchaseList,
  PurchaseSubmission,
  PurchaseValuation,
  StoredPurchase,
  ValuationMetadata,
} from "../../types.ts";
import { calculatePurchase, ENGINE_VERSION } from "../bonds/calculate.ts";
import { selectValuationDate } from "../bonds/calendar.ts";
import { centsToPln } from "../bonds/exact-arithmetic.ts";
import { INFLATION_DATASET_VERSION, resolveInflation } from "../bonds/inflation.ts";
import { purchaseInputSchema } from "../bonds/validation.ts";

export interface PurchaseDatabase {
  rpc(
    name: string,
    args?: Record<string, unknown>,
  ): PromiseLike<{
    data: unknown;
    error: { code?: string; message?: string } | null;
  }>;
}

export interface PurchaseCalculationContext extends ValuationMetadata {
  serverInstantUtc: string;
  resolveCpi: InflationResolver;
}

export function purchaseCalculationContext(
  instant = new Date(),
  resolveCpi: InflationResolver = resolveInflation,
): PurchaseCalculationContext {
  return {
    valuationDate: selectValuationDate(instant),
    serverInstantUtc: instant.toISOString(),
    engineVersion: ENGINE_VERSION,
    datasetVersion: INFLATION_DATASET_VERSION,
    resolveCpi,
  };
}

const metadataSchema = z.object({
  valuationDate: z.string(),
  engineVersion: z.string(),
  datasetVersion: z.string(),
});
const money = z.string().regex(/^\d+\.\d{2}$/);
const snapshotSchema = z.discriminatedUnion("status", [
  metadataSchema.extend({ status: z.literal("available"), capitalPln: money, interestPln: money }),
  metadataSchema.extend({
    status: z.literal("unavailable"),
    capitalPln: money,
    interestPln: z.null(),
    unavailableReason: z.literal("missing_cpi"),
  }),
]);
const storedPurchaseSchema = z.object({
  id: z.uuid(),
  bondType: z.enum(["EDO", "ROS", "ROD"]),
  issue: z.string(),
  purchaseDate: z.string(),
  quantity: z.number().int().positive(),
  firstYearRate: z.string(),
  margin: z.string(),
  createdAt: z.string(),
  valuation: snapshotSchema.nullable(),
});
const purchaseListSchema = z.object({ purchases: z.array(storedPurchaseSchema) });
const createResultSchema = z.object({ purchase: storedPurchaseSchema, created: z.boolean() });

export class PurchaseSubmissionConflict extends Error {
  constructor() {
    super("Submission already used with different purchase parameters");
    this.name = "PurchaseSubmissionConflict";
  }
}

export class PurchaseSessionInvalid extends Error {
  constructor() {
    super("Purchase session is invalid");
    this.name = "PurchaseSessionInvalid";
  }
}

function checkSessionError(error: { code?: string; message?: string } | null): void {
  if (
    error &&
    (["PGRST301", "PGRST302", "PGRST303"].includes(error.code ?? "") ||
      (error.code === "42501" && error.message === "authentication_required"))
  ) {
    throw new PurchaseSessionInvalid();
  }
}

function metadata(context: PurchaseCalculationContext): ValuationMetadata {
  return {
    valuationDate: context.valuationDate,
    engineVersion: context.engineVersion,
    datasetVersion: context.datasetVersion,
  };
}

function currentValuation(purchase: StoredPurchase, context: PurchaseCalculationContext): PurchaseValuation {
  const parsed = purchaseInputSchema(context.valuationDate).safeParse({
    bondType: purchase.bondType,
    issue: purchase.issue,
    purchaseDate: purchase.purchaseDate,
    quantity: purchase.quantity,
    firstYearRate: purchase.firstYearRate,
    margin: purchase.margin,
  });
  if (!parsed.success) {
    return {
      ...metadata(context),
      status: "unavailable",
      capitalPln: centsToPln(BigInt(purchase.quantity) * 10_000n),
      interestPln: null,
      unavailableReason: "invalid_purchase_data",
    };
  }
  return { ...metadata(context), ...calculatePurchase(parsed.data, context.valuationDate, context.resolveCpi) };
}

export async function getPurchases(
  database: PurchaseDatabase,
  context = purchaseCalculationContext(),
): Promise<PurchaseList> {
  const { data, error } = await database.rpc("get_own_purchases");
  checkSessionError(error);
  if (error) throw new Error("Purchase read failed");
  const stored = purchaseListSchema.parse(data);
  return {
    ...metadata(context),
    serverInstantUtc: context.serverInstantUtc,
    purchases: stored.purchases.map((purchase) => ({ ...purchase, valuation: currentValuation(purchase, context) })),
  };
}

export async function createPurchase(
  database: PurchaseDatabase,
  input: PurchaseSubmission,
  context = purchaseCalculationContext(),
): Promise<CreatePurchaseResult> {
  const { submissionId, ...parameters } = input;
  const normalized = purchaseInputSchema(context.valuationDate).parse(parameters);
  const { capitalPln: _capital, ...result } = calculatePurchase(normalized, context.valuationDate, context.resolveCpi);
  const { data, error } = await database.rpc("create_purchase_with_valuation", {
    p_input: { ...normalized, submissionId },
    p_valuation: { ...metadata(context), ...result },
  });
  if (error) {
    checkSessionError(error);
    if (error.code === "P0001" && error.message === "submission_id_conflict") throw new PurchaseSubmissionConflict();
    throw new Error("Purchase write outcome is uncertain");
  }
  return createResultSchema.parse(data);
}
