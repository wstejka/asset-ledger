create function public.get_portfolio_job_purchases(p_attempt_id uuid, p_after uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  active portfolio_jobs.portfolio_job_runs%rowtype;
begin
  select * into active from portfolio_jobs.portfolio_job_runs where attempt_id = p_attempt_id;
  if not found or active.status <> 'running' or active.lease_expires_at <= clock_timestamp() then
    raise exception using errcode = 'P0001', message = 'portfolio_job_lease_lost';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'revision', p.revision, 'bondType', p.bond_type, 'issue', p.issue,
      'purchaseDate', p.purchase_date, 'quantity', p.quantity,
      'firstYearRate', p.first_year_rate::text, 'margin', p.margin::text
    ) order by p.id), '[]'::jsonb)
    from (
      select id, revision, bond_type, issue, purchase_date, quantity, first_year_rate, margin
      from public.purchases where p_after is null or id > p_after order by id limit 250
    ) p
  );
end;
$$;

create function public.publish_portfolio_job(
  p_attempt_id uuid, p_dataset_version text, p_content text, p_valuations jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  active portfolio_jobs.portfolio_job_runs%rowtype;
  current_dataset text;
  submitted_count bigint;
  matched_count bigint;
  available_count integer;
begin
  -- Acquire the attempt first and keep membership and revisions stable through finalization.
  select * into active from portfolio_jobs.portfolio_job_runs where attempt_id = p_attempt_id for update;
  if not found or active.status <> 'running' or active.lease_expires_at <= clock_timestamp() then
    raise exception using errcode = 'P0001', message = 'portfolio_job_lease_lost';
  end if;
  if active.source_checked_at is null or p_dataset_version is null or jsonb_typeof(p_valuations) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'invalid_portfolio_publication';
  end if;

  perform pg_advisory_xact_lock(1750896194, 1);
  select dataset_version into current_dataset from portfolio_jobs.cpi_datasets order by data_through desc limit 1;
  if current_dataset is distinct from active.dataset_version then
    raise exception using errcode = 'P0001', message = 'portfolio_job_dataset_changed';
  end if;
  if (active.source_outcome = 'unchanged' and
      (p_content is not null or p_dataset_version is distinct from current_dataset))
    or (active.source_outcome = 'new_publication' and
      (p_content is null or p_dataset_version is not distinct from current_dataset)) then
    raise exception using errcode = '22023', message = 'invalid_portfolio_publication';
  end if;

  lock table public.purchases in exclusive mode;
  if exists (select 1 from portfolio_jobs.portfolio_job_runs where status = 'completed' and valuation_date > active.valuation_date) then
    raise exception using errcode = 'P0001', message = 'portfolio_job_date_superseded';
  end if;

  select count(*), count(distinct v.id), count(*) filter (where v.status = 'available')
  into submitted_count, matched_count, available_count
  from jsonb_to_recordset(p_valuations) v(id uuid, revision uuid, status text, interest_pln text);
  if submitted_count <> matched_count or exists (
    select 1 from jsonb_to_recordset(p_valuations) v(id uuid, revision uuid, status text, interest_pln text)
    where v.revision is null or not coalesce(
      (v.status = 'available' and v.interest_pln ~ '^[0-9]+[.][0-9]{2}$') or
      (v.status in ('missing_cpi', 'invalid_purchase_data') and v.interest_pln is null), false)
  ) then
    raise exception using errcode = '22023', message = 'invalid_portfolio_valuations';
  end if;

  if submitted_count <> (select count(*) from public.purchases) or exists (
    select 1 from jsonb_to_recordset(p_valuations) v(id uuid, revision uuid)
    left join public.purchases p on p.id = v.id and p.revision = v.revision where p.id is null
  ) then
    raise exception using errcode = 'P0001', message = 'portfolio_job_purchases_changed';
  end if;

  if p_content is not null and not portfolio_jobs.import_cpi_dataset(p_dataset_version, p_content) then
    raise exception using errcode = 'P0001', message = 'portfolio_job_dataset_changed';
  end if;
  update public.purchases p set
    valuation_date = case when v.status <> 'invalid_purchase_data' then active.valuation_date end,
    valuation_status = case v.status when 'available' then 'available' when 'missing_cpi' then 'unavailable' end,
    interest_pln = v.interest_pln::numeric,
    unavailable_reason = case when v.status = 'missing_cpi' then 'missing_cpi' end,
    engine_version = case when v.status <> 'invalid_purchase_data' then active.engine_version end,
    dataset_version = case when v.status <> 'invalid_purchase_data' then p_dataset_version end
  from jsonb_to_recordset(p_valuations) v(id uuid, revision uuid, status text, interest_pln text)
  where p.id = v.id and p.revision = v.revision;

  if active.lease_expires_at <= clock_timestamp() then
    raise exception using errcode = 'P0001', message = 'portfolio_job_lease_lost';
  end if;
  update portfolio_jobs.portfolio_job_runs set
    dataset_version = p_dataset_version,
    valued_count = available_count,
    unavailable_count = submitted_count - available_count,
    status = 'completed',
    finished_at = clock_timestamp()
  where attempt_id = p_attempt_id;
end;
$$;

revoke all on function public.get_portfolio_job_purchases(uuid, uuid),
  public.publish_portfolio_job(uuid, text, text, jsonb)
  from public, anon, authenticated, service_role, asset_ledger_portfolio_job;
grant execute on function public.get_portfolio_job_purchases(uuid, uuid),
  public.publish_portfolio_job(uuid, text, text, jsonb) to asset_ledger_portfolio_job;
