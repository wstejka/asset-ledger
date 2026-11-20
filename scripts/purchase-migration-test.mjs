import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { localProcessEnvironment } from "./local-process-supervisor.mjs";

const container = "supabase_db_asset-ledger";
const readMigration = (name) => readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8");

export function verifyPurchaseMigration() {
  const env = localProcessEnvironment();
  const options = { env, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], timeout: 15_000 };
  const host = execFileSync("docker", ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], options).trim();
  if (!/^unix:\/\/\/[^\r\n]+$/.test(host)) throw new Error("Migration test requires a local Docker socket");

  const database = `asset_ledger_s03_${randomUUID().replaceAll("-", "")}`;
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
  if (!/^asset_ledger_s03_[a-f0-9]{32}$/.test(database) || exists() !== "f") {
    throw new Error("Could not reserve a fresh synthetic migration database");
  }
  const authUid = sqlAt("postgres", "select pg_get_functiondef('auth.uid()'::regprocedure);");
  try {
    docker(["createdb", "-U", "postgres", "--maintenance-db=postgres", "--template=template0", database]);
    const output = sqlAt(database, buildScenario(database, authUid));
    if (!output.includes("upgrade_verified")) throw new Error("Migration verification did not complete");
    console.log("PASS upgrade preserves the rows and distinguishes migrated and new submission results");
  } finally {
    // The guarded, fresh test database is the only database eligible for cleanup.
    docker(["dropdb", "-U", "postgres", "--maintenance-db=postgres", "--if-exists", "--force", database]);
  }
  if (exists() !== "f") throw new Error("Synthetic migration database cleanup failed");
  console.log("PASS removed isolated migration database");
}

