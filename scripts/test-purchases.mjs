import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { testTarget, testUsers } from "./security-test-support.mjs";
import { supervise, localProcessEnvironment } from "./local-process-supervisor.mjs";

if (process.argv.length !== 2) throw new Error("Purchase integration accepts local execution only");
if (process.env.BASE_URL && process.env.BASE_URL !== "http://localhost:4321") {
  throw new Error("Purchase integration requires canonical local origin");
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
const target = testTarget();
await testUsers(target, 2, async (users) => {
  const directory = await mkdtemp(join(tmpdir(), "purchase-integration-"));
  try {
    await supervise(process.execPath, [fileURLToPath(new URL("./purchase-integration-worker.mjs", import.meta.url))], {
      timeoutMs: 180_000,
      env: localProcessEnvironment(),
      // The privileged key stays in this setup/cleanup process and never reaches Astro.
      input: { target: { url: target.url, key: target.key }, users, directory },
      onMessage: (message) => {
        if (message.type === "pass" && typeof message.name === "string") console.log(`PASS ${message.name}`);
        if (message.type === "failure" && typeof message.name === "string") console.error(`FAIL ${message.name}`);
      },
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
console.log("Purchase integration passed; local runtime stopped and synthetic users removed.");
