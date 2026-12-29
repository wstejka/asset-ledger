import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { isPublicSupabaseKey } from "../../src/lib/deployment-config.ts";

// Playwright reads the process environment. The local Cloudflare worker reads .dev.vars.
export function localSupabase(baseURL: string | undefined) {
  const url = "http://127.0.0.1:54321";
  const key = process.env.SUPABASE_KEY;
  if (
    !baseURL ||
    !/^http:\/\/localhost:\d+$/.test(baseURL) ||
    process.env.CLOUDFLARE_ENV ||
    !key ||
    !isPublicSupabaseKey(key)
  ) {
    throw new Error("E2E requires local Astro preview and the local Supabase public key.");
  }
  const worker = parseEnv(readFileSync(".dev.vars", "utf8"));
  for (const env of [process.env, worker]) {
    if (
      env.APP_ENV !== "local" ||
      env.EXPECTED_SUPABASE_PROJECT_REF !== "local" ||
      env.APP_ORIGIN !== baseURL ||
      env.SUPABASE_URL !== url ||
      env.SUPABASE_KEY !== key
    ) {
      throw new Error(`Check .env and .dev.vars. Both must target ${baseURL} and local Supabase at ${url}.`);
    }
  }
  return { url, key };
}
