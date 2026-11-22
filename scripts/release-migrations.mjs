import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import { deploymentTargets } from "../src/lib/deployment-config.ts";
import { localProcessEnvironment } from "./local-process-supervisor.mjs";
import { runReleaseCommand } from "./preview-release.mjs";

const supabase = fileURLToPath(new URL("../node_modules/.bin/supabase", import.meta.url));
const directory = new URL("../supabase/migrations/", import.meta.url);
const filenamePattern = /^(\d{14})_[A-Za-z0-9_-]+\.sql$/;

export function releaseDatabaseUrl(environment, connection) {
  const target = deploymentTargets[environment];
  assert.ok(target, "Unknown Supabase release environment.");
  const url = URL.parse(connection ?? "");
  assert.ok(
    url &&
      ["postgres:", "postgresql:"].includes(url.protocol) &&
      url.password &&
      url.pathname === "/postgres" &&
      !url.hash &&
      ["", "5432"].includes(url.port),
    "Use a PostgreSQL connection for the target project's postgres database on port 5432.",
  );
  const direct = url.hostname === `db.${target.projectRef}.supabase.co` && /^[A-Za-z_][\w-]*$/.test(url.username);
  const [poolRole, projectRef, extra] = url.username.split(".");
  const pooled =
    /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) &&
    /^[A-Za-z_][\w-]*$/.test(poolRole) &&
    projectRef === target.projectRef &&
    extra === undefined;
  assert.ok(direct || pooled, "Supabase connection host and user do not select the release project.");
  const options = [...url.searchParams];
  assert.ok(
    options.length === 0 ||
      (options.length === 1 &&
        options[0][0] === "sslmode" &&
        ["require", "verify-ca", "verify-full"].includes(options[0][1])),
    "Supabase connection requires TLS and accepts only an explicit sslmode option.",
  );
  if (!url.searchParams.has("sslmode")) url.searchParams.set("sslmode", "require");
  return url.href;
}

function migrationVersions(files) {
  const versions = files.map((file) => {
    const match = filenamePattern.exec(file);
    assert.ok(match, "Expected a timestamped SQL migration filename.");
    return match[1];
  });
  assert.ok(versions.length > 0, "The release must contain its Supabase migration history.");
  assert.deepEqual(versions, [...new Set(versions)].sort(), "Expected unique ordered migration timestamps.");
  return versions;
}

export async function readReleaseMigrationFiles() {
  const prefix = "supabase/migrations/";
  const tracked = await runReleaseCommand("git", ["ls-tree", "-r", "--name-only", "HEAD", "--", prefix], {
    capture: true,
    label: "Committed migration files",
  });
  const files = tracked
    .trim()
    .split("\n")
    .map((path) => path.slice(prefix.length));
  migrationVersions(files);
  const entries = readdirSync(directory, { withFileTypes: true });
  assert.ok(
    entries.every((entry) => entry.isFile()),
    "Supabase migrations require regular checkout files.",
  );
  const checkoutFiles = entries.map((entry) => entry.name).sort();
  assert.deepEqual(checkoutFiles, files, "Supabase migration files differ from the committed checkout.");
  return files;
}

export function pendingReleaseMigrations(files, history) {
  const versions = migrationVersions(files);
  assert.ok(Array.isArray(history?.migrations), "Malformed Supabase migration history.");
  const rows = history.migrations;
  assert.ok(
    rows.length === versions.length && rows.every((row, index) => row?.local === versions[index]),
    "Supabase history contains unexpected versions or differs from the checkout (including shared catalog migrations).",
  );
  const firstPending = rows.findIndex(({ remote }) => remote === "");
  const applied = firstPending === -1 ? rows.length : firstPending;
  assert.ok(
    rows.every(({ local, remote }, index) => remote === (index < applied ? local : "")),
    "Supabase history has a gap or diverges from the checkout.",
  );
  return files.slice(applied);
}

function assertMigrationPush(report, pending, dryRun) {
  assert.ok(
    report?.dryRun === dryRun &&
      report.upToDate === (pending.length === 0) &&
      Array.isArray(report.seeds) &&
      report.seeds.length === 0 &&
      Array.isArray(report.roles) &&
      report.roles.length === 0,
    "Unexpected Supabase db push result.",
  );
  assert.ok(
    Array.isArray(report.migrations) &&
      report.migrations.length === pending.length &&
      report.migrations.every((file, index) => file === pending[index]),
    "Supabase db push returned a different migration set.",
  );
}

