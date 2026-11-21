create schema portfolio_jobs;
revoke all on schema portfolio_jobs from public, anon, authenticated, service_role;

-- PostgREST can assume this role for a job identity. Credential provisioning belongs to Phase 2.
do $$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'asset_ledger_portfolio_job') then
    create role asset_ledger_portfolio_job nologin noinherit nobypassrls;
  end if;
  if exists (
    select 1 from pg_catalog.pg_roles
    where rolname = 'asset_ledger_portfolio_job'
      and (rolcanlogin or rolinherit or rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)
  ) or exists (
    select 1 from pg_catalog.pg_auth_members
    where member = 'asset_ledger_portfolio_job'::regrole
  ) then
    raise exception 'portfolio job role must have no login, elevated attributes, or role memberships';
  end if;
  if exists (
    select 1 from pg_catalog.pg_auth_members
    where roleid = 'asset_ledger_portfolio_job'::regrole
      and (inherit_option or set_option or admin_option)
      and not (
        (member = 'authenticator'::regrole and not inherit_option and not admin_option)
        -- PostgreSQL grants the migration role ADMIN-only membership when it creates the role.
        or (member = current_user::regrole and admin_option and not inherit_option and not set_option)
      )
  ) then
    raise exception 'portfolio job role has unexpected members or membership options';
  end if;
end;
$$;
grant asset_ledger_portfolio_job to authenticator with inherit false, set true;
grant usage on schema public to asset_ledger_portfolio_job;

-- Retain the exact decimal strings, timestamps and source evidence from the approved manifest.
-- JSON preserves the compact byte representation used in the CPI version digest.
create table portfolio_jobs.cpi_publications (
  observation_id text primary key,
  data_month date not null unique check (extract(day from data_month) = 1 and data_month >= date '2015-09-01'),
  published_on date not null check (
    published_on >= data_month + interval '1 month' and published_on < data_month + interval '2 months'
  ),
  observation json not null check (json_typeof(observation) = 'object')
);

create table portfolio_jobs.cpi_rate_fixings (
  period_start_month date primary key check (extract(day from period_start_month) = 1),
  observation_id text not null unique references portfolio_jobs.cpi_publications (observation_id),
  fixing json not null check (json_typeof(fixing) = 'object')
);

-- Versions are immutable prefixes of the publication history. The latest prefix is active.
create table portfolio_jobs.cpi_datasets (
  dataset_version text primary key check (dataset_version ~ '^inflation-sha256-[a-f0-9]{64}$'),
  data_through date not null unique references portfolio_jobs.cpi_publications (data_month),
  activated_at timestamptz not null default clock_timestamp()
);

create table portfolio_jobs.portfolio_job_runs (
  attempt_id uuid primary key default gen_random_uuid(),
  valuation_date date not null,
  attempt_number integer not null check (attempt_number > 0),
  scheduled_at timestamptz not null check (isfinite(scheduled_at)),
  started_at timestamptz not null,
  lease_expires_at timestamptz not null check (lease_expires_at > started_at),
  finished_at timestamptz check (finished_at >= started_at),
  source_checked_at timestamptz check (source_checked_at >= started_at and source_checked_at < lease_expires_at),
  source_outcome text check (source_outcome in ('unchanged', 'new_publication')),
  dataset_version text not null references portfolio_jobs.cpi_datasets (dataset_version),
  engine_version text not null check (engine_version ~ '^[A-Za-z0-9._-]{1,64}$'),
  valued_count integer check (valued_count >= 0),
  unavailable_count integer check (unavailable_count >= 0),
  status text not null default 'running' check (status in ('running', 'completed', 'failed')),
  error_code text check (
    error_code in ('lease_expired', 'source_unavailable', 'invalid_source', 'valuation_failed', 'publication_conflict')
  ),
  unique (valuation_date, attempt_number),
  check (valuation_date = (scheduled_at at time zone 'Europe/Warsaw')::date),
  check ((source_checked_at is null) = (source_outcome is null)),
  check ((status = 'running') = (finished_at is null)),
  check ((status = 'failed') = (error_code is not null)),
  check (
    status <> 'completed' or
    (source_checked_at is not null and valued_count is not null and unavailable_count is not null)
  )
);

