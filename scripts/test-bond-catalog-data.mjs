import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { renderBondCatalogSeed } from "./build-bond-issues.mjs";
import { withIsolatedMigrationDatabase } from "./isolated-migration-database.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const migration = (name) => read("../supabase/migrations/" + name + ".sql");
const literal = (value) => "'" + value.replaceAll("'", "''") + "'";
const catalog = JSON.parse(read("../src/data/bond-issues.json"));
const schema = migration("20261121180000_create_bond_catalog");
const seed = migration("20261121180001_seed_bond_catalog");
const issueProjection = (issue) => ({
  issue: issue.issue,
  bondType: issue.bondType,
  ruleGroupId: issue.ruleGroupId,
  termYears: issue.termYears,
  saleStart: issue.saleStart,
  saleEnd: issue.saleEnd,
  descriptiveName: null,
  firstYearRate: null,
  margin: null,
});
assert.equal(catalog.issues.length, 389);
assert.equal(seed, renderBondCatalogSeed(catalog));
const projected = {
  issues: catalog.issues.toSorted((a, b) => (a.issue > b.issue ? 1 : -1)).map(issueProjection),
};

withIsolatedMigrationDatabase("s07", ({ database, authUid, sql }) => {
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
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    ${migration("20261117190000_create_purchases")}
    ${migration("20261120120000_purchase_valuation")}
    ${migration("20261120190000_edit_purchase_with_valuation")}
    ${migration("20261121125307_cpi_publications_and_job_runs")}
    ${migration("20261121125308_seed_cpi_publications")}
    ${migration("20261121150000_publish_daily_valuations")}
    ${migration("20261121153000_guard_valuation_freshness")}

    insert into auth.users values ('abc065ec-41a2-4d85-b1e1-6ce588a3b479');
    insert into public.purchases (user_id, bond_type, issue, purchase_date, quantity, first_year_rate, margin)
    values ('abc065ec-41a2-4d85-b1e1-6ce588a3b479', 'EDO', 'EDO1125', date '2015-11-15', 2, 2.5, 1.5),
      ('abc065ec-41a2-4d85-b1e1-6ce588a3b479', 'ROS', 'ROS1299', date '2022-12-15', 3, 9, 1.75);
    create temporary table purchases_before as select * from public.purchases;

    ${schema}
    ${seed}
    create temporary table original_seed as select * from bond_catalog.issues;
    ${seed}

    do $$
    declare
      principal text;
      role_name text := 'asset_ledger_catalog_job';
    begin
      if exists (
        (select * from bond_catalog.issues except select * from original_seed)
        union all
        (select * from original_seed except select * from bond_catalog.issues)
      ) then
        raise exception 'seed replay changed catalog contents';
      end if;
      if (select count(*) from bond_catalog.issues) <> 389 or
        (select count(distinct seed_version) from bond_catalog.issues) <> 1 or
        (select min(seed_version) from bond_catalog.issues) is distinct from ${literal(catalog.datasetVersion)} or
        not exists (
          select 1 from bond_catalog.issues where issue = 'EDO1125'
            and source_limitations -> 0 ->> 'kind' = 'cached-text-only'
        ) or not exists (
          select 1 from bond_catalog.issues where issue = 'EDO0728' and cardinality(source_ids) = 2
        ) then
        raise exception 'seed lost its version, exact membership or a historical exception';
      end if;
      if exists (
        (select * from public.purchases except select * from purchases_before)
        union all
        (select * from purchases_before except select * from public.purchases)
      ) or (select array_agg(distinct p.issue order by p.issue) from public.purchases p
        where not exists (select 1 from bond_catalog.issues i where i.issue = p.issue and i.bond_type = p.bond_type)
      ) is distinct from array['ROS1299'] then
        raise exception 'migration changed purchases or the membership audit missed the synthetic unknown issue';
      end if;
      if not (select relrowsecurity from pg_class where oid = 'bond_catalog.issues'::regclass) then
        raise exception 'catalog table lacks RLS';
      end if;
      foreach principal in array array[
        'anon', 'authenticated', 'service_role', 'asset_ledger_portfolio_job', role_name
      ] loop
        if has_table_privilege(principal, 'bond_catalog.issues', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') or
          has_schema_privilege(principal, 'bond_catalog', 'USAGE,CREATE') or
          has_function_privilege(principal, 'public.get_bond_catalog()', 'EXECUTE') is distinct from
            (principal in ('authenticated', 'asset_ledger_portfolio_job')) then
          raise exception 'unexpected catalog access for %', principal;
        end if;
      end loop;
      if not pg_has_role('authenticator', role_name, 'SET') or
        pg_has_role('authenticator', role_name, 'USAGE') or
        pg_has_role('authenticated', role_name, 'SET') or
        has_table_privilege(role_name, 'public.purchases', 'SELECT,INSERT,UPDATE,DELETE') or
        has_function_privilege(role_name, 'public.get_own_purchases()', 'EXECUTE') or
        has_function_privilege(role_name, 'public.get_portfolio_job_purchases(uuid,uuid)', 'EXECUTE') or
        has_function_privilege(role_name, 'public.get_portfolio_cpi()', 'EXECUTE') or
        has_schema_privilege(role_name, 'portfolio_jobs', 'USAGE,CREATE') or
        has_function_privilege(role_name, 'portfolio_jobs.import_cpi_dataset(text,text)', 'EXECUTE') then
        raise exception 'importer is not isolated from portfolio and CPI operations';
      end if;
    end $$;

    ${migration("20261121180003_check_purchase_catalog_membership")}
    do $$ begin
      if exists (
        (select * from public.purchases except select * from purchases_before)
        union all
        (select * from purchases_before except select * from public.purchases)
      ) then
        raise exception 'membership migration changed an existing purchase';
      end if;
    end $$;

    set local role authenticated;
    select public.get_bond_catalog();
    reset role;
    set local role asset_ledger_portfolio_job;
    select public.get_bond_catalog();
    reset role;
    rollback;
  `);
  const [cpiSeedImported, ...catalogRows] = result.split("\n");
  assert.equal(cpiSeedImported, "t", "the existing S-05 CPI seed was applied");
  const rows = catalogRows.map((line) => JSON.parse(line));
  assert.deepEqual(rows, [projected, projected], "both intended roles receive the full ordered catalog alone");
  console.log("PASS frozen catalog seed, exact projected rows, replay, historical exceptions and scoped grants");
});
