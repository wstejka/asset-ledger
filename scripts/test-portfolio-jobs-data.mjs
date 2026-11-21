import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { addMonths, datasetVersion } from "./inflation-source.mjs";
import { withIsolatedMigrationDatabase } from "./isolated-migration-database.mjs";

const manifest = JSON.parse(readFileSync(new URL("../src/data/inflation-publications.json", import.meta.url), "utf8"));
const seedThrough = "2026-10";
const seedVersion = "inflation-sha256-1a274f760f032340c0d6d2a4a2e4e1968a109cff9b889f863d23b906df6677ab";
const seedObservations = manifest.observations.filter(({ dataMonth }) => dataMonth <= seedThrough);
const seedFixings = manifest.rateFixings.filter(
  ({ periodStartMonth }) => periodStartMonth <= addMonths(seedThrough, 2),
);

assert.equal(
  datasetVersion(seedObservations, seedFixings),
  seedVersion,
  "The approved seed prefix must remain unchanged",
);
const migration = (name) => readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8");
const schema = migration("20261121125307_cpi_publications_and_job_runs");
const seed = migration("20261121125308_seed_cpi_publications");
const content = JSON.stringify({ observations: seedObservations, rateFixings: seedFixings });
const literal = (value) => "'" + value.replaceAll("'", "''") + "'";

function importCall(observations, rateFixings) {
  const version = datasetVersion(observations, rateFixings);
  const payload = JSON.stringify({ observations, rateFixings });
  return `portfolio_jobs.import_cpi_dataset(${literal(version)}, ${literal(payload)})`;
}

