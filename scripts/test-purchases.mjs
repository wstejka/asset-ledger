import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { deploymentTargets } from "../src/lib/deployment-config.ts";
import { verifyPurchaseMigration } from "./purchase-migration-test.mjs";
import { verifyPurchaseRpcs } from "./purchase-preview-rpcs.mjs";
import { testTarget, testUsers } from "./security-test-support.mjs";
import { supervise, localProcessEnvironment } from "./local-process-supervisor.mjs";

const args = process.argv.slice(2);
const preview = args.length === 1 && args[0] === "--preview";
const migration = args.length === 1 && args[0] === "--migration";
if (args.length && !preview && !migration) {
  throw new Error("Purchase integration accepts only --preview, --migration, or no arguments");
}
if (process.env.BASE_URL && (preview || migration || process.env.BASE_URL !== "http://localhost:4322")) {
  throw new Error("Purchase integration uses fixed targets; BASE_URL must be unset for preview and migration");
}
// Bound every setup/cleanup HTTP operation independently of the app process deadline.
const originalFetch = globalThis.fetch;
globalThis.fetch = (url, options = {}) =>
  originalFetch(url, {
    ...options,
    signal: globalThis.AbortSignal.any([
      globalThis.AbortSignal.timeout(15_000),
      ...(options.signal ? [options.signal] : []),
    ]),
  });
if (migration) {
  verifyPurchaseMigration();
} else if (preview) {
  const target = testTarget(true);
  if (target.url !== `https://${deploymentTargets.preview.projectRef}.supabase.co`) {
    throw new Error("Purchase preview integration requires the isolated Supabase preview project");
  }
  await testUsers(target, 2, (users) => verifyPurchaseRpcs(target, users));
  console.log("Preview RPC checks passed; synthetic users and purchases removed.");
} else {
  const target = testTarget();
  for (const scenario of ["baseline", "amounts", "missing-cpi"]) {
    await runLocal(target, scenario);
  }
}

async function runLocal(target, scenario) {
  await testUsers(target, 2, async (users) => {
    const directory = await mkdtemp(join(tmpdir(), "purchase-integration-"));
    try {
      await supervise(
        process.execPath,
        [fileURLToPath(new URL("./purchase-integration-worker.mjs", import.meta.url))],
        {
          timeoutMs: 180_000,
          env: localProcessEnvironment(),
          // The privileged key stays in this setup/cleanup process and never reaches Astro.
          input: { target: { url: target.url, key: target.key }, users, directory, scenario },
          onMessage: (message) => {
            if (message.type === "pass" && typeof message.name === "string") console.log(`PASS ${message.name}`);
            if (message.type === "failure" && typeof message.name === "string") console.error(`FAIL ${message.name}`);
          },
        },
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
  console.log(`Purchase integration (${scenario}) passed; local runtime stopped and synthetic users removed.`);
}
