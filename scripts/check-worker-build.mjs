import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { deploymentTargets } from "../src/lib/deployment-config.ts";

export const cloudflareAccountId = "936a9645b96bf09e856bc35ab042e058";
export const builtAppConfigPath = "dist/server/wrangler.json";

export function assertBuiltWorkerConfig(config, environment) {
  const target = deploymentTargets[environment];
  assert.equal(config.name, target.workerName, "Built Worker name does not match the release target.");
  assert.equal(config.account_id, cloudflareAccountId, "Unexpected Cloudflare account.");
  assert.equal(config.vars.APP_ENV, environment, "Built environment does not match the release target.");
  assert.equal(config.vars.APP_ORIGIN, target.origin, "Unexpected app origin.");
  assert.equal(config.vars.EXPECTED_SUPABASE_PROJECT_REF, target.projectRef, "Unexpected Supabase project reference.");
  assert.equal(config.preview_urls, false, "Unexpected Version URL setting.");
  assert.equal(config.workers_dev, environment === "preview", "Unexpected workers.dev setting.");
  assert.equal(config.route, undefined, "The app must not have an alternate route during this release.");
  assert.equal(config.routes?.length ?? 0, 0, "The app must not have alternate routes during this release.");
  assert.equal(config.kv_namespaces?.length ?? 0, 0, "Unexpected KV provisioning.");
  assert.equal(config.images, undefined, "Unexpected Images provisioning.");
}

export function readBuiltWorkerConfig() {
  return JSON.parse(readFileSync(new URL(`../${builtAppConfigPath}`, import.meta.url), "utf8"));
}

if (import.meta.main) {
  const environment = process.argv[2];
  if (environment !== "production" && environment !== "preview") {
    throw new Error("Specify the built environment: production or preview.");
  }
  assertBuiltWorkerConfig(readBuiltWorkerConfig(), environment);
  console.log(`Verified built Worker: ${deploymentTargets[environment].workerName}, environment: ${environment}.`);
}
