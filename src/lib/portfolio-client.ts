import type { PurchaseInput, PurchaseList, PurchaseSubmission } from "../types.ts";
import { isCalendarDate, selectValuationDate } from "./bonds/calendar.ts";
import { getBondIssue, MAX_QUANTITY, purchaseInputSchema } from "./bonds/validation.ts";
import { purchaseFieldErrors } from "./purchase-validation.ts";

export type PurchaseFormField = "issue" | "purchaseDate" | "quantity" | "firstYearRate" | "margin";
export type PurchaseDraft = Record<PurchaseFormField, string>;
export type FieldErrors = Partial<Record<string, string[]>>;

export function validatePurchaseDraft(draft: PurchaseDraft, today: string) {
  const issue = draft.issue.trim().toUpperCase();
  const quantity = /^\d+$/.test(draft.quantity) ? Number(draft.quantity) : NaN;
  const parsed = purchaseInputSchema(today).safeParse({
    ...draft,
    issue,
    bondType: getBondIssue(issue)?.bondType,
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

function isPortfolioList(value: unknown): value is PurchaseList {
  if (!value || typeof value !== "object") return false;
  return (
    "valuationDate" in value &&
    typeof value.valuationDate === "string" &&
    isCalendarDate(value.valuationDate) &&
    "serverInstantUtc" in value &&
    typeof value.serverInstantUtc === "string" &&
    value.serverInstantUtc.endsWith("Z") &&
    Number.isFinite(Date.parse(value.serverInstantUtc)) &&
    "purchases" in value &&
    Array.isArray(value.purchases)
  );
}

export function createPortfolioReader(initial: PurchaseList | null, request = fetch, now = Date.now) {
  let latest = initial;
  let active: AbortController | undefined;
  let awaitingSavedPurchase = false;
  return {
    get awaitingSavedPurchase() {
      return awaitingSavedPurchase;
    },
    async read(mode?: PortfolioRefreshMode): Promise<PortfolioRead | null> {
      if (active && !mode) return null;
      if (mode === "after-save") awaitingSavedPurchase = true;
      active?.abort();
      const controller = new AbortController();
      active = controller;
      const cancelled = () => controller.signal.aborted;
      const startedAt = now();
      try {
        const response = await request("/api/purchases", { cache: "no-store", signal: controller.signal });
        if (cancelled()) return null;
        if (response.status === 401) return { error: "session" };
        if (!response.ok) return { error: "read" };

        const list: unknown = await response.json();
        if (cancelled()) return null;
        if (!isPortfolioList(list)) return { error: "read" };
        if (latest && list.valuationDate < latest.valuationDate) return { error: "read" };
        if (latest && Date.parse(list.serverInstantUtc) < Date.parse(latest.serverInstantUtc)) {
          return { error: "read" };
        }
        latest = list;
        awaitingSavedPurchase = false;
        return { list, startedAt };
      } catch {
        return cancelled() ? null : { error: "read" };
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
  return {
    sync(serverInstantUtc: string, requestStartedAt: number) {
      serverTime = Date.parse(serverInstantUtc);
      clientStart = requestStartedAt;
    },
    today() {
      return selectValuationDate(new Date(serverTime + Math.max(0, now() - clientStart)));
    },
  };
}

type SubmissionResult =
  | { status: "saved" }
  | { status: "uncertain" }
  | { status: "session" }
  | { status: "rejected"; message: string; fieldErrors?: FieldErrors };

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
    if (response.status === 400) {
      // This endpoint returns field messages only for an input validation failure.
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
    if (response.status === 409) {
      return { status: "rejected", message: "To wysłanie dotyczy innego zakupu. Sprawdź listę zakupów." };
    }
    if (response.status === 403 || response.status === 415) {
      return { status: "rejected", message: "Serwer odrzucił żądanie zapisu zakupu." };
    }
    return { status: "uncertain" };
  } catch {
    return { status: "uncertain" };
  }
}
