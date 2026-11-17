import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

export const previewRef = "uuzarnpwhugwbqymxxoz";

// Credentials stay in this process. Never serialize CLI output or Supabase sessions.
export function testTarget(preview = false) {
  const cli = (args) => {
    try {
      return JSON.parse(
        execFileSync("./node_modules/.bin/supabase", args, {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
          env: { ...process.env, NODE_USE_SYSTEM_CA: "1", SUPABASE_API_MAX_RETRIES: "0" },
        }),
      );
    } catch {
      throw new Error("Supabase test credential lookup failed; CLI output withheld to protect credentials");
    }
  };
  if (!preview) {
    const status = cli(["status", "--output", "json"]);
    if (status.API_URL !== "http://127.0.0.1:54321") throw new Error("Unexpected local test target");
    return { url: status.API_URL, key: status.ANON_KEY, adminKey: status.SERVICE_ROLE_KEY };
  }
  const result = cli([
    "projects",
    "api-keys",
    "--project-ref",
    previewRef,
    "--output-format",
    "json",
    "--dns-resolver",
    "https",
  ]);
  const keys = result.keys;
  const key = keys.find((entry) => entry.type === "publishable")?.api_key;
  // Listed modern secret keys may not be usable plaintext. Use the existing
  // legacy service_role only in this protected setup process, never in the app.
  const adminKey = keys.find((entry) => entry.name === "service_role")?.api_key;
  if (!key || !adminKey) throw new Error("Preview test credentials unavailable");
  return { url: `https://${previewRef}.supabase.co`, key, adminKey };
}

export function client(target, privileged = false) {
  return createClient(target.url, privileged ? target.adminKey : target.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function testUsers(target, count, run) {
  const admin = client(target, true);
  const users = [];
  let runError;
  let cleanupFailed = false;
  try {
    for (let index = 0; index < count; index++) {
      const email = `security-test-${randomUUID()}@example.com`;
      const password = randomUUID() + "aA1!";
      const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (error || !data.user) throw new Error("Synthetic test user creation failed");
      users.push({ id: data.user.id, email, password });
    }
    await run(users);
  } catch (error) {
    runError = error;
  } finally {
    for (const user of users) {
      // Only delete identities created by this invocation. Their fixtures cascade.
      const { error } = await admin.auth.admin.deleteUser(user.id);
      cleanupFailed ||= Boolean(error);
    }
  }
  if (cleanupFailed)
    throw new Error("Synthetic user cleanup failed; inspect security-test identities in the test project");
  if (runError) throw runError;
}

export function check(condition, description) {
  if (!condition) throw new Error(description);
  console.log(`PASS ${description}`);
}
