import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { deploymentTargets } from "../src/lib/deployment-config.ts";

const environment = process.argv[2];
if (environment !== "production" && environment !== "preview") {
  throw new Error("Specify the built environment: production or preview.");
}

const config = JSON.parse(readFileSync(new URL("../dist/server/wrangler.json", import.meta.url), "utf8"));
const target = deploymentTargets[environment];
assert.equal(config.name, target.workerName, "Built Worker name does not match the release target.");
assert.equal(config.account_id, "936a9645b96bf09e856bc35ab042e058", "Unexpected Cloudflare account.");
assert.equal(config.vars.APP_ENV, environment, "Built environment does not match the release target.");
assert.equal(config.vars.APP_ORIGIN, target.origin, "Unexpected app origin.");
assert.equal(config.vars.EXPECTED_SUPABASE_PROJECT_REF, target.projectRef, "Unexpected Supabase project reference.");
assert.equal(config.preview_urls, environment === "preview", "Unexpected Version URL setting.");
assert.equal(
  config.workers_dev,
  environment === "preview",
  "Production public traffic must remain disabled during Builds bootstrap.",
);
assert.equal(config.kv_namespaces?.length ?? 0, 0, "Unexpected KV provisioning.");
assert.equal(config.images, undefined, "Unexpected Images provisioning.");
console.log(`Verified built Worker: ${target.workerName}, environment: ${environment}.`);