function buildScenario(database, authUid) {
  const owner = "a9e6cc82-70be-48c9-bf78-08d2ba74691d";
  return `
    set statement_timeout = '10s';
    set lock_timeout = '5s';
    do $$ begin
      if current_database() <> '${database}' then raise exception 'unexpected migration test database'; end if;
    end $$;
    -- Isolated DB uses only the auth surfaces required by the real migrations.
    create schema auth;
    create table auth.users (id uuid primary key);
    ${authUid};
    grant usage on schema auth to authenticated, service_role;
    insert into auth.users values ('${owner}');
    ${readMigration("20261117190000_create_purchases")}
    ${readMigration("20261120120000_purchase_valuation")}

    begin;
    create temporary table scenario (original jsonb, changed jsonb, valuation jsonb, legacy_id uuid);
    insert into scenario values (
      '{"submissionId":"47520dd4-1f16-4a0f-9566-5c2bbcb680ef","bondType":"EDO","issue":"EDO0632","purchaseDate":"2022-06-15","quantity":2,"firstYearRate":"6.5","margin":"1.25"}',
      '{"submissionId":"fc0e2524-6a7b-4e1d-84ff-1c98d63eda99","bondType":"EDO","issue":"EDO0632","purchaseDate":"2022-06-15","quantity":2,"firstYearRate":"6.5","margin":"1.25"}',
      '{"valuationDate":"2025-01-01","status":"available","interestPln":"50.12","engineVersion":"upgrade-test","datasetVersion":"upgrade-first"}',
      'cac05609-15e6-424b-b8a1-1b99dbad4687'
    );
    grant select on scenario to authenticated;
    set local role authenticated;
    select set_config('request.jwt.claim.sub', '${owner}', true);
    do $$
    declare
      fixture scenario%rowtype;
      changed_id uuid;
    begin
      select * into strict fixture from scenario;
      perform public.create_purchase_with_valuation(fixture.original, fixture.valuation);
      changed_id := (public.create_purchase_with_valuation(fixture.changed, fixture.valuation) #>> '{purchase,id}')::uuid;
      update public.purchases set quantity = 3 where id = changed_id;
      insert into public.purchases (id, bond_type, issue, purchase_date, quantity, first_year_rate, margin)
        values (fixture.legacy_id, 'EDO', 'EDO0632', date '2022-06-15', 1, 6.5, 1.25);
    end $$;
    reset role;
    create temporary table rows_before as
      select id, to_jsonb(p) as row_data from public.purchases p;
    create temporary table list_before (payload jsonb);
    grant select on rows_before, list_before to authenticated;
    grant insert on list_before to authenticated;
    set local role authenticated;
    insert into list_before values (public.get_own_purchases());
    commit;

    begin;
    -- Match Supabase's default EXECUTE grant for functions in public.
    alter default privileges in schema public grant execute on functions to service_role;
    ${readMigration("20261120190000_edit_purchase_with_valuation")}
    commit;

    begin;
    do $$
    begin
      if (select count(*) from rows_before) <> 3 or
        (select count(*) from public.purchases) <> 3 or exists (
          select 1 from rows_before b full join public.purchases p using (id)
          where b.row_data is distinct from (to_jsonb(p) - array['revision', 'creation_result'])
        ) or (select count(distinct revision) from public.purchases) <> 3 then
        raise exception 'pre-migration rows or revisions differ after migration';
      end if;
    end $$;

    set local role authenticated;
    select set_config('request.jwt.claim.sub', '${owner}', true);
    do $$
    declare
      fixture scenario%rowtype;
      unchanged jsonb;
      current_list jsonb;
      original_purchase public.purchases%rowtype;
      changed_purchase public.purchases%rowtype;
      legacy_purchase public.purchases%rowtype;
      replay jsonb;
    begin
      select * into strict fixture from scenario;
      current_list := public.get_own_purchases();
      select jsonb_build_object('purchases', jsonb_agg(purchase - 'revision' order by ordinal))
        into unchanged from jsonb_array_elements(current_list -> 'purchases') with ordinality as p(purchase, ordinal);
      if unchanged is distinct from (select payload from list_before) then
        raise exception 'owner read changed after adding revisions';
      end if;

      select * into strict original_purchase from public.purchases
        where submission_id = (fixture.original ->> 'submissionId')::uuid;
      select * into strict changed_purchase from public.purchases
        where submission_id = (fixture.changed ->> 'submissionId')::uuid;
      select * into strict legacy_purchase from public.purchases where id = fixture.legacy_id;

      if changed_purchase.valuation_status is not null or changed_purchase.quantity <> 3 or
        legacy_purchase.creation_result is not null or
        changed_purchase.creation_result -> 'valuation' is distinct from 'null'::jsonb then
        raise exception 'incorrect migrated receipt for edited or unkeyed purchase';
      end if;

      replay := public.create_purchase_with_valuation(fixture.original, fixture.valuation);
      if replay ->> 'created' <> 'false' or replay -> 'purchase' is distinct from original_purchase.creation_result or
        replay #>> '{purchase,valuation,interestPln}' is distinct from '50.12' then
        raise exception 'keyed purchase lost its original snapshot during migration';
      end if;

      perform public.update_purchase_with_valuation(
        changed_purchase.id, changed_purchase.revision,
        (fixture.changed - 'submissionId') || '{"quantity":4}'::jsonb, fixture.valuation
      );
      begin
        perform public.create_purchase_with_valuation(fixture.changed, fixture.valuation);
        raise exception 'expected conflict for inputs lost before migration';
      exception when sqlstate 'P0001' then
        if sqlerrm <> 'submission_id_conflict' then raise; end if;
      end;
      replay := public.create_purchase_with_valuation(fixture.changed || '{"quantity":3}'::jsonb, fixture.valuation);
      if replay ->> 'created' <> 'false' or replay -> 'purchase' is distinct from changed_purchase.creation_result or
        replay #>> '{purchase,quantity}' is distinct from '3' or
        replay #> '{purchase,valuation}' is distinct from 'null'::jsonb or
        (select quantity from public.purchases where id = changed_purchase.id) is distinct from 4 then
        raise exception 'existing key did not preserve migration-time inputs after another edit';
      end if;

      perform public.update_purchase_with_valuation(
        legacy_purchase.id, legacy_purchase.revision, fixture.original - 'submissionId', fixture.valuation
      );
      if not exists (
        select 1 from public.purchases p where p.id = legacy_purchase.id and p.quantity = 2
          and p.revision <> legacy_purchase.revision and p.valuation_status = 'available'
      ) then
        raise exception 'unkeyed migrated purchase is not editable';
      end if;
    end $$;
    reset role;

    -- Supabase grants service_role table access independently of project migrations.
    grant insert on public.purchases to service_role;
    set local role service_role;
    insert into public.purchases (user_id, submission_id, bond_type, issue, purchase_date, quantity, first_year_rate, margin)
      values ('${owner}', '0a7db478-4364-4883-885c-461b6991691f', 'EDO', 'EDO0632', date '2022-06-15', 1, 6.5, 1.25);
    reset role;
    do $$
    begin
      if not exists (
        select 1 from public.purchases where submission_id = '0a7db478-4364-4883-885c-461b6991691f'
          and creation_result -> 'valuation' = 'null'::jsonb
      ) or has_function_privilege('service_role', 'public.update_purchase_with_valuation(uuid,uuid,jsonb,jsonb)', 'EXECUTE') then
        raise exception 'service role insert failed or gained edit RPC access';
      end if;
    end $$;
    rollback;
    select 'upgrade_verified';
  `;
}
