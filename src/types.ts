export type BondType = "EDO" | "ROS" | "ROD";

/** Rates are decimal strings in percentage points; amounts never use JS Number. */
export interface PurchaseInput {
  bondType: BondType;
  issue: string;
  purchaseDate: string;
  quantity: number;
  firstYearRate: string;
  margin: string;
}

export interface BondIssue {
  issue: string;
  bondType: BondType;
  ruleGroupId: string;
  termYears: number;
  saleStart: string;
  saleEnd: string;
  descriptiveName: string | null;
  firstYearRate: string | null;
  margin: string | null;
}

export type BondCatalog = ReadonlyMap<string, BondIssue>;

export type ValuationResult =
  | { status: "available"; capitalPln: string; interestPln: string }
  | { status: "unavailable"; capitalPln: string; interestPln: null; unavailableReason: "missing_cpi" };

export interface InflationObservation {
  id: string;
  dataMonth: string;
  publicationDate: string;
  index: string;
  sourceId: string;
}

export interface InflationDataset {
  datasetVersion: string;
  observations: readonly InflationObservation[];
  rateFixings: readonly { periodStartMonth: string; observationId: string }[];
}

export type InflationResolver = (periodStart: string) => InflationObservation | null;

export interface PurchaseSubmission extends PurchaseInput {
  submissionId: string;
}

export interface PurchaseEdit extends PurchaseInput {
  expectedRevision: string;
}

export interface ValuationMetadata {
  valuationDate: string;
  engineVersion: string;
  datasetVersion: string;
}

export type PurchaseValuation = (
  | ValuationResult
  | {
      status: "unavailable";
      capitalPln: string;
      interestPln: null;
      unavailableReason: "invalid_purchase_data";
    }
) &
  ValuationMetadata;

export interface StoredPurchase extends PurchaseInput {
  id: string;
  createdAt: string;
  valuation: (ValuationResult & ValuationMetadata) | null;
}

export interface ValuedPurchase extends PurchaseInput {
  id: string;
  createdAt: string;
  revision: string;
  valuation: PurchaseValuation;
}

export interface PortfolioCpiStatus {
  lastSourceCheckAt: string | null;
  latestRun: { valuationDate: string; status: "running" | "completed" | "failed"; finishedAt: string | null } | null;
}

export interface PurchaseList extends ValuationMetadata {
  cpiStatus?: PortfolioCpiStatus;
  serverInstantUtc: string;
  purchases: ValuedPurchase[];
  catalog: BondIssue[];
}

export interface CreatePurchaseResult {
  purchase: StoredPurchase;
  created: boolean;
}

export interface EditPurchaseResult {
  purchaseId: string;
  revision: string;
}

const prChecksLintProbe = true;
