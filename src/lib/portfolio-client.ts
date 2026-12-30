import { z } from "zod";
import type {
  BondCatalog,
  BondIssue,
  PurchaseEdit,
  PurchaseInput,
  PurchaseList,
  PurchaseSubmission,
  ValuedPurchase,
} from "../types.ts";
import { cpiStatusSchema } from "./bonds/approved-cpi.ts";
import { bondCatalogLookup, catalogIssuesSchema } from "./bonds/catalog.ts";
import { isCalendarDate, selectValuationDate } from "./bonds/calendar.ts";
import { MAX_QUANTITY, purchaseInputSchema } from "./bonds/validation.ts";
import { purchaseFieldErrors, purchaseIdSchema } from "./purchase-validation.ts";

export type PurchaseFormField = "issue" | "purchaseDate" | "quantity" | "firstYearRate" | "margin";
export type PurchaseDraft = Record<PurchaseFormField, string>;
export type FieldErrors = Partial<Record<string, string[]>>;

export function draftFromPurchase(purchase: PurchaseInput): PurchaseDraft {
  return {
    issue: purchase.issue,
    purchaseDate: purchase.purchaseDate,
    quantity: String(purchase.quantity),
    firstYearRate: purchase.firstYearRate,
    margin: purchase.margin,
  };
}

export function draftWithIssue(draft: PurchaseDraft, value: string, defaults?: BondIssue): PurchaseDraft {
  if (!defaults) return { ...draft, issue: value };
  return {
    ...draft,
    issue: value,
    firstYearRate: defaults.firstYearRate?.replace(".", ",") ?? "",
    margin: defaults.margin?.replace(".", ",") ?? "",
  };
}

export function validatePurchaseDraft(draft: PurchaseDraft, today: string, catalog: BondCatalog) {
  const issue = draft.issue.trim().toUpperCase();
  const quantity = /^\d+$/.test(draft.quantity) ? Number(draft.quantity) : NaN;
  const parsed = purchaseInputSchema(today, catalog).safeParse({
    ...draft,
    issue,
    bondType: catalog.get(issue)?.bondType,
    quantity,
    firstYearRate: draft.firstYearRate.replace(",", "."),
    margin: draft.margin.replace(",", "."),
  });
  if (parsed.success) return { input: parsed.data, errors: null };
  const errors: FieldErrors = purchaseFieldErrors(parsed.error);
  if (errors.bondType) {
    errors.issue = ["Wybierz emisję z katalogu."];
    delete errors.bondType;
  }
  if (errors.quantity) errors.quantity = [`Podaj całkowitą liczbę sztuk od 1 do ${MAX_QUANTITY}.`];
  return { input: null, errors };
}

export function makeSubmission(input: PurchaseInput, uuid = () => crypto.randomUUID()): PurchaseSubmission {
  return { ...input, submissionId: uuid() };
}

export type PortfolioReadError = "session" | "read";
export type PortfolioRefreshMode = "replace" | "after-save";
export type PortfolioRead =
  { list: PurchaseList; startedAt: number; error?: never } | { list?: never; error: PortfolioReadError };

const calendarDate = z.string().refine(isCalendarDate);
const money = z.string().regex(/^\d+\.\d{2}$/);
const valuationMetadata = z.object({
  valuationDate: calendarDate,
  engineVersion: z.string(),
  datasetVersion: z.string(),
});
const valuation = valuationMetadata.extend({ capitalPln: money });
const portfolioListSchema = valuationMetadata.extend({
  serverInstantUtc: z.iso.datetime(),
  cpiStatus: cpiStatusSchema.optional(),
  catalog: catalogIssuesSchema,
  purchases: z.array(
    z.object({
      id: purchaseIdSchema,
      revision: purchaseIdSchema,
      // A historical row can fail today's purchase-input rules and still be editable.
      bondType: z.enum(["EDO", "ROS", "ROD"]),
      issue: z.string(),
      purchaseDate: calendarDate,
      quantity: z.int().min(1).max(MAX_QUANTITY),
      firstYearRate: z.string(),
      margin: z.string(),
      createdAt: z.iso.datetime({ offset: true }),
      valuation: z.discriminatedUnion("status", [
        valuation.extend({ status: z.literal("available"), interestPln: money }),
        valuation.extend({
          status: z.literal("unavailable"),
          interestPln: z.null(),
          unavailableReason: z.enum(["missing_cpi", "invalid_purchase_data"]),
        }),
      ]),
    }),
  ),
});

function readFailure(reason: number | "invalid_json" | "invalid_schema" | "stale" | "transport" | "unexpected") {
  console.error("Portfolio GET failed", reason);
  return { error: "read" } as const;
}