create unique index portfolio_job_one_running on portfolio_jobs.portfolio_job_runs (status) where status = 'running';
create index portfolio_job_source_checked_at on portfolio_jobs.portfolio_job_runs (source_checked_at desc)
  where source_checked_at is not null;

alter table portfolio_jobs.cpi_publications enable row level security;
alter table portfolio_jobs.cpi_rate_fixings enable row level security;
alter table portfolio_jobs.cpi_datasets enable row level security;
alter table portfolio_jobs.portfolio_job_runs enable row level security;
revoke all on all tables in schema portfolio_jobs from public, anon, authenticated, service_role, asset_ledger_portfolio_job;

create function portfolio_jobs.cpi_content_through(p_data_through date)
returns text
language sql
stable
set search_path = ''
as $$
  select '{"observations":[' || (
    select string_agg(observation::text, ',' order by data_month)
    from portfolio_jobs.cpi_publications where data_month <= p_data_through
  ) || '],"rateFixings":[' || (
    select string_agg(fixing::text, ',' order by period_start_month)
    from portfolio_jobs.cpi_rate_fixings f
    join portfolio_jobs.cpi_publications p using (observation_id)
    where p.data_month <= p_data_through
  ) || ']}';
$$;

-- Internal publisher. A later phase can call it in the same transaction as valuation finalization.
-- p_content is JSON.stringify({ observations, rateFixings }) from the validated source.
create function portfolio_jobs.import_cpi_dataset(p_dataset_version text, p_content text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  manifest json;
  publication json;
  rate_fixing json;
  existing_observation json;
  existing_fixing json;
  observation_id text;
  data_month date;
  publication_date date;
  period_month date := date '2015-11-01';
  next_month date := date '2015-09-01';
  data_through date;
  previous_through date;
  idx integer := 0;
begin
  if p_content is null or
    p_dataset_version is distinct from 'inflation-sha256-' || encode(sha256(convert_to(p_content, 'UTF8')), 'hex') then
    raise exception using errcode = '22023', message = 'cpi_version_mismatch';
  end if;
  manifest := p_content::json;
  if json_typeof(manifest -> 'observations') is distinct from 'array' or
    json_typeof(manifest -> 'rateFixings') is distinct from 'array' or
    json_array_length(manifest -> 'observations') = 0 or
    json_array_length(manifest -> 'observations') <> json_array_length(manifest -> 'rateFixings') then
    raise exception using errcode = '22023', message = 'invalid_cpi_dataset';
  end if;

  perform pg_advisory_xact_lock(1750896194, 1);
  if exists (select 1 from portfolio_jobs.cpi_datasets d where d.dataset_version = p_dataset_version) then
    return false;
  end if;
  select max(d.data_through) into previous_through from portfolio_jobs.cpi_datasets d;

  for publication in select value from json_array_elements(manifest -> 'observations') loop
    rate_fixing := manifest -> 'rateFixings' -> idx;
    observation_id := publication ->> 'id';
    data_month := ((publication ->> 'dataMonth') || '-01')::date;
    publication_date := (publication ->> 'publicationDate')::date;

    if data_month is distinct from next_month or publication_date is null or
      publication ->> 'dataMonth' is distinct from to_char(next_month, 'YYYY-MM') or
      publication ->> 'publicationDate' is distinct from to_char(publication_date, 'YYYY-MM-DD') or
      observation_id is distinct from 'gus-cpi-' || (publication ->> 'dataMonth') || '-published-' ||
        (publication ->> 'publicationDate') or
      publication ->> 'series' is distinct from 'CPI_ALL_ITEMS_YOY_BASE_100' or
      publication ->> 'sourceId' is distinct from 'gus-standard-cpi-' || (publication ->> 'dataMonth') or
      json_typeof(publication -> 'index') is distinct from 'string' or
      not coalesce(publication ->> 'index' ~ '^(0|[1-9][0-9]*)\.[0-9]{1,6}$'
        and publication ->> 'index' ~ '[1-9]', false) or
      not coalesce(publication ->> 'url' ~ '^https://stat[.]gov[.]pl/[^?#]+,2,[0-9]+[.]html$', false) or
      coalesce(length(publication ->> 'locator'), 0) <= 10 or
      not coalesce(publication ->> 'retrievedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T.+Z$'
        and (publication ->> 'retrievedAt')::timestamptz >= (publication_date::timestamp at time zone 'UTC'), false) or
      not coalesce(publication ->> 'sha256' ~ '^[a-f0-9]{64}$', false) or
      not coalesce(publication -> 'evidence' ->> 'kind' in ('table-yoy', 'narrative-yoy'), false) or
      publication::jsonb ? 'synthetic' or
      rate_fixing ->> 'periodStartMonth' is distinct from to_char(period_month, 'YYYY-MM') or
      rate_fixing ->> 'observationId' is distinct from observation_id or
      rate_fixing ->> 'basis' is distinct from 'standard-monthly-release-in-preceding-calendar-month' then
      raise exception using errcode = '22023', message = 'invalid_cpi_publication_or_fixing';
    end if;

    select p.observation, f.fixing into existing_observation, existing_fixing
      from portfolio_jobs.cpi_publications p
      join portfolio_jobs.cpi_rate_fixings f on f.observation_id = p.observation_id
      where p.data_month = next_month;
    if found then
      if existing_observation::text is distinct from publication::text or
        existing_fixing::text is distinct from rate_fixing::text then
        raise exception using errcode = '23505', message = 'conflicting_cpi_publication';
      end if;
    else
      insert into portfolio_jobs.cpi_publications (observation_id, data_month, published_on, observation)
        values (observation_id, data_month, publication_date, publication);
      insert into portfolio_jobs.cpi_rate_fixings (period_start_month, observation_id, fixing)
        values (period_month, observation_id, rate_fixing);
    end if;

    data_through := data_month;
    next_month := (next_month + interval '1 month')::date;
    period_month := (period_month + interval '1 month')::date;
    idx := idx + 1;
  end loop;

  if data_through <= previous_through or portfolio_jobs.cpi_content_through(data_through) is distinct from p_content then
    raise exception using errcode = '22023', message = 'cpi_dataset_must_extend_history';
  end if;
  insert into portfolio_jobs.cpi_datasets (dataset_version, data_through) values (p_dataset_version, data_through);
  return true;
end;
$$;

create function public.get_portfolio_cpi()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'datasetVersion', d.dataset_version,
    'content', portfolio_jobs.cpi_content_through(d.data_through),
    'lastSourceCheckAt', (select max(source_checked_at) from portfolio_jobs.portfolio_job_runs),
    'latestRun', (
      select json_build_object('valuationDate', r.valuation_date, 'status',
        case when r.status = 'running' and r.lease_expires_at <= statement_timestamp() then 'failed' else r.status end,
        'finishedAt', r.finished_at)
      from portfolio_jobs.portfolio_job_runs r order by r.valuation_date desc, r.attempt_number desc limit 1
    )
  )
  from portfolio_jobs.cpi_datasets d order by d.data_through desc limit 1;
