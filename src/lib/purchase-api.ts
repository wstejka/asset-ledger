import { ZodError } from "zod";
import { bondCatalogLookup } from "./bonds/catalog.ts";
import { selectValuationDate } from "./bonds/calendar.ts";
import type { InflationResolver } from "../types.ts";
import {
  purchaseDeleteSchema,
  purchaseEditSchema,
  purchaseFieldErrors,
  purchaseIdSchema,
  purchaseSubmissionSchema,
} from "./purchase-validation.ts";
import {
  createPurchase,
  deletePurchase,
  type PurchaseDeleteDatabase,
  editPurchase,
  getPurchases,
  loadPurchaseCalculationContext,
  loadPurchaseCatalog,
  PurchaseCpiChanged,
  PurchaseNotFound,
  PurchaseRevisionConflict,
  PurchaseSubmissionConflict,
  PurchaseSessionInvalid,
  type PurchaseCalculationContext,
  type PurchaseDatabase,
} from "./services/purchases.ts";

// Only log controlled categories or database codes. Messages can include private row data.
function reportPurchaseFailure(method: "GET" | "DELETE", error: unknown) {
  const cause = error instanceof Error ? error.cause : undefined;
  let reason = "unexpected";
  if (error instanceof ZodError) reason = "invalid_result";
  else if (cause && typeof cause === "object" && "code" in cause) {
    const code = cause.code;
    if (code === "") reason = "transport";
    else
      reason =
        typeof code === "string" && /^(?:[A-Z0-9]{2}[A-Z0-9][0-9]{2}|PGRST[0-9]{3})$/.test(code) ? code : "database";
  } else if (error instanceof TypeError) reason = "transport";
  console.error(`Purchase ${method} failed`, reason);
}

interface PurchaseRequestContext<Database = PurchaseDatabase> {
  request: Request;
  locals: { user: unknown; supabase: Database | null };
}

