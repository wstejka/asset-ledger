import { z } from "zod";
import type {
  BondCatalog,
  CreatePurchaseResult,
  EditPurchaseResult,
  InflationResolver,
  PortfolioCpiStatus,
  PurchaseEdit,
  PurchaseInput,
  PurchaseList,
  PurchaseSubmission,
  PurchaseValuation,
  StoredPurchase,
  ValuationMetadata,
} from "../../types.ts";
import { calculatePurchase, ENGINE_VERSION } from "../bonds/calculate.ts";
import { bondCatalogLookup, parseBondCatalog } from "../bonds/catalog.ts";
import { selectValuationDate } from "../bonds/calendar.ts";
import { centsToPln } from "../bonds/exact-arithmetic.ts";
import { createInflationResolver, INFLATION_DATASET_VERSION, resolveInflation } from "../bonds/inflation.ts";
import { parseApprovedCpi } from "../bonds/approved-cpi.ts";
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
  cpiStatus?: PortfolioCpiStatus;
  resolveCpi: InflationResolver;
}

export function purchaseCalculationContext(
  instant = new Date(),
  resolveCpi: InflationResolver = resolveInflation,
  datasetVersion = INFLATION_DATASET_VERSION,
): PurchaseCalculationContext {
  return {
    valuationDate: selectValuationDate(instant),
    serverInstantUtc: instant.toISOString(),
    engineVersion: ENGINE_VERSION,
    datasetVersion,
    resolveCpi,
  };
}

