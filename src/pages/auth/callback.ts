import type { APIRoute } from "astro";
import { oauthCallbackSchema } from "@/lib/auth-validation";

export const prerender = false;

export const GET: APIRoute = async (context) => {
  const parsed = oauthCallbackSchema.safeParse(Object.fromEntries(context.url.searchParams));
  if (!parsed.success) return context.redirect("/auth/signin?error=oauth_invalid_callback", 303);
  if (parsed.data.error || parsed.data.error_code) return context.redirect("/auth/signin?error=oauth_denied", 303);
  if (!parsed.data.code) return context.redirect("/auth/signin?error=oauth_invalid_callback", 303);

  const supabase = context.locals.supabase;
  if (!supabase) return new Response("Sign-in is unavailable.", { status: 503 });

  const { error } = await supabase.auth.exchangeCodeForSession(parsed.data.code);
  if (error) return context.redirect("/auth/signin?error=oauth_exchange_failed", 303);
  return context.redirect("/dashboard", 303);
};
