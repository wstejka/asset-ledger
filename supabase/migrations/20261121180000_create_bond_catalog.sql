create schema bond_catalog;

-- This identity can be assumed by PostgREST. The importer RPCs are granted in Phase 2.
do $$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'asset_ledger_catalog_job') then
    create role asset_ledger_catalog_job nologin noinherit nobypassrls;
  end if;
  if exists (
    select 1 from pg_catalog.pg_roles
    where rolname = 'asset_ledger_catalog_job'
      and (rolcanlogin or rolinherit or rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)
  ) or exists (
    select 1 from pg_catalog.pg_auth_members where member = 'asset_ledger_catalog_job'::regrole
  ) then
    raise exception 'catalog job role must have no login, elevated attributes, or role memberships';
  end if;
  if exists (
    select 1 from pg_catalog.pg_auth_members
    where roleid = 'asset_ledger_catalog_job'::regrole
      and (inherit_option or set_option or admin_option)
      and not (
        (member = 'authenticator'::regrole and not inherit_option and not admin_option)
        or (member = current_user::regrole and admin_option and not inherit_option and not set_option)
      )
  ) then
    raise exception 'catalog job role has unexpected members or membership options';
  end if;
end;
$$;
grant asset_ledger_catalog_job to authenticator with inherit false, set true;
grant usage on schema public to asset_ledger_catalog_job;

revoke all on schema bond_catalog from public, anon, authenticated, service_role,
  asset_ledger_portfolio_job, asset_ledger_catalog_job;

create table bond_catalog.issues (
  issue text primary key check (issue ~ '^(EDO|ROS|ROD)(0[1-9]|1[0-2])[0-9]{2}$'),
  bond_type text not null check (bond_type = left(issue, 3)),
  rule_group_id text not null,
  term_years integer not null,
  sale_start date not null check (isfinite(sale_start)),
  sale_end date not null check (isfinite(sale_end) and sale_end >= sale_start),
  descriptive_name text check (length(btrim(descriptive_name)) between 1 and 300),
  first_year_rate text check (first_year_rate ~ '^(0|[1-9][0-9]{0,3})([.][0-9]{0,5}[1-9])?$'),
  margin text check (margin ~ '^(0|[1-9][0-9]{0,3})([.][0-9]{0,5}[1-9])?$'),
  seed_version text check (seed_version ~ '^bond-issues-sha256-[a-f0-9]{64}$'),
  source_ids text[] not null check (
    cardinality(source_ids) > 0 and array_position(source_ids, null) is null
  ),
  source_limitations jsonb not null default '[]'::jsonb check (jsonb_typeof(source_limitations) = 'array'),
  letter_url text check (
    letter_url ~ '^https://(www[.]gov[.]pl/attachment/[0-9a-f-]{36}|www[.]obligacjeskarbowe[.]pl/media_files/[0-9a-f-]{36}[.]pdf)$'
  ),
  letter_number text check (letter_number ~ '^[1-9][0-9]*/[0-9]{4}$'),
  letter_date date check (isfinite(letter_date)),
  letter_sha256 text check (letter_sha256 ~ '^[a-f0-9]{64}$'),
  check ((bond_type, rule_group_id, term_years) in (
    ('EDO', 'edo-annual-capitalized-10', 10),
    ('ROS', 'ros-annual-capitalized-6', 6),
    ('ROD', 'rod-annual-capitalized-12', 12)
  )),
  check (
    (seed_version is not null
      and descriptive_name is null and first_year_rate is null and margin is null
      and letter_url is null and letter_number is null and letter_date is null and letter_sha256 is null)
    or
    (seed_version is null
      and descriptive_name is not null and first_year_rate is not null and margin is not null
      and letter_url is not null and letter_number is not null and letter_date is not null and letter_sha256 is not null
      and letter_date <= sale_start)
  )
);

alter table bond_catalog.issues enable row level security;
revoke all on table bond_catalog.issues from public, anon, authenticated, service_role,
  asset_ledger_portfolio_job, asset_ledger_catalog_job;

create function public.get_bond_catalog()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('issues', coalesce(jsonb_agg(jsonb_build_object(
    'issue', i.issue,
    'bondType', i.bond_type,
    'ruleGroupId', i.rule_group_id,
    'termYears', i.term_years,
    'saleStart', to_char(i.sale_start, 'YYYY-MM-DD'),
    'saleEnd', to_char(i.sale_end, 'YYYY-MM-DD'),
    'descriptiveName', i.descriptive_name,
    'firstYearRate', i.first_year_rate,
    'margin', i.margin
  ) order by i.issue collate pg_catalog."C"), '[]'::jsonb))
  from bond_catalog.issues i;
$$;

revoke execute on function public.get_bond_catalog() from public, anon, authenticated, service_role,
  asset_ledger_portfolio_job, asset_ledger_catalog_job;
grant execute on function public.get_bond_catalog() to authenticated, asset_ledger_portfolio_job;