export async function loadPurchaseCalculationContext(
  database: PurchaseDatabase,
  instant = new Date(),
  testResolver?: InflationResolver,
): Promise<PurchaseCalculationContext> {
  if (testResolver) return purchaseCalculationContext(instant, testResolver);

  const { data, error } = await database.rpc("get_portfolio_cpi");
  checkSessionError(error);
  if (error) throw new Error("Approved CPI could not be loaded");
  const { dataset, status } = await parseApprovedCpi(data);
  return {
    ...purchaseCalculationContext(instant, createInflationResolver(dataset), dataset.datasetVersion),
    cpiStatus: status,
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
const purchaseListSchema = z.object({ purchases: z.array(storedPurchaseSchema.extend({ revision: z.uuid() })) });
const createResultSchema = z.object({ purchase: storedPurchaseSchema, created: z.boolean() });
const editResultSchema = z.object({ purchaseId: z.uuid(), revision: z.uuid() });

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

export class PurchaseNotFound extends Error {
  constructor() {
    super("Purchase is not available to the current user");
    this.name = "PurchaseNotFound";
  }
}

export class PurchaseRevisionConflict extends Error {
  constructor() {
    super("Purchase was modified after the requested revision");
    this.name = "PurchaseRevisionConflict";
  }
}

export class PurchaseCpiChanged extends Error {}

function checkSessionError(error: { code?: string; message?: string } | null): void {
  if (
    error &&
    (["PGRST301", "PGRST302", "PGRST303"].includes(error.code ?? "") ||
      (error.code === "42501" && error.message === "authentication_required"))
  ) {
    throw new PurchaseSessionInvalid();
  }
}

/** Read the authoritative catalog under the same verified session as the purchase. */
export async function loadPurchaseCatalog(database: PurchaseDatabase) {
  const { data, error } = await database.rpc("get_bond_catalog");
  checkSessionError(error);
  if (error) throw new Error("Bond catalog could not be loaded");
  return parseBondCatalog(data);
}

function metadata(context: PurchaseCalculationContext): ValuationMetadata {
  return {
    valuationDate: context.valuationDate,
    engineVersion: context.engineVersion,
    datasetVersion: context.datasetVersion,
  };
}

function currentValuation(
  purchase: StoredPurchase,
  context: PurchaseCalculationContext,
  catalog: BondCatalog,
): PurchaseValuation {
  const parsed = purchaseInputSchema(context.valuationDate, catalog).safeParse({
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
  return {
    ...metadata(context),
    ...calculatePurchase(parsed.data, context.valuationDate, context.resolveCpi, catalog),
  };
}

export async function getPurchases(
  database: PurchaseDatabase,
  instant = new Date(),
  testResolver?: InflationResolver,
): Promise<PurchaseList> {
  const { data, error } = await database.rpc("get_own_purchases");
  checkSessionError(error);
  if (error) throw new Error("Purchase read failed");
  const stored = purchaseListSchema.parse(data);
  const issues = await loadPurchaseCatalog(database);
  const catalog = bondCatalogLookup(issues);
  const context = await loadPurchaseCalculationContext(database, instant, testResolver);
  return {
    ...metadata(context),
    serverInstantUtc: context.serverInstantUtc,
    cpiStatus: context.cpiStatus,
    catalog: issues,
    purchases: stored.purchases.map((purchase) => ({
      ...purchase,
      valuation: currentValuation(purchase, context, catalog),
    })),
  };
}

function preparePurchase(parameters: PurchaseInput, context: PurchaseCalculationContext, catalog: BondCatalog) {
  const input = purchaseInputSchema(context.valuationDate, catalog).parse(parameters);
  const { capitalPln: _capital, ...result } = calculatePurchase(
    input,
    context.valuationDate,
    context.resolveCpi,
    catalog,
  );
  return { input, valuation: { ...metadata(context), ...result } };
}

export async function createPurchase(
  database: PurchaseDatabase,
  input: PurchaseSubmission,
  context: PurchaseCalculationContext,
  catalog: BondCatalog,
): Promise<CreatePurchaseResult> {
  const { submissionId, ...parameters } = input;
  const prepared = preparePurchase(parameters, context, catalog);
  const { data, error } = await database.rpc("create_purchase_with_valuation", {
    p_input: { ...prepared.input, submissionId },
    p_valuation: prepared.valuation,
  });
  if (error) {
    checkSessionError(error);
    if (error.code === "P0001" && error.message === "purchase_cpi_changed") throw new PurchaseCpiChanged();
    if (error.code === "P0001" && error.message === "submission_id_conflict") throw new PurchaseSubmissionConflict();
    throw new Error("Purchase write outcome is uncertain");
  }
  return createResultSchema.parse(data);
}

export async function editPurchase(
  database: PurchaseDatabase,
  purchaseId: string,
  input: PurchaseEdit,
  context: PurchaseCalculationContext,
  catalog: BondCatalog,
): Promise<EditPurchaseResult> {
  const { expectedRevision, ...parameters } = input;
  const prepared = preparePurchase(parameters, context, catalog);
  const { data, error } = await database.rpc("update_purchase_with_valuation", {
    p_id: purchaseId,
    p_expected_revision: expectedRevision,
    p_input: prepared.input,
    p_valuation: prepared.valuation,
  });
  if (error) {
    checkSessionError(error);
    if (error.code === "P0001" && error.message === "purchase_cpi_changed") throw new PurchaseCpiChanged();
    if (error.code === "P0001" && error.message === "purchase_not_found") throw new PurchaseNotFound();
    if (error.code === "P0001" && error.message === "purchase_revision_conflict") {
      throw new PurchaseRevisionConflict();
    }
    throw new Error("Purchase edit outcome is uncertain");
  }
  return editResultSchema.parse(data);
}

export interface PurchaseDeleteDatabase {
  from(table: "purchases"): {
    delete(): {
      match(filter: { id: string; revision: string }): {
        select(columns: "id"): PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
      };
    };
  };
}

export async function deletePurchase(database: PurchaseDeleteDatabase, id: string, expectedRevision: string) {
  // RLS scopes the owner. Match the displayed revision in the same statement as the deletion.
  const { data, error } = await database
    .from("purchases")
    .delete()
    .match({ id, revision: expectedRevision })
    .select("id");
  if (error) {
    checkSessionError(error);
    throw new Error("Purchase deletion failed", { cause: error });
  }
  if (Array.isArray(data) && data.length === 0) throw new PurchaseNotFound();
  if (!z.tuple([z.object({ id: z.literal(id) })]).safeParse(data).success)
    throw new Error("Unexpected purchase deletion result");
  return { purchaseId: id };
}
