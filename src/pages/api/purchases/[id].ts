import type { APIRoute } from "astro";
import { APP_ORIGIN } from "astro:env/server";
import { createPurchaseHandlers } from "@/lib/purchase-api";

export const prerender = false;

const handlers = createPurchaseHandlers({ origin: APP_ORIGIN });
export const PATCH: APIRoute = (context) => handlers.PATCH(context, context.params.id);
