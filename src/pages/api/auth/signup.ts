import type { APIRoute } from "astro";
import { APP_ENV } from "astro:env/server";
import { passwordAuthSchema } from "@/lib/auth-validation";

export const prerender = false;

export const POST: APIRoute = async (context) => {
  if (APP_ENV !== "local") return new Response("Not found.", { status: 404 });
  const form = await context.request.formData();
  const parsed = passwordAuthSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return new Response("Invalid signup request.", { status: 400 });

  const supabase = context.locals.supabase;
  if (!supabase) {
    return context.redirect(`/auth/signup?error=${encodeURIComponent("Supabase is not configured")}`);
  }
  const { error } = await supabase.auth.signUp(parsed.data);

  if (error) {
    return context.redirect(`/auth/signup?error=${encodeURIComponent(error.message)}`);
  }

  return context.redirect("/auth/confirm-email");
};