function verify({ database, authUid, sql }) {
  const owner = "a9e6cc82-70be-48c9-bf78-08d2ba74691d";
  const changed = [{ ...seedObservations[0], index: "100.0" }, ...seedObservations.slice(1)];
  const dataMonth = addMonths(seedThrough, 1);
  const publicationDate = `${addMonths(dataMonth, 1)}-15`;
  // This future publication is confined to the disposable test database.
  const observation = {
    id: `gus-cpi-${dataMonth}-published-${publicationDate}`,
    dataMonth,
    publicationDate,
    index: "103.123456",
    series: manifest.series,
    sourceId: `gus-standard-cpi-${dataMonth}`,
    url: "https://stat.gov.pl/fixture,2,181.html",
    locator: "test fixture, not a recorded GUS release",
    retrievedAt: `${publicationDate}T10:00:00.000000Z`,
    sha256: "1".repeat(64),
    evidence: { kind: "table-yoy", header: "XI 2025=100", row: "OGÓŁEM" },
  };
  const observations = [...seedObservations, observation];
  const rateFixings = [
    ...seedFixings,
    {
      periodStartMonth: addMonths(dataMonth, 2),
      observationId: observation.id,
      basis: "standard-monthly-release-in-preceding-calendar-month",
    },
  ];
  const nextVersion = datasetVersion(observations, rateFixings);
  const expectedPayload = JSON.stringify({ observations, rateFixings });
  const result = sql(`
    begin;
    set local statement_timeout = '10s';
    set local lock_timeout = '5s';
    do $$ begin
      if current_database() <> '${database}' then raise exception 'unexpected test database'; end if;
    end $$;
    create schema auth;
    create table auth.users (id uuid primary key);
    ${authUid};
    grant usage on schema auth to authenticated, service_role;
    insert into auth.users values ('${owner}');
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    ${migration("20261117190000_create_purchases")}
    ${migration("20261120120000_purchase_valuation")}
    ${migration("20261120190000_edit_purchase_with_valuation")}
    create temporary table fixture (inputs jsonb, valuation jsonb);
    insert into fixture values (
      '{"submissionId":"47520dd4-1f16-4a0f-9566-5c2bbcb680ef","bondType":"EDO","issue":"EDO0632","purchaseDate":"2022-06-15","quantity":2,"firstYearRate":"6.5","margin":"1.25"}',
      '{"valuationDate":"2025-01-01","status":"available","interestPln":"50.12","engineVersion":"upgrade-test","datasetVersion":"upgrade-first"}'
    );
    grant select on fixture to authenticated;
    set local role authenticated;
    select set_config('request.jwt.claim.sub', '${owner}', true);
    create temporary table first_receipt as select public.create_purchase_with_valuation(inputs, valuation) as data from fixture;
    select public.update_purchase_with_valuation(
      p.id, p.revision, f.inputs - 'submissionId' || '{"quantity":3}'::jsonb, f.valuation || '{"interestPln":"75.18"}'::jsonb
    ) from public.purchases p cross join fixture f;
    reset role;
    create temporary table before_upgrade as select * from public.purchases;
    savepoint pre_existing_job_role;
    do $membership$
    begin
      if not exists (select 1 from pg_roles where rolname = 'asset_ledger_portfolio_job') then
        create role asset_ledger_portfolio_job nologin noinherit nobypassrls;
      end if;
      grant asset_ledger_portfolio_job to authenticated with inherit false, set true;
      begin
        execute ${literal(schema)};
        raise exception 'migration accepted a pre-existing grant of the job role';
      exception when raise_exception then
        if sqlerrm <> 'portfolio job role has unexpected members or membership options' then raise; end if;
      end;
    end $membership$;
    rollback to savepoint pre_existing_job_role;
    release savepoint pre_existing_job_role;
    ${schema}
    ${seed}
    ${migration("20261121150000_publish_daily_valuations")}
    ${migration("20261121153000_guard_valuation_freshness")}
    do $$ begin
      if (select to_jsonb(p) from public.purchases p) is distinct from (select to_jsonb(b) from before_upgrade b) then
        raise exception 'S-05 changed a purchase, revision, snapshot, or first receipt';
      end if;
    end $$;
    set local role authenticated;
    do $$ declare receipt jsonb; begin
      select public.create_purchase_with_valuation(inputs, valuation || '{"valuationDate":"2025-02-01","interestPln":"99.99","datasetVersion":"upgrade-second"}')
        into receipt from fixture;
      if receipt ->> 'created' is distinct from 'false' or
        receipt -> 'purchase' is distinct from (select data -> 'purchase' from first_receipt) then
        raise exception 'purchase replay changed after migration';
      end if;
    end $$;
    reset role;

    do $$ begin
      if ${importCall(seedObservations, seedFixings)} then
        raise exception 'identical CPI import produced another version';
      end if;
      begin
        perform ${importCall(changed, seedFixings)};
        raise exception 'accepted conflicting publication';
      exception when unique_violation then
        if sqlerrm <> 'conflicting_cpi_publication' then raise; end if;
      end;
      begin
        perform portfolio_jobs.import_cpi_dataset('${seedVersion}', '{}');
        raise exception 'accepted mismatched digest';
      exception when invalid_parameter_value then
        if sqlerrm <> 'cpi_version_mismatch' then raise; end if;
      end;
      if (select count(*) from portfolio_jobs.cpi_publications) <> ${seedObservations.length} or
        (select count(*) from portfolio_jobs.cpi_rate_fixings) <> ${seedFixings.length} or
        (select count(*) from portfolio_jobs.cpi_datasets) <> 1 or
        (select public.get_portfolio_cpi() ->> 'content') is distinct from ${literal(content)} then
        raise exception 'seed, replay, or failed import changed the approved history';
      end if;
    end $$;

    do $$
    declare
      principal text;
      protected_table text;
      job_rpc text;
    begin
      foreach principal in array array['anon', 'authenticated', 'service_role', 'asset_ledger_portfolio_job'] loop
        foreach protected_table in array array['cpi_publications','cpi_rate_fixings','cpi_datasets','portfolio_job_runs'] loop
          if has_table_privilege(principal, 'portfolio_jobs.' || protected_table, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') or
            not (select relrowsecurity from pg_class where oid = ('portfolio_jobs.' || protected_table)::regclass) then
            raise exception 'table % lacks isolation for %', protected_table, principal;
          end if;
        end loop;
        if has_schema_privilege(principal, 'portfolio_jobs', 'USAGE, CREATE') or
          has_function_privilege(principal, 'portfolio_jobs.import_cpi_dataset(text,text)', 'EXECUTE') or
          has_function_privilege(principal, 'purchase_internal.require_current_cpi_for_owner_snapshot()', 'EXECUTE') or
          has_function_privilege(principal, 'public.get_portfolio_cpi()', 'EXECUTE') is distinct from
            (principal in ('authenticated', 'asset_ledger_portfolio_job')) then
          raise exception 'unexpected dataset privilege for %', principal;
        end if;
        foreach job_rpc in array array['begin_portfolio_job(timestamptz,text,integer)',
          'record_portfolio_cpi_check(uuid,text)', 'fail_portfolio_job(uuid,text)',
          'get_portfolio_job_purchases(uuid,uuid)', 'publish_portfolio_job(uuid,text,text,jsonb)'] loop
          if has_function_privilege(principal, 'public.' || job_rpc, 'EXECUTE')
            is distinct from (principal = 'asset_ledger_portfolio_job') then
            raise exception 'unexpected job privilege for % on %', principal, job_rpc;
          end if;
        end loop;
      end loop;
      if not pg_has_role('authenticator', 'asset_ledger_portfolio_job', 'SET') or
        pg_has_role('authenticator', 'asset_ledger_portfolio_job', 'USAGE') or
        pg_has_role('authenticated', 'asset_ledger_portfolio_job', 'SET') or
        has_table_privilege('asset_ledger_portfolio_job', 'public.purchases', 'SELECT,INSERT,UPDATE,DELETE') then
        raise exception 'job role cannot be assumed or received unrelated purchase access';
      end if;
    end $$;

    create temporary table attempts (number integer primary key, id uuid not null);
    grant select, insert on attempts to asset_ledger_portfolio_job;
    set local role asset_ledger_portfolio_job;
    do $$ declare attempt jsonb; begin
      attempt := public.begin_portfolio_job('2026-11-19T23:10:00Z', 'bonds-v1', 120);
      if attempt ->> 'valuationDate' is distinct from '2026-11-20' or
        attempt ->> 'datasetVersion' is distinct from '${seedVersion}' then
        raise exception 'lease has wrong date or pinned CPI version';
      end if;
      insert into attempts values (1, (attempt ->> 'attemptId')::uuid);
      if public.begin_portfolio_job('2026-11-20T02:00:00Z', 'bonds-v1', 120) is not null or
        public.begin_portfolio_job('2026-11-21T02:00:00Z', 'bonds-v1', 120) is not null then
        raise exception 'claimed another lease while a job was running';
      end if;
      if not public.record_portfolio_cpi_check((attempt ->> 'attemptId')::uuid, 'unchanged') then
        raise exception 'failed to record successful unchanged check';
      end if;
    end $$;
    reset role;
    create temporary table recorded_check as select source_checked_at as checked_at from portfolio_jobs.portfolio_job_runs;
    grant select on recorded_check to asset_ledger_portfolio_job;
    set local role asset_ledger_portfolio_job;
    do $$ declare attempt uuid := (select id from attempts where number = 1); begin
      if not public.record_portfolio_cpi_check(attempt, 'unchanged') or
        public.record_portfolio_cpi_check(attempt, 'new_publication') or
        (public.get_portfolio_cpi() ->> 'lastSourceCheckAt')::timestamptz is distinct from (select checked_at from recorded_check) then
        raise exception 'check replay changed its outcome or timestamp';
      end if;
    end $$;
    reset role;
    do $$ begin
      if not exists (select 1 from portfolio_jobs.portfolio_job_runs where status = 'running'
        and source_outcome = 'unchanged' and source_checked_at is not null and finished_at is null)
        or (select count(*) from portfolio_jobs.cpi_publications) <> ${seedObservations.length}
        or (select count(*) from portfolio_jobs.cpi_datasets) <> 1 then
        raise exception 'unchanged CPI check created publications or recorded job completion';
      end if;
    end $$;

    update portfolio_jobs.portfolio_job_runs set
      started_at = clock_timestamp() - interval '10 minutes',
      source_checked_at = clock_timestamp() - interval '9 minutes',
      lease_expires_at = clock_timestamp() - interval '1 minute'
    where attempt_id = (select id from attempts where number = 1);
    set local role asset_ledger_portfolio_job;
    do $$ declare attempt jsonb; old_id uuid := (select id from attempts where number = 1); begin
      if public.get_portfolio_cpi() #>> '{latestRun,status}' is distinct from 'failed' then
        raise exception 'expired run is still reported as running';
      end if;
      attempt := public.begin_portfolio_job('2026-11-19T23:10:00Z', 'bonds-v1', 120);
      if attempt ->> 'attemptNumber' is distinct from '2' or
        public.record_portfolio_cpi_check(old_id, 'unchanged') or
        public.fail_portfolio_job(old_id, 'valuation_failed') then
        raise exception 'expired attempt still owns the lease';
      end if;
      insert into attempts values (2, (attempt ->> 'attemptId')::uuid);
      if not public.fail_portfolio_job((attempt ->> 'attemptId')::uuid, 'valuation_failed') then
        raise exception 'active lease could not record a failed run';
      end if;
    end $$;
    reset role;
    do $$ begin
      if (select count(*) from portfolio_jobs.portfolio_job_runs where status = 'failed') <> 2 or
        not exists (select 1 from portfolio_jobs.portfolio_job_runs where attempt_number = 1
          and error_code = 'lease_expired' and source_outcome = 'unchanged') then
        raise exception 'failed attempts or past successful check were lost';
      end if;
      if not ${importCall(observations, rateFixings)} then raise exception 'valid history extension did not activate'; end if;
      if ${importCall(seedObservations, seedFixings)} then
        raise exception 'old seed replay reactivated an obsolete dataset';
      end if;
      if (select count(*) from portfolio_jobs.cpi_datasets) <> 2 or
        (select count(*) from portfolio_jobs.cpi_publications) <> ${observations.length} or
        portfolio_jobs.cpi_content_through(date '${seedThrough}-01') is distinct from ${literal(content)} then
        raise exception 'history extension lost published provenance or older version';
      end if;
    end $$;

    set local role authenticated;
    do $$ declare payload json := public.get_portfolio_cpi(); begin
      if payload ->> 'datasetVersion' is distinct from '${nextVersion}' or
        payload ->> 'content' is distinct from ${literal(expectedPayload)} or
        payload ->> 'lastSourceCheckAt' is null or
        payload #>> '{latestRun,status}' is distinct from 'failed' or
        payload #>> '{latestRun,valuationDate}' is distinct from '2026-11-20' or
        (select count(*) from json_object_keys(payload -> 'latestRun')) <> 3 then
        raise exception 'app RPC lost data or leaked internal run details';
      end if;
    end $$;
    reset role;
    rollback;
    select 's05_migration_verified';
  `);
  assert.match(result, /^s05_migration_verified$/m);
  console.log("PASS migration, CPI lineage and replay, job lease and check, role boundaries");
}

withIsolatedMigrationDatabase("s05", verify);
