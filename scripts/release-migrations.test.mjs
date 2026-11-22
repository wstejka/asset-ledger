import assert from "node:assert/strict";
import test from "node:test";
import { deploymentTargets } from "../src/lib/deployment-config.ts";
import { createReleaseDatabase, pendingReleaseMigrations, releaseDatabaseUrl } from "./release-migrations.mjs";

const ref = deploymentTargets.preview.projectRef;
const pool = `postgres://postgres.${ref}:synthetic@aws-0-eu-central-1.pooler.supabase.com:5432/postgres`;
const files = ["20261121125308_seed.sql", "20261121153000_guard.sql"];
const versions = files.map((file) => file.slice(0, 14));
const history = (applied) => ({
  migrations: versions.map((local, index) => ({ local, remote: index < applied ? local : "" })),
});
const pushResult = (migrations, dryRun) => ({
  migrations,
  dryRun,
  upToDate: migrations.length === 0,
  roles: [],
  seeds: [],
});
const portfolioChecks = {
  cpi_rpc: true,
  user_can_read_cpi: true,
  worker_can_read_cpi: true,
  worker_can_start: true,
  anon_cpi_denied: true,
  cpi_write_guard: true,
  cpi_seed_present: true,
};

test("connects only to the selected Supabase project over TLS on the session port", () => {
  assert.equal(releaseDatabaseUrl("preview", pool), `${pool}?sslmode=require`);
  const prod = `postgresql://postgres:synthetic@db.${deploymentTargets.production.projectRef}.supabase.co:5432/postgres`;
  assert.equal(releaseDatabaseUrl("production", `${prod}?sslmode=verify-full`), `${prod}?sslmode=verify-full`);
  assert.throws(() => releaseDatabaseUrl("preview", prod), /do not select/);
  assert.throws(() => releaseDatabaseUrl("production", pool), /do not select/);
  assert.throws(
    () => releaseDatabaseUrl("preview", pool.replace(".supabase.com", ".supabase.com.example.test")),
    /do not select/,
  );
  assert.throws(() => releaseDatabaseUrl("preview", pool.replace("5432", "6543")), /5432/);
  assert.throws(() => releaseDatabaseUrl("preview", `${pool}?sslmode=prefer`), /TLS/);
  assert.throws(() => releaseDatabaseUrl("preview", `${pool}?sslmode=require&host=db.example.test`), /TLS/);
});

test("allows an applied migration prefix but rejects gaps and remote-only catalog versions", () => {
  assert.deepEqual(pendingReleaseMigrations(files, history(1)), [files[1]]);
  assert.throws(
    () =>
      pendingReleaseMigrations(files, {
        migrations: [...history(2).migrations, { local: "", remote: "20261121180000" }],
      }),
    /unexpected versions/,
  );
  assert.throws(
    () =>
      pendingReleaseMigrations(files, {
        migrations: [
          { local: versions[0], remote: "" },
          { local: versions[1], remote: versions[1] },
        ],
      }),
    /gap/,
  );
  assert.throws(() => pendingReleaseMigrations([files[0], files[0]], history(2)), /unique ordered/);
});

test("a release agrees on its pending files, applies without Vault, and reads back the schema", async () => {
  let applied = 1;
  const commands = [];
  const database = createReleaseDatabase("preview", pool, async (_command, args, options) => {
    const [group, verb] = args;
    assert.equal(options.capture, true);
    assert.ok(!options.env.CLOUDFLARE_API_TOKEN);
    if (group === "migration") return JSON.stringify(history(applied));
    if (verb === "push") {
      assert.ok(args.includes("--skip-vault"));
      const pending = files.slice(applied);
      const dryRun = args.includes("--dry-run");
      commands.push(dryRun ? "dry-run" : "apply");
      if (!dryRun) {
        assert.ok(args.includes("--yes"));
        applied = files.length;
      }
      return JSON.stringify(pushResult(pending, dryRun));
    }
    commands.push("schema");
    assert.deepEqual(args.slice(3, 5), ["--agent", "no"]);
    return JSON.stringify([portfolioChecks]);
  });

  await assert.rejects(database.applyMigrations(files, []), /changed after approval/);
  assert.deepEqual(commands, ["dry-run"]);
  await database.applyMigrations(files, [files[1]]);
  await database.applyMigrations(files, []);
  assert.deepEqual(commands, ["dry-run", "dry-run", "apply", "dry-run", "schema", "dry-run", "schema"]);
});

test("catalog readback only applies when the reviewed SHA carries the respective migrations", async () => {
  let query;
  const database = createReleaseDatabase("preview", pool, async (_command, args) => {
    query = args[2];
    return JSON.stringify([portfolioChecks]);
  });
  await database.assertPortfolioSchema(files);
  assert.ok(!query.includes("bond_catalog"));
  await assert.rejects(
    database.assertPortfolioSchema([...files, "20261121180000_create_bond_catalog.sql"]),
    /S-07 catalog readback/,
  );
  assert.match(query, /get_bond_catalog/);
  assert.ok(!query.includes("bond_catalog.issues"));
});

test("malformed dry-runs and unexpected seed or migration output fail closed", async () => {
  for (const output of [
    "unknown stdout",
    JSON.stringify(pushResult(files, true)),
    JSON.stringify({ ...pushResult([files[1]], true), seeds: ["seed.sql"] }),
  ]) {
    let dryRunCalls = 0;
    const database = createReleaseDatabase("preview", pool, async (_command, args) => {
      if (args[0] === "migration") return JSON.stringify(history(1));
      assert.ok(args.includes("--dry-run"));
      dryRunCalls += 1;
      return output;
    });
    await assert.rejects(
      database.applyMigrations(files, [files[1]]),
      /unexpected JSON|Unexpected Supabase|different migration set/,
    );
    assert.equal(dryRunCalls, 1);
  }
});