export function createPortfolioReader(initial: PurchaseList | null, request = fetch, now = Date.now) {
  let latest = initial;
  let active: AbortController | undefined;
  return {
    async read(mode?: PortfolioRefreshMode): Promise<PortfolioRead | null> {
      if (active && !mode) return null;
      active?.abort();
      const controller = new AbortController();
      active = controller;
      const cancelled = () => controller.signal.aborted;
      const startedAt = now();
      try {
        const response = await request("/api/purchases", { cache: "no-store", signal: controller.signal });
        if (cancelled()) return null;
        if (response.status === 401) return { error: "session" };
        if (!response.ok) return readFailure(response.status);

        const body: unknown = await response.json();
        if (cancelled()) return null;
        const parsed = portfolioListSchema.safeParse(body);
        if (!parsed.success) return readFailure("invalid_schema");
        const list = parsed.data;
        if (latest && list.valuationDate < latest.valuationDate) return readFailure("stale");
        if (latest && Date.parse(list.serverInstantUtc) < Date.parse(latest.serverInstantUtc)) {
          return readFailure("stale");
        }
        latest = list;
        return { list, startedAt };
      } catch (error) {
        if (cancelled()) return null;
        if (error instanceof SyntaxError) return readFailure("invalid_json");
        return readFailure(error instanceof TypeError ? "transport" : "unexpected");
      } finally {
        if (active === controller) active = undefined;
      }
    },
    cancel() {
      active?.abort();
      active = undefined;
    },
  };
}

export function createPortfolioClock(initialInstantUtc: string, startedAt: number, now = Date.now) {
  let serverTime = Date.parse(initialInstantUtc);
  let clientStart = startedAt;
  const instant = () => new Date(serverTime + Math.max(0, now() - clientStart));
  return {
    sync(serverInstantUtc: string, requestStartedAt: number) {
      serverTime = Date.parse(serverInstantUtc);
      clientStart = requestStartedAt;
    },
    instant,
    today() {
      return selectValuationDate(instant());
    },
  };
}

export interface PortfolioRefreshState {
  list: PurchaseList | null;
  today: string;
  error: PortfolioReadError | null;
  refreshing: boolean;
  awaitingSavedPurchase: boolean;
}

export function createPortfolioRefresher(
  reader: ReturnType<typeof createPortfolioReader>,
  clock: ReturnType<typeof createPortfolioClock>,
  update: (change: (state: PortfolioRefreshState) => PortfolioRefreshState) => void,
  isCurrent = () => true,
) {
  let generation = 0;
  let reading = false;
  let awaitingSavedPurchase = false;
  let sessionExpired = false;

  return async function refresh(mode?: PortfolioRefreshMode): Promise<PurchaseList | null> {
    if (!isCurrent() || sessionExpired || (reading && !mode)) return null;
    const requestGeneration = ++generation;
    if (mode === "after-save") awaitingSavedPurchase = true;
    reading = true;

    try {
      let readMode = mode;
      // A read started before midnight can finish on the next Warsaw day.
      for (let attempt = 0; attempt < 2; attempt++) {
        const today = clock.today();
        const pendingSave = awaitingSavedPurchase;
        update((state) => ({ ...state, today, refreshing: true, awaitingSavedPurchase: pendingSave }));
        const next = await reader.read(readMode);
        if (!isCurrent() || requestGeneration !== generation) return null;
        if (!next || next.error) {
          const error = next?.error ?? "read";
          sessionExpired = error === "session";
          const observedDay = clock.today();
          update((state) => ({
            ...state,
            list: error === "session" ? null : state.list,
            today: observedDay,
            error,
            refreshing: false,
          }));
          return null;
        }

        clock.sync(next.list.serverInstantUtc, next.startedAt);
        const observedDay = clock.today();
        const currentDay = next.list.valuationDate >= observedDay;
        if (currentDay) awaitingSavedPurchase = false;
        const pending = awaitingSavedPurchase;
        update(() => ({
          list: next.list,
          today: observedDay,
          error: currentDay || attempt === 0 ? null : "read",
          refreshing: !currentDay && attempt === 0,
          awaitingSavedPurchase: pending,
        }));
        if (currentDay) return next.list;
        readMode = undefined;
      }
      return null;
    } finally {
      if (requestGeneration === generation) reading = false;
    }
  };
}

interface RejectedWrite {
  status: "rejected";
  message: string;
  fieldErrors?: FieldErrors;
}

type SubmissionResult = { status: "saved" } | { status: "uncertain" } | { status: "session" } | RejectedWrite;

async function writeRejection(response: Response): Promise<RejectedWrite | undefined> {
  if (response.status === 400) {
    interface Rejection {
      error?: string;
      fieldErrors?: FieldErrors;
    }
    const data = (await response.json().catch(() => null)) as Rejection | null;
    if (data?.error === "invalid_purchase") {
      return { status: "rejected", message: "Popraw dane zakupu.", fieldErrors: data.fieldErrors };
    }
    return { status: "rejected", message: "Nie udało się wysłać danych zakupu." };
  }
  if (response.status === 403 || response.status === 415) {
    return { status: "rejected", message: "Serwer odrzucił żądanie zapisu zakupu." };
  }
}

