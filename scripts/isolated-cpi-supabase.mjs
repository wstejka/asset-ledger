import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { datasetVersion } from "./inflation-source.mjs";
import { localProcessEnvironment, supervise } from "./local-process-supervisor.mjs";

export const isolatedUrl = "http://127.0.0.1:55421";
const cli = "./node_modules/.bin/supabase";

// Shift only the job clocks in the September project's private migration copies.
// Keep elapsed time (leases), Warsaw date guards and real auth/token clocks intact.
async function prepareHistoricalJobs(directory) {
  const offsetMs = Date.parse("2026-12-20T12:00:00Z") - Date.now();
  for (const [file, count] of [
    ["20261121125307_cpi_publications_and_job_runs.sql", 6],
    ["20261121150000_publish_daily_valuations.sql", 4],
    ["20261121153000_guard_valuation_freshness.sql", 5],
  ]) {
    const path = join(directory, "supabase/migrations", file);
    const sql = await readFile(path, "utf8");
    const clocks = /\b(?:clock|statement)_timestamp\(\)/g;
    assert.equal(sql.match(clocks)?.length, count, `Review historical job clocks in ${file}`);
    const shifted = sql.replace(clocks, (clock) => `(${clock} + interval '${offsetMs} milliseconds')`);
    await writeFile(path, shifted);
  }
  return offsetMs;
}

async function prepareSeptemberSeed(directory) {
  const seed = join(directory, "supabase/migrations/20261121125308_seed_cpi_publications.sql");
  const source = await readFile(seed, "utf8");
  const [, json] = source.split("$cpi_seed$");
  const { observations, rateFixings } = JSON.parse(json);
  const october = observations.pop();
  assert.equal(october.dataMonth, "2026-10");
  assert.equal(rateFixings.pop().observationId, october.id);
  assert.equal(observations.at(-1).dataMonth, "2026-09");
  const version = datasetVersion(observations, rateFixings);
  const content = JSON.stringify({ observations, rateFixings });
  assert.ok(!content.includes("$cpi_seed$"));
  await writeFile(seed, `select portfolio_jobs.import_cpi_dataset('${version}', $cpi_seed$${content}$cpi_seed$);\n`);
}

function localCredentials(directory, env) {
  let status;
  try {
    status = JSON.parse(
      execFileSync(cli, ["status", "--workdir", directory, "-o", "json"], {
        env,
        encoding: "utf8",
        stdio: "pipe",
        timeout: 20_000,
        killSignal: "SIGKILL",
      }),
    );
  } catch {
    throw new Error("Local Supabase status failed; credential output withheld");
  }
  const { API_URL: url, ANON_KEY: key, SERVICE_ROLE_KEY: adminKey, JWT_SECRET: secret } = status;
  if (url !== isolatedUrl || !key || !adminKey || !secret)
    throw new Error("Missing isolated Supabase credentials or unexpected URL");
  const encode = (json) => Buffer.from(JSON.stringify(json)).toString("base64url");
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({ role: "asset_ledger_portfolio_job", exp: Math.floor(Date.now() / 1000) + 900 });
  const token = header + "." + payload;
  const jobJwt = token + "." + createHmac("sha256", secret).update(token).digest("base64url");
  return { target: { url, key, adminKey }, jobJwt };
}

export async function withIsolatedCpiSupabase(month, run) {
  if ((process.env.ASSET_LEDGER_TEST_SUPABASE_URL ?? isolatedUrl) !== isolatedUrl)
    throw new Error("CPI integration requires disposable local Supabase on 127.0.0.1:55421");
  const env = { ...localProcessEnvironment(), SUPABASE_TELEMETRY_DISABLED: "1" };
  const host = execFileSync("docker", ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], {
    env,
    encoding: "utf8",
    timeout: 10_000,
    killSignal: "SIGKILL",
  }).trim();
  assert.match(host, /^unix:\/\/\/[^\r\n]+$/, "CPI tests require a local Docker socket");
  env.DOCKER_HOST = host;
  // The CLI truncates long project IDs on start but uses the literal ID on stop.
  const project = "asset-ledger-cpi-" + randomBytes(8).toString("hex");
  const directory = await mkdtemp(join(tmpdir(), "portfolio-cpi-integration-"));
  const invoke = async (args, timeoutMs) => {
    try {
      await supervise(cli, [...args, "--workdir", directory], { env, timeoutMs });
    } catch (cause) {
      throw new Error(`Supabase ${args[0]} failed for disposable project ${project}`, { cause });
    }
  };
  try {
    await cp("supabase/migrations", join(directory, "supabase/migrations"), { recursive: true });
    const config = await readFile("supabase/config.toml", "utf8");
    assert.match(config, /^project_id = "asset-ledger"$/m);
    assert.match(config, /^port = 54321$/m);
    assert.match(config, /^port = 54322$/m);
    await writeFile(
      join(directory, "supabase/config.toml"),
      config
        .replace(/^project_id = "asset-ledger"$/m, `project_id = "${project}"`)
        .replace(/^(\w*port = )5432(\d)$/gm, (_, prefix, digit) => prefix + "5542" + digit)
        .replaceAll("localhost:4321", "localhost:4322"),
    );
    let offsetMs = 0;
    if (month === "2026-09") {
      await prepareSeptemberSeed(directory);
      offsetMs = await prepareHistoricalJobs(directory);
    }
    console.log(`Starting disposable Supabase ${project}, CPI through ${month}`);
    try {
      await invoke(
        [
          "start",
          "--exclude",
          "realtime,storage-api,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor",
        ],
        180_000,
      );
      await run({ ...localCredentials(directory, env), directory, month, offsetMs });
    } finally {
      await invoke(["stop", "--no-backup", "--project-id", project], 60_000);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
