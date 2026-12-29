import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseEnv } from "node:util";
import { localProcessEnvironment, supervise } from "./local-process-supervisor.mjs";
import { isPublicSupabaseKey } from "../src/lib/deployment-config.ts";

const port = "4323";
const origin = `http://localhost:${port}`;
const { E2E_USERNAME, E2E_PASSWORD } = parseEnv(readFileSync(".env.e2e", "utf8"));
if (!E2E_USERNAME || !E2E_PASSWORD) throw new Error("Set E2E_USERNAME and E2E_PASSWORD in .env.e2e.");

const local = parseEnv(readFileSync(".dev.vars", "utf8"));
if (
  local.APP_ENV !== "local" ||
  local.EXPECTED_SUPABASE_PROJECT_REF !== "local" ||
  local.SUPABASE_URL !== "http://127.0.0.1:54321" ||
  !local.SUPABASE_KEY ||
  !isPublicSupabaseKey(local.SUPABASE_KEY)
) {
  throw new Error("E2E requires local Supabase and its public key in .dev.vars.");
}
const bindings = {
  APP_ENV: "local",
  APP_ORIGIN: origin,
  EXPECTED_SUPABASE_PROJECT_REF: "local",
  SUPABASE_URL: local.SUPABASE_URL,
  SUPABASE_KEY: local.SUPABASE_KEY,
};

// Astro and Wrangler resolve files relative to the project. Build a disposable
// snapshot so neither server can pick up the other's origin, cache or dist.
const root = mkdtempSync(join(tmpdir(), "asset-ledger-e2e-"));
try {
  for (const path of [
    "src",
    "public",
    "tests/e2e",
    "package.json",
    "astro.config.mjs",
    "tsconfig.json",
    "wrangler.jsonc",
    "playwright.config.ts",
  ]) {
    cpSync(path, join(root, path), { recursive: true });
  }
  symlinkSync(resolve("node_modules"), join(root, "node_modules"), "junction");
  const vars = Object.entries(bindings)
    .map(([name, value]) => `${name}=${JSON.stringify(value)}`)
    .join("\n");
  writeFileSync(join(root, ".dev.vars"), vars + "\n", { mode: 0o600 });

  await supervise(
    process.execPath,
    [
      resolve("node_modules/@playwright/test/cli.js"),
      "test",
      "--reporter=list,html",
      "--global-timeout=180000",
      ...process.argv.slice(2),
    ],
    {
      cwd: root,
      timeoutMs: 210_000,
      inheritOutput: true,
      env: {
        ...localProcessEnvironment(),
        ...bindings,
        E2E_USERNAME,
        E2E_PASSWORD,
        E2E_PORT: port,
        PLAYWRIGHT_HTML_OPEN: "never",
        PLAYWRIGHT_HTML_OUTPUT_DIR: resolve("playwright-report"),
      },
    },
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}
