import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { URL } from "node:url";
import { localProcessEnvironment } from "./local-process-supervisor.mjs";

const pgImage = "public.ecr.aws/supabase/postgres:17.12.0.000";
const restImage = "public.ecr.aws/supabase/postgrest:v14.18";

export async function withIsolatedCatalogSupabase({ through, beforeMigration }, run) {
  const project = "asset-ledger-s07-" + randomBytes(8).toString("hex");
  const db = project + "-db";
  const api = project + "-api";
  const postgresPassword = randomBytes(24).toString("hex");
  const apiPassword = randomBytes(24).toString("hex");
  const secret = randomBytes(32).toString("hex");
  const env = localProcessEnvironment();
  const options = { env, timeout: 15_000, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] };
  const host = execFileSync("docker", ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], options).trim();
  assert.match(host, /^unix:\/\/\/[^\r\n]+$/, "Catalog tests require a local Docker socket");
  const docker = (args, input, extraEnv) => {
    try {
      return execFileSync("docker", ["--host", host, ...args], {
        ...options,
        env: { ...env, ...extraEnv },
        input,
      }).trim();
    } catch (error) {
      const diagnostic = error.stderr?.split("\n").find((line) => /(?:ERROR|FATAL):/.test(line));
      throw new Error(
        "Isolated catalog Supabase: Docker " + args[0] + " failed" + (diagnostic ? " (" + diagnostic.trim() + ")" : ""),
        { cause: error },
      );
    }
  };
  const container = (name, image, args, containerEnv) =>
    docker(
      [
        "run",
        "--detach",
        "--pull=never",
        "--name",
        name,
        "--network",
        project,
        ...Object.keys(containerEnv).flatMap((key) => ["--env", key]),
        ...args,
        image,
      ],
      undefined,
      containerEnv,
    );
  const execSql = (user, input) =>
    docker(["exec", "-i", db, "psql", "-XqAt", "-U", user, "-d", "postgres", "-v", "ON_ERROR_STOP=1"], input);
  const sql = (input) => execSql("postgres", input);
  const jwt = (role, additional = {}) => {
    const encode = (json) => Buffer.from(JSON.stringify(json)).toString("base64url");
    const body =
      encode({ alg: "HS256", typ: "JWT" }) +
      "." +
      encode({ role, exp: Math.floor(Date.now() / 1000) + 600, ...additional });
    return body + "." + createHmac("sha256", secret).update(body).digest("base64url");
  };

  try {
    docker(["network", "create", project]);
    container(db, pgImage, [], { POSTGRES_PASSWORD: postgresPassword });
    for (let i = 0; ; i++) {
      try {
        // Init can briefly expose a Unix socket. TCP is available after init completes.
        docker(["exec", db, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"]);
        break;
      } catch {
        if (i >= 30) throw new Error("Isolated catalog database never became ready");
        await delay(250);
      }
    }
    // Supabase reserves authenticator. Bootstrap it as the fresh cluster's administrator.
    execSql(
      "supabase_admin",
      `
      do $$ begin
        if not exists (select from pg_roles where rolname='anon') then create role anon nologin; end if;
        if not exists (select from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
        if not exists (select from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
        if not exists (select from pg_roles where rolname='authenticator') then create role authenticator noinherit login; end if;
      end $$;
      alter role authenticator with noinherit login password '${apiPassword}';
      grant anon, authenticated, service_role to authenticator;
      create schema if not exists auth;
      create table if not exists auth.users (id uuid primary key);
      create or replace function auth.uid() returns uuid language sql stable as $$
        select (nullif(current_setting('request.jwt.claims',true),'')::jsonb ->> 'sub')::uuid
      $$;
      grant usage on schema auth to postgres;
      grant references on auth.users to postgres;
      grant usage on schema auth to authenticated, service_role;
    `,
    );
    const migrations = new URL("../supabase/migrations/", import.meta.url);
    assert.match(through, /^\d{14}_[a-z_]+\.sql$/u);
    const selected = readdirSync(migrations)
      .filter((name) => /^\d{14}_.+\.sql$/u.test(name) && name <= through)
      .sort();
    assert.equal(selected.at(-1), through);
    for (const file of selected) {
      beforeMigration?.(file, { sql, adminSql: (input) => execSql("supabase_admin", input) });
      sql(readFileSync(new URL(file, migrations), "utf8"));
    }
    container(api, restImage, ["--publish", "127.0.0.1::3000"], {
      PGRST_DB_URI: "postgres://authenticator:" + apiPassword + "@" + db + ":5432/postgres",
      PGRST_DB_SCHEMAS: "public",
      PGRST_DB_ANON_ROLE: "anon",
      PGRST_DB_MAX_ROWS: "1000",
      PGRST_JWT_SECRET: secret,
    });
    const port = docker(["port", api, "3000/tcp"]);
    assert.match(port, /^127\.0\.0\.1:\d+$/u);
    const url = "http://" + port;
    for (let i = 0; ; i++) {
      try {
        const check = await fetch(url + "/", { signal: globalThis.AbortSignal.timeout(1000) });
        await check.body?.cancel();
        if (check.ok) break;
      } catch {
        // The process may not have loaded its database schema cache yet.
      }
      if (i >= 30) throw new Error("Isolated catalog PostgREST never became ready");
      await delay(250);
    }
    await run({ url, sql, jwt, key: jwt("anon") });
  } finally {
    const owned = docker(["ps", "-a", "--filter", "network=" + project, "--format", "{{.Names}}"]);
    for (const name of [api, db]) {
      if (owned.split("\n").includes(name)) docker(["rm", "--force", "--volumes", name]);
    }
    if (docker(["network", "ls", "--filter", "name=^" + project + "$", "--format", "{{.Name}}"]) === project) {
      docker(["network", "rm", project]);
    }
  }
}
