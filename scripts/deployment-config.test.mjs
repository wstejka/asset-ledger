import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { assertDeploymentConfiguration } from "../src/lib/deployment-config.ts";
import jobs from "../workers/jobs/index.ts";

const preview = {
  environment: "preview",
  origin: "https://asset-ledger-preview.wstejka-936.workers.dev",
  expectedProjectRef: "uuzarnpwhugwbqymxxoz",
  supabaseUrl: "https://uuzarnpwhugwbqymxxoz.supabase.co",
  supabaseKey: "sb_publishable_test_only",
};
const production = {
  ...preview,
  environment: "production",
  origin: "https://asset-ledger.wstejka-936.workers.dev",
  expectedProjectRef: "kiruoobulahahucgdkgy",
  supabaseUrl: "https://kiruoobulahahucgdkgy.supabase.co",
};

test("valid production and isolated preview configurations are accepted", () => {
  assert.doesNotThrow(() => assertDeploymentConfiguration(preview, preview.origin));
  assert.doesNotThrow(() => assertDeploymentConfiguration(production, production.origin));
});

test("preview rejects copied production credentials, even if the expected ref is also copied", () => {
  assert.throws(() =>
    assertDeploymentConfiguration(
      { ...preview, supabaseUrl: production.supabaseUrl, expectedProjectRef: production.expectedProjectRef },
      preview.origin,
    ),
  );
});

test("a preview host cannot run a fully copied production configuration", () => {
  assert.throws(() => assertDeploymentConfiguration(production, preview.origin));
});

test("privileged and malformed app keys fail closed", () => {
  const serviceRole = `e30.${Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url")}.test`;
  for (const supabaseKey of ["", "sb_secret_test_only", serviceRole, "invalid.jwt.key"]) {
    assert.throws(() => assertDeploymentConfiguration({ ...preview, supabaseKey }, preview.origin));
  }
});

test("a legacy anon JWT is accepted as an app key", () => {
  const supabaseKey = `e30.${Buffer.from(JSON.stringify({ role: "anon" })).toString("base64url")}.test`;
  assert.doesNotThrow(() => assertDeploymentConfiguration({ ...preview, supabaseKey }, preview.origin));
});

test("missing environment and missing runtime credentials fail closed", () => {
  assert.throws(() => assertDeploymentConfiguration({ ...preview, environment: undefined }, preview.origin));
  assert.throws(() => assertDeploymentConfiguration({ ...preview, supabaseUrl: undefined }, preview.origin));
});

test("local mode permits loopback services but rejects a hosted database or public host", () => {
  const local = { ...preview, environment: "local", supabaseUrl: "http://127.0.0.1:54321" };
  assert.doesNotThrow(() => assertDeploymentConfiguration(local, "http://localhost:4321"));
  assert.throws(() =>
    assertDeploymentConfiguration({ ...local, supabaseUrl: production.supabaseUrl }, "http://localhost:4321"),
  );
  assert.throws(() => assertDeploymentConfiguration(local, preview.origin));
});

test("unimplemented jobs stay disabled and never report enabled work as successful", () => {
  const event = { scheduledTime: 0, cron: "0 2 * * *" };
  assert.doesNotThrow(() => jobs.scheduled(event, { JOBS_ENABLED: "false" }));
  assert.throws(() => jobs.scheduled(event, { JOBS_ENABLED: "true" }));
  assert.throws(() => jobs.scheduled(event, {}));
});

// Temporary race probe: make the older master build finish after its successor.
test("release coordination probe: older build delay", async () => {
  await delay(120_000);
});
