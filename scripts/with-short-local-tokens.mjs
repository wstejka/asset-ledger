import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const configPath = "supabase/config.toml";
const original = readFileSync(configPath, "utf8");
if (!/^project_id = "asset-ledger"$/m.test(original) || !/^jwt_expiry = 3600$/m.test(original)) {
  throw new Error("Expected default local AssetLedger token configuration");
}
try {
  await fetch("http://127.0.0.1:4321");
  throw new Error("Stop the existing local app before running this test");
} catch (error) {
  if (error.message === "Stop the existing local app before running this test") throw error;
}

function run(command, args, silent = false) {
  try {
    execFileSync(command, args, {
      stdio: silent ? ["ignore", "pipe", "pipe"] : "inherit",
      env: {
        ...process.env,
        ASTRO_TELEMETRY_DISABLED: "1",
        WRANGLER_LOG_PATH: "/private/tmp/asset-ledger-session-test.log",
      },
    });
  } catch {
    throw new Error(`${command} ${args[0]} failed; captured secret-bearing CLI output is withheld`);
  }
}

let appStarted = false;
let changed = false;
try {
  console.log("Temporarily restarting local Supabase with 60-second access tokens; local data is preserved.");
  writeFileSync(configPath, original.replace(/^jwt_expiry = 3600$/m, "jwt_expiry = 60"));
  changed = true;
  run("./node_modules/.bin/supabase", ["stop"], true);
  run("./node_modules/.bin/supabase", ["start"], true);
  run("npm", ["run", "build"]);
  run("./node_modules/.bin/astro", ["preview", "--host", "127.0.0.1", "--port", "4321"], true);
  appStarted = true;
  run("node", ["scripts/test-session-refresh.mjs"]);
} finally {
  try {
    if (appStarted) run("./node_modules/.bin/astro", ["preview", "stop"], true);
  } finally {
    if (changed) {
      writeFileSync(configPath, original);
      run("./node_modules/.bin/supabase", ["stop"], true);
      run("./node_modules/.bin/supabase", ["start"], true);
      console.log("Restored local Supabase to 3600-second tokens. Hosted configuration was not changed.");
    }
  }
}