export async function sendPurchase(attempt: PurchaseSubmission, request = fetch): Promise<SubmissionResult> {
  try {
    const response = await request("/api/purchases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(attempt),
    });
    if (response.status === 200 || response.status === 201) {
      const data: unknown = await response.json();
      if (
        data &&
        typeof data === "object" &&
        "created" in data &&
        data.created === (response.status === 201) &&
        "purchase" in data &&
        data.purchase &&
        typeof data.purchase === "object" &&
        "id" in data.purchase &&
        typeof data.purchase.id === "string"
      )
        return { status: "saved" };
      return { status: "uncertain" };
    }
    if (response.status === 401) return { status: "session" };
    if (response.status === 409) {
      return { status: "rejected", message: "To wysłanie dotyczy innego zakupu. Sprawdź listę zakupów." };
    }
    return (await writeRejection(response)) ?? { status: "uncertain" };
  } catch {
    return { status: "uncertain" };
  }
}

export async function sendPurchaseEdit(
  id: string,
  attempt: PurchaseEdit,
  request = fetch,
): Promise<SubmissionResult | { status: "conflict" } | { status: "missing" }> {
  try {
    const response = await request(`/api/purchases/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(attempt),
    });
    if (response.status === 200) {
      const data: unknown = await response.json();
      if (
        data &&
        typeof data === "object" &&
        "purchaseId" in data &&
        data.purchaseId === id &&
        "revision" in data &&
        purchaseIdSchema.safeParse(data.revision).success
      )
        return { status: "saved" };
      return { status: "uncertain" };
    }
    if (response.status === 401) return { status: "session" };
    if (response.status === 404) return { status: "missing" };
    if (response.status === 409) return { status: "conflict" };
    return (await writeRejection(response)) ?? { status: "uncertain" };
  } catch {
    return { status: "uncertain" };
  }
}

export function reconcilePurchaseEdit(
  id: string,
  attempt: PurchaseEdit,
  list: PurchaseList | null,
  reason: "uncertain" | "conflict",
): { status: "read_failed" | "missing" | "matches" } | { status: "review"; current: ValuedPurchase } {
  if (!list) return { status: "read_failed" };
  const current = list.purchases.find((purchase) => purchase.id === id);
  if (!current) return { status: "missing" };

  if (reason === "uncertain") {
    const { input } = validatePurchaseDraft(
      draftFromPurchase(current),
      list.valuationDate,
      bondCatalogLookup(list.catalog),
    );
    if (
      input &&
      current.bondType === attempt.bondType &&
      input.issue === attempt.issue &&
      input.purchaseDate === attempt.purchaseDate &&
      input.quantity === attempt.quantity &&
      input.firstYearRate === attempt.firstYearRate &&
      input.margin === attempt.margin
    )
      return { status: "matches" };
  }
  return { status: "review", current };
}

type DeleteTarget = Pick<ValuedPurchase, "id" | "revision">;
type DeleteOutcome = "deleted" | "missing" | "uncertain";

export async function sendPurchaseDelete(
  { id, revision }: DeleteTarget,
  request = fetch,
): Promise<DeleteOutcome | "session" | "rejected"> {
  try {
    const response = await request(`/api/purchases/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expectedRevision: revision }),
    });
    if (response.status === 401) return "session";
    if (response.status === 404) return "missing";
    if ([400, 403, 415].includes(response.status)) return "rejected";
    if (response.status === 200) {
      const body: unknown = await response.json();
      if (z.object({ purchaseId: z.literal(id) }).safeParse(body).success) return "deleted";
    }
    console.error("Unconfirmed purchase deletion", response.status);
  } catch (error) {
    console.error(
      "Purchase deletion request failed",
      error instanceof TypeError ? "transport" : error instanceof SyntaxError ? "invalid_json" : "unexpected",
    );
  }
  return "uncertain";
}

export function deletionMessage(
  outcome: DeleteOutcome,
  target: DeleteTarget,
  purchases: readonly DeleteTarget[] | null,
) {
  if (outcome === "deleted") return "Zakup usunięto.";
  if (!purchases) return "Nie udało się potwierdzić usunięcia. Ponów odczyt portfela.";
  const current = purchases.find((p) => p.id === target.id);
  if (!current)
    return outcome === "missing" ? "Zakup jest już niedostępny." : "Na aktualnej liście nie ma tego zakupu.";
  if (current.revision !== target.revision) return "Zakup zmienił się. Sprawdź aktualne dane i wybierz zakup ponownie.";
  return "Zakup nadal jest na liście. Sprawdź dane przed kolejną próbą.";
}