interface PurchaseApiOptions {
  origin: string | undefined;
  now?: () => Date;
  resolveCpi?: InflationResolver;
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function failure(status: number, error: string, message: string): Response {
  return json({ error, message }, status);
}

async function readWriteRequest<Database>(
  { request, locals }: PurchaseRequestContext<Database>,
  origin: string | undefined,
): Promise<{ database: Database; body: unknown } | Response> {
  if (!locals.user || !locals.supabase) {
    return failure(401, "unauthorized", "Zaloguj się ponownie.");
  }
  if (!origin || request.headers.get("origin") !== origin) {
    return failure(403, "forbidden_origin", "Niedozwolone źródło żądania.");
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return failure(415, "unsupported_content_type", "Wyślij dane w formacie application/json.");
  }
  try {
    return { database: locals.supabase, body: await request.json() };
  } catch {
    return failure(400, "invalid_request", "Nieprawidłowe dane JSON.");
  }
}

function invalidPurchase(error: Parameters<typeof purchaseFieldErrors>[0]): Response {
  return json(
    {
      error: "invalid_purchase",
      message: "Popraw dane zakupu.",
      fieldErrors: purchaseFieldErrors(error),
    },
    400,
  );
}

/** Injectable clock/provider are module dependencies, never request parameters. */
export function createPurchaseHandlers(options: PurchaseApiOptions) {
  async function writeWithCurrentCpi<T>(
    database: PurchaseDatabase,
    instant: Date,
    write: (calculation: PurchaseCalculationContext) => Promise<T>,
  ): Promise<T> {
    const load = () => loadPurchaseCalculationContext(database, instant, options.resolveCpi);
    const calculation = await load();
    try {
      return await write(calculation);
    } catch (error) {
      if (!(error instanceof PurchaseCpiChanged)) throw error;
      return write(await load());
    }
  }

  return {
    async GET(context: PurchaseRequestContext): Promise<Response> {
      if (!context.locals.user || !context.locals.supabase) {
        return failure(401, "unauthorized", "Zaloguj się ponownie.");
      }
      if (new URL(context.request.url).search) {
        return failure(400, "invalid_request", "Lista zakupów nie przyjmuje parametrów wyceny.");
      }
      try {
        return json(await getPurchases(context.locals.supabase, options.now?.(), options.resolveCpi));
      } catch (error) {
        if (error instanceof PurchaseSessionInvalid) return failure(401, "unauthorized", "Zaloguj się ponownie.");
        reportPurchaseFailure("GET", error);
        return failure(500, "read_failed", "Nie udało się pobrać zakupów. Spróbuj ponownie.");
      }
    },
    async POST(context: PurchaseRequestContext): Promise<Response> {
      const request = await readWriteRequest(context, options.origin);
      if (request instanceof Response) return request;
      try {
        const instant = options.now?.() ?? new Date();
        const catalog = bondCatalogLookup(await loadPurchaseCatalog(request.database));
        const parsed = purchaseSubmissionSchema(selectValuationDate(instant), catalog).safeParse(request.body);
        if (!parsed.success) return invalidPurchase(parsed.error);
        const result = await writeWithCurrentCpi(request.database, instant, (calculation) =>
          createPurchase(request.database, parsed.data, calculation, catalog),
        );
        return json(result, result.created ? 201 : 200);
      } catch (error) {
        if (error instanceof PurchaseSessionInvalid) return failure(401, "unauthorized", "Zaloguj się ponownie.");
        if (error instanceof PurchaseSubmissionConflict) {
          return failure(409, "submission_conflict", "Ten identyfikator wysłania dotyczy innego zakupu.");
        }
        return failure(
          500,
          "write_uncertain",
          "Nie udało się potwierdzić zapisu. Ponów żądanie z tym samym identyfikatorem wysłania.",
        );
      }
    },
    async DELETE(context: PurchaseRequestContext<PurchaseDeleteDatabase>, id: string | undefined): Promise<Response> {
      const request = await readWriteRequest(context, options.origin);
      if (request instanceof Response) return request;
      const purchaseId = purchaseIdSchema.safeParse(id);
      const parsed = purchaseDeleteSchema.safeParse(request.body);
      if (!purchaseId.success || !parsed.success || new URL(context.request.url).search)
        return failure(400, "invalid_request", "Podaj identyfikator i wersję zakupu.");
      try {
        return json(
          await deletePurchase(request.database, purchaseId.data.toLowerCase(), parsed.data.expectedRevision),
        );
      } catch (error) {
        if (error instanceof PurchaseSessionInvalid) return failure(401, "unauthorized", "Zaloguj się ponownie.");
        if (error instanceof PurchaseNotFound) return failure(404, "purchase_not_found", "Zakup jest niedostępny.");
        reportPurchaseFailure("DELETE", error);
        return failure(500, "write_uncertain", "Nie udało się potwierdzić usunięcia. Sprawdź aktualną listę.");
      }
    },
    async PATCH(context: PurchaseRequestContext, id: string | undefined): Promise<Response> {
      const request = await readWriteRequest(context, options.origin);
      if (request instanceof Response) return request;
      const purchaseId = purchaseIdSchema.safeParse(id);
      if (!purchaseId.success || new URL(context.request.url).search) {
        return failure(400, "invalid_request", "Podaj poprawny identyfikator zakupu w ścieżce bez parametrów.");
      }
      try {
        const instant = options.now?.() ?? new Date();
        const catalog = bondCatalogLookup(await loadPurchaseCatalog(request.database));
        const parsed = purchaseEditSchema(selectValuationDate(instant), catalog).safeParse(request.body);
        if (!parsed.success) return invalidPurchase(parsed.error);
        const id = purchaseId.data;
        const result = await writeWithCurrentCpi(request.database, instant, (calculation) =>
          editPurchase(request.database, id, parsed.data, calculation, catalog),
        );
        return json(result);
      } catch (error) {
        if (error instanceof PurchaseSessionInvalid) return failure(401, "unauthorized", "Zaloguj się ponownie.");
        if (error instanceof PurchaseNotFound) return failure(404, "purchase_not_found", "Zakup jest niedostępny.");
        if (error instanceof PurchaseRevisionConflict) {
          return failure(409, "purchase_revision_conflict", "Zakup zmienił się od ostatniego odczytu.");
        }
        return failure(500, "write_uncertain", "Nie udało się potwierdzić zapisu. Sprawdź aktualne dane zakupu.");
      }
    },
  };
}
