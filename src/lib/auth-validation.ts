import { z } from "zod";

export const oauthStartSchema = z.object({}).strict();

export const oauthCallbackSchema = z
  .object({
    code: z.string().min(1).max(4096).optional(),
    error: z.string().max(256).optional(),
    error_code: z.string().max(256).optional(),
    error_description: z.string().max(4096).optional(),
  })
  .strict();

export const passwordAuthSchema = z.object({
  email: z.email().max(320),
  password: z.string().min(1).max(4096),
});

const oauthErrorMessages: Record<string, string> = {
  oauth_start_failed: "Google sign-in could not start. Please try again.",
  oauth_denied: "Google sign-in was cancelled or denied. Please try again.",
  oauth_invalid_callback: "The sign-in link is invalid. Please start a new Google sign-in.",
  oauth_exchange_failed: "The sign-in link expired or could not be verified. Please start a new Google sign-in.",
};

export function getOAuthErrorMessage(error: string | null): string | null {
  if (!error) return null;
  return Object.hasOwn(oauthErrorMessages, error)
    ? oauthErrorMessages[error]
    : "Sign-in could not be completed. Please try again.";
}
