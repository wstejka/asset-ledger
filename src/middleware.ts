import { defineMiddleware } from "astro:middleware";
import { createClient } from "@/lib/supabase";
import { assertDeploymentConfiguration } from "@/lib/deployment-config";
import { APP_ENV, APP_ORIGIN, EXPECTED_SUPABASE_PROJECT_REF, SUPABASE_URL, SUPABASE_KEY } from "astro:env/server";

const PROTECTED_ROUTES = ["/dashboard"];

export const onRequest = defineMiddleware(async (context, next) => {
  try {
    assertDeploymentConfiguration(
      {
        environment: APP_ENV,
        origin: APP_ORIGIN,
        expectedProjectRef: EXPECTED_SUPABASE_PROJECT_REF,
        supabaseUrl: SUPABASE_URL,
        supabaseKey: SUPABASE_KEY,
      },
      context.request.url,
    );
  } catch {
    return new Response("Service unavailable: application configuration is invalid.", {
      status: 503,
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  const authHeaders = new Headers({
    "Cache-Control": "private, no-store",
    Pragma: "no-cache",
    Expires: "0",
  });
  const supabase = createClient(context.request.headers, context.cookies, authHeaders, APP_ENV !== "local");
  context.locals.supabase = supabase;

  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    context.locals.user = user ?? null;
  } else {
    context.locals.user = null;
  }

  const needsLogin = PROTECTED_ROUTES.some((route) => context.url.pathname.startsWith(route)) && !context.locals.user;
  const response = needsLogin ? context.redirect("/auth/signin") : await next();
  authHeaders.forEach((value, name) => {
    response.headers.set(name, value);
  });
  return response;
});
