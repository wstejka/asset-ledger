import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { localProcessEnvironment } from "./local-process-supervisor.mjs";

const container = "supabase_db_asset-ledger";

export function withIsolatedMigrationDatabase(scope, verify) {
  if (!["s03", "s05", "s07"].includes(scope)) throw new Error("Unknown migration test scope");
  const env = localProcessEnvironment();
  const options = { env, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], timeout: 15_000 };
  const host = execFileSync("docker", ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], options).trim();
  if (!/^unix:\/\/\/[^\r\n]+$/.test(host)) throw new Error("Migration test requires a local Docker socket");

  const database = `asset_ledger_${scope}_${randomUUID().replaceAll("-", "")}`;
  const docker = (args, input) => {
    try {
      return execFileSync("docker", ["--host", host, "exec", "-i", container, ...args], { ...options, input }).trim();
    } catch (error) {
      const diagnostic = error.stderr?.split("\n").find((line) => /(?:ERROR|FATAL):/.test(line));
      throw new Error(`Isolated migration test: ${args[0]} failed${diagnostic ? ` (${diagnostic.trim()})` : ""}`, {
        cause: error,
      });
    }
  };
  const sqlAt = (db, sql) => docker(["psql", "-XqAt", "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1"], sql);
  const exists = () => sqlAt("postgres", `select exists (select 1 from pg_database where datname = '${database}');`);
  if (!/^asset_ledger_s0[357]_[a-f0-9]{32}$/.test(database) || exists() !== "f") {
    throw new Error("Could not reserve a fresh synthetic migration database");
  }
  const authUid = sqlAt("postgres", "select pg_get_functiondef('auth.uid()'::regprocedure);");
  try {
    docker(["createdb", "-U", "postgres", "--maintenance-db=postgres", "--template=template0", database]);
    verify({ database, authUid, sql: (query) => sqlAt(database, query) });
  } finally {
    // The guarded, fresh test database is the only database eligible for cleanup.
    docker(["dropdb", "-U", "postgres", "--maintenance-db=postgres", "--if-exists", "--force", database]);
  }
  if (exists() !== "f") throw new Error("Synthetic migration database cleanup failed");
  console.log("PASS removed isolated migration database");
}