$$;

create function public.begin_portfolio_job(p_scheduled_at timestamptz, p_engine_version text, p_lease_seconds integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  job_date date := (p_scheduled_at at time zone 'Europe/Warsaw')::date;
  last_attempt portfolio_jobs.portfolio_job_runs%rowtype;
  started timestamptz;
  claimed portfolio_jobs.portfolio_job_runs%rowtype;
begin
  if p_scheduled_at is null or not isfinite(p_scheduled_at) or p_scheduled_at > statement_timestamp() or
    p_engine_version is null or p_engine_version !~ '^[A-Za-z0-9._-]{1,64}$' or
    p_lease_seconds is null or p_lease_seconds not between 1 and 900 then
    raise exception using errcode = '22023', message = 'invalid_portfolio_job';
  end if;
  perform pg_advisory_xact_lock(1750896194, 2);
  select * into last_attempt from portfolio_jobs.portfolio_job_runs
    order by valuation_date desc, attempt_number desc limit 1 for update;
  started := clock_timestamp();
  if last_attempt.valuation_date > job_date or
    (last_attempt.valuation_date = job_date and last_attempt.status = 'completed') or
    (last_attempt.status = 'running' and last_attempt.lease_expires_at > started) then
    return null;
  end if;
  if last_attempt.status = 'running' then
    update portfolio_jobs.portfolio_job_runs
      set status = 'failed', error_code = 'lease_expired', finished_at = started
      where attempt_id = last_attempt.attempt_id;
  end if;

  insert into portfolio_jobs.portfolio_job_runs
    (valuation_date, attempt_number, scheduled_at, started_at, lease_expires_at, dataset_version, engine_version)
  values (
    job_date, case when last_attempt.valuation_date = job_date then last_attempt.attempt_number + 1 else 1 end,
    p_scheduled_at, started, started + make_interval(secs => p_lease_seconds),
    (select dataset_version from portfolio_jobs.cpi_datasets order by data_through desc limit 1),
    p_engine_version
  ) returning * into claimed;
  return jsonb_build_object(
    'attemptId', claimed.attempt_id, 'attemptNumber', claimed.attempt_number, 'valuationDate', job_date,
    'datasetVersion', claimed.dataset_version, 'leaseExpiresAt', claimed.lease_expires_at
  );
end;
$$;

create function public.record_portfolio_cpi_check(p_attempt_id uuid, p_outcome text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_attempt portfolio_jobs.portfolio_job_runs%rowtype;
  checked_at timestamptz;
begin
  if p_outcome is null or p_outcome not in ('unchanged', 'new_publication') then
    raise exception using errcode = '22023', message = 'invalid_cpi_check_outcome';
  end if;
  select * into current_attempt from portfolio_jobs.portfolio_job_runs where attempt_id = p_attempt_id for update;
  checked_at := clock_timestamp();
  if not found or current_attempt.status <> 'running' or current_attempt.lease_expires_at <= checked_at then
    return false;
  end if;
  if current_attempt.source_checked_at is not null then
    return current_attempt.source_outcome = p_outcome;
  end if;
  update portfolio_jobs.portfolio_job_runs
    set source_checked_at = checked_at, source_outcome = p_outcome where attempt_id = p_attempt_id;
  return true;
end;
$$;

create function public.fail_portfolio_job(p_attempt_id uuid, p_error_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_attempt portfolio_jobs.portfolio_job_runs%rowtype;
  failed_at timestamptz;
begin
  if p_error_code is null or
    p_error_code not in ('source_unavailable', 'invalid_source', 'valuation_failed', 'publication_conflict') then
    raise exception using errcode = '22023', message = 'invalid_portfolio_job_error';
  end if;
  select * into current_attempt from portfolio_jobs.portfolio_job_runs where attempt_id = p_attempt_id for update;
  failed_at := clock_timestamp();
  if not found or current_attempt.status <> 'running' or current_attempt.lease_expires_at <= failed_at then
    return false;
  end if;
  update portfolio_jobs.portfolio_job_runs
    set status = 'failed', finished_at = failed_at, error_code = p_error_code where attempt_id = p_attempt_id;
  return true;
end;
$$;

revoke all on all functions in schema portfolio_jobs from public, anon, authenticated, service_role, asset_ledger_portfolio_job;
revoke all on function public.get_portfolio_cpi() from public, anon, authenticated, service_role, asset_ledger_portfolio_job;
revoke all on function public.begin_portfolio_job(timestamptz, text, integer),
  public.record_portfolio_cpi_check(uuid, text), public.fail_portfolio_job(uuid, text)
  from public, anon, authenticated, service_role, asset_ledger_portfolio_job;
grant execute on function public.get_portfolio_cpi() to authenticated, asset_ledger_portfolio_job;
grant execute on function public.begin_portfolio_job(timestamptz, text, integer),
  public.record_portfolio_cpi_check(uuid, text), public.fail_portfolio_job(uuid, text)
  to asset_ledger_portfolio_job;
