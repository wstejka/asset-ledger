import type { APIRoute } from "astro";
import { APP_ORIGIN } from "astro:env/server";
import { oauthStartSchema } from "@/lib/auth-validation";

export const prerender = false;

export const GET: APIRoute = async (context) => {
  if (!oauthStartSchema.safeParse(Object.fromEntries(context.url.searchParams)).success) {
    return new Response("Invalid sign-in request.", { status: 400 });
  }

  const origin = APP_ORIGIN ?? context.url.origin;
  // Begin PKCE on the canonical host so callback cookies stay on the same host.
  if (context.url.origin !== origin) {
    return context.redirect(new URL("/api/auth/google", origin).href, 303);
  }

  const supabase = context.locals.supabase;
  if (!supabase) return new Response("Sign-in is unavailable.", { status: 503 });

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: new URL("/auth/callback", origin).href,
      skipBrowserRedirect: true,
      scopes: "openid email profile",
    },
  });

  if (error || !data.url) return context.redirect("/auth/signin?error=oauth_start_failed", 303);
  return context.redirect(data.url, 303);
};
