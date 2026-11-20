import type { InflationResolver } from "../types.ts";
import { purchaseFieldErrors, purchaseSubmissionSchema } from "./purchase-validation.ts";
import {
  createPurchase,
  getPurchases,
  purchaseCalculationContext,
  PurchaseSubmissionConflict,
  PurchaseSessionInvalid,
  type PurchaseDatabase,
} from "./services/purchases.ts";

interface PurchaseRequestContext {
  request: Request;
  locals: { user: unknown; supabase: PurchaseDatabase | null };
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

/** Injectable clock/provider are module dependencies, never request parameters. */
export function createPurchaseHandlers(options: PurchaseApiOptions) {
  return {
    async GET(context: PurchaseRequestContext): Promise<Response> {
      if (!context.locals.user || !context.locals.supabase) {
        return failure(401, "unauthorized", "Zaloguj się ponownie.");
      }
      if (new URL(context.request.url).search) {
        return failure(400, "invalid_request", "Lista zakupów nie przyjmuje parametrów wyceny.");
      }
      try {
        const calculation = purchaseCalculationContext(options.now?.(), options.resolveCpi);
        return json(await getPurchases(context.locals.supabase, calculation));
      } catch (error) {
        if (error instanceof PurchaseSessionInvalid) return failure(401, "unauthorized", "Zaloguj się ponownie.");
        return failure(500, "read_failed", "Nie udało się pobrać zakupów. Spróbuj ponownie.");
      }
    },
    async POST(context: PurchaseRequestContext): Promise<Response> {
      if (!context.locals.user || !context.locals.supabase) {
        return failure(401, "unauthorized", "Zaloguj się ponownie.");
      }
      if (!options.origin || context.request.headers.get("origin") !== options.origin) {
        return failure(403, "forbidden_origin", "Niedozwolone źródło żądania.");
      }
      if (context.request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
        return failure(415, "unsupported_content_type", "Wyślij dane w formacie application/json.");
      }
      let body: unknown;
      try {
        body = await context.request.json();
      } catch {
        return failure(400, "invalid_request", "Nieprawidłowe dane JSON.");
      }
      try {
        const calculation = purchaseCalculationContext(options.now?.(), options.resolveCpi);
        const parsed = purchaseSubmissionSchema(calculation.valuationDate).safeParse(body);
        if (!parsed.success) {
          return json(
            {
              error: "invalid_purchase",
              message: "Popraw dane zakupu.",
              fieldErrors: purchaseFieldErrors(parsed.error),
            },
            400,
          );
        }
        const result = await createPurchase(context.locals.supabase, parsed.data, calculation);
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
  };
}