const portfolioSchemaSql = `
  select
    to_regprocedure('public.get_portfolio_cpi()') is not null as cpi_rpc,
    coalesce(has_function_privilege('authenticated', to_regprocedure('public.get_portfolio_cpi()'), 'execute'), false)
      as user_can_read_cpi,
    coalesce(has_function_privilege('asset_ledger_portfolio_job', to_regprocedure('public.get_portfolio_cpi()'), 'execute'),
      false) as worker_can_read_cpi,
    coalesce(has_function_privilege('asset_ledger_portfolio_job',
      to_regprocedure('public.begin_portfolio_job(timestamptz,text,integer)'), 'execute'), false) as worker_can_start,
    not coalesce(has_function_privilege('anon', to_regprocedure('public.get_portfolio_cpi()'), 'execute'), true)
      as anon_cpi_denied,
    exists (select 1 from pg_trigger where tgrelid = to_regclass('public.purchases')
      and tgname = 'purchases_require_current_cpi' and not tgisinternal and tgenabled in ('O', 'A'))
      as cpi_write_guard,
    exists (select 1 from portfolio_jobs.cpi_datasets) as cpi_seed_present`;

const catalogSchemaChecks = [
  [
    "20261121180000",
    "catalog_read_grants",
    `
    coalesce(has_function_privilege('authenticated', to_regprocedure('public.get_bond_catalog()'), 'execute'), false)
    and coalesce(has_function_privilege('asset_ledger_portfolio_job', to_regprocedure('public.get_bond_catalog()'), 'execute'), false)
    and not coalesce(has_function_privilege('anon', to_regprocedure('public.get_bond_catalog()'), 'execute'), true)
  `,
  ],
  ["20261121180001", "catalog_seed_present", "exists (select 1 from bond_catalog.issues)"],
  [
    "20261121180002",
    "catalog_import_rpc",
    `
    coalesce(has_function_privilege('asset_ledger_catalog_job',
      to_regprocedure('public.start_bond_catalog_run(text,timestamptz,date)'), 'execute'), false)
  `,
  ],
  [
    "20261121180003",
    "catalog_purchase_guards",
    `
    (select count(*) from pg_trigger where tgrelid = to_regclass('public.purchases')
      and tgname in ('purchases_require_published_issue_on_insert', 'purchases_require_published_issue_on_update')
      and not tgisinternal and tgenabled in ('O', 'A')) = 2
  `,
  ],
];

export function createReleaseDatabase(environment, connection, run = runReleaseCommand) {
  const dbUrl = releaseDatabaseUrl(environment, connection);
  const env = { ...localProcessEnvironment(), CI: "1", DO_NOT_TRACK: "1", SUPABASE_TELEMETRY_DISABLED: "1" };
  const cli = (args, label, timeoutMs = 25_000) =>
    run(supabase, [...args, "--db-url", dbUrl, "--output-format", "json"], { env, label, timeoutMs, capture: true });
  const json = async (args, label, timeoutMs) => {
    const output = await cli(args, label, timeoutMs);
    try {
      return JSON.parse(output);
    } catch {
      throw new Error(`${label} returned unexpected JSON.`);
    }
  };

  const query = async (sql) => {
    // Agent auto-detection differs between local terminals and Workers Builds.
    const rows = await json(["db", "query", sql, "--agent", "no"], "Supabase release query");
    assert.ok(Array.isArray(rows), "Supabase release query did not return a JSON array of rows.");
    return rows;
  };
  const migrationPlan = async (files) => {
    const pending = pendingReleaseMigrations(files, await json(["migration", "list"], "Supabase migration history"));
    const result = await json(["db", "push", "--dry-run", "--skip-vault"], "Supabase migration dry-run");
    assertMigrationPush(result, pending, true);
    return pending;
  };
  const assertPortfolioSchema = async (files = []) => {
    const present = catalogSchemaChecks.filter(([version]) => files.some((file) => file.startsWith(`${version}_`)));
    const catalogSql = present.map(([, name, expression]) => `, (${expression}) as ${name}`).join("");
    const [checks] = await query(portfolioSchemaSql + catalogSql);
    const names = [
      "cpi_rpc",
      "user_can_read_cpi",
      "worker_can_read_cpi",
      "worker_can_start",
      "anon_cpi_denied",
      "cpi_write_guard",
      "cpi_seed_present",
    ];
    assert.ok(
      names.every((name) => checks?.[name] === true),
      "Supabase S-05 schema, grants, trigger, or seed failed validation.",
    );
    assert.ok(
      present.every(([, name]) => checks?.[name] === true),
      "Supabase S-07 catalog readback failed validation.",
    );
  };

  return {
    query,
    bootstrapPreviewLock(file) {
      assert.equal(environment, "preview", "The deployment lock is specific to preview.");
      return cli(["db", "query", "--file", file], "Preview lock bootstrap");
    },
    migrationPlan,
    assertPortfolioSchema,
    async applyMigrations(files, approvedPending) {
      const pending = await migrationPlan(files);
      assert.deepEqual(pending, approvedPending, "Supabase migration plan changed after approval.");
      if (pending.length > 0) {
        const result = await json(["db", "push", "--skip-vault", "--yes"], "Supabase migration apply", 120_000);
        assertMigrationPush(result, pending, false);
        assert.deepEqual(await migrationPlan(files), [], "Supabase migration readback has pending migrations.");
      }
      await assertPortfolioSchema(files);
    },
  };
}
