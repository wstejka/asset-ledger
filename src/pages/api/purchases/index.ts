import type { APIRoute } from "astro";
import { APP_ORIGIN } from "astro:env/server";
import { createPurchaseHandlers } from "@/lib/purchase-api";

export const prerender = false;

const handlers = createPurchaseHandlers({ origin: APP_ORIGIN });
export const GET: APIRoute = (context) => handlers.GET(context);
export const POST: APIRoute = (context) => handlers.POST(context);
