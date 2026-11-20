-- Snapshot receipt and current valuation diverge after an edit. Keep both on
-- the owner-scoped row so they share its lifetime and access policy.
alter table public.purchases
  add column revision uuid,
  add column creation_result jsonb;

create schema purchase_internal;
revoke all on schema purchase_internal from public, anon, authenticated;
grant usage on schema purchase_internal to authenticated, service_role;

create function purchase_internal.purchase_json(p public.purchases)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id, 'bondType', p.bond_type, 'issue', p.issue,
    'purchaseDate', p.purchase_date, 'quantity', p.quantity,
    'firstYearRate', p.first_year_rate::text, 'margin', p.margin::text,
    'createdAt', p.created_at,
    'valuation', case when p.valuation_status is null then null else jsonb_build_object(
      'valuationDate', p.valuation_date, 'status', p.valuation_status,
      'capitalPln', round(p.quantity::numeric * 100, 2)::text,
      'interestPln', round(p.interest_pln, 2)::text,
      'unavailableReason', p.unavailable_reason,
      'engineVersion', p.engine_version, 'datasetVersion', p.dataset_version
    ) end
  );
$$;

-- An existing key can only preserve the row as it exists at migration time.
update public.purchases p
set revision = gen_random_uuid(),
    creation_result = case when p.submission_id is not null then purchase_internal.purchase_json(p) end;

alter table public.purchases
  alter column revision set not null;

drop trigger purchases_invalidate_valuation on public.purchases;
alter function public.invalidate_purchase_valuation() rename to prepare_purchase_write;

create or replace function public.prepare_purchase_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.revision := gen_random_uuid();
    new.creation_result := case when new.submission_id is not null then purchase_internal.purchase_json(new) end;
    return new;
  end if;

  if new.revision is distinct from old.revision
    or new.creation_result is distinct from old.creation_result
    or new.submission_id is distinct from old.submission_id
    or (old.submission_id is not null and row(new.id, new.user_id, new.created_at)
      is distinct from row(old.id, old.user_id, old.created_at)) then
    raise exception using errcode = '42501', message = 'purchase_metadata_is_read_only';
  end if;
  if row(new.bond_type, new.issue, new.purchase_date, new.quantity, new.first_year_rate, new.margin)
    is distinct from
    row(old.bond_type, old.issue, old.purchase_date, old.quantity, old.first_year_rate, old.margin) then
    new.revision := gen_random_uuid();
    new.valuation_date := null;
    new.valuation_status := null;
    new.interest_pln := null;
    new.unavailable_reason := null;
    new.engine_version := null;
    new.dataset_version := null;
  end if;
  return new;
end;
$$;

create trigger purchases_prepare_write
  before insert or update on public.purchases
  for each row execute function public.prepare_purchase_write();

create function purchase_internal.validate_fields(p_input jsonb, p_valuation jsonb)
returns public.purchases
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_fields public.purchases%rowtype;
begin
  -- Validate JSON types and decimal precision before coercion to table types.
  if jsonb_typeof(p_input) is distinct from 'object'
    or (p_input - array['bondType','issue','purchaseDate','quantity','firstYearRate','margin']) <> '{}'::jsonb
    or jsonb_typeof(p_input -> 'bondType') is distinct from 'string'
    or jsonb_typeof(p_input -> 'issue') is distinct from 'string'
    or jsonb_typeof(p_input -> 'purchaseDate') is distinct from 'string'
    or jsonb_typeof(p_input -> 'quantity') is distinct from 'number'
    or jsonb_typeof(p_input -> 'firstYearRate') is distinct from 'string'
    or jsonb_typeof(p_input -> 'margin') is distinct from 'string' then
    raise exception using errcode = '22023', message = 'invalid_purchase_input';
  end if;
  if p_input ->> 'bondType' not in ('ROS','EDO','ROD')
    or p_input ->> 'issue' !~ '^(ROS|EDO|ROD)[0-9]{4}$'
    or left(p_input ->> 'issue', 3) <> p_input ->> 'bondType'
    or p_input ->> 'purchaseDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or p_input ->> 'quantity' !~ '^[0-9]{1,10}$'
    or p_input ->> 'firstYearRate' !~ '^[0-9]{1,4}(\.[0-9]{1,6})?$'
    or p_input ->> 'margin' !~ '^[0-9]{1,4}(\.[0-9]{1,6})?$' then
    raise exception using errcode = '22023', message = 'invalid_purchase_input';
  end if;
  if (p_input ->> 'quantity')::numeric < 1 or (p_input ->> 'quantity')::numeric > 2147483647 then
    raise exception using errcode = '22023', message = 'invalid_purchase_quantity';
  end if;
  v_fields.quantity := (p_input ->> 'quantity')::integer;
  v_fields.first_year_rate := (p_input ->> 'firstYearRate')::numeric;
  v_fields.margin := (p_input ->> 'margin')::numeric;
  v_fields.purchase_date := (p_input ->> 'purchaseDate')::date;
  if v_fields.purchase_date < date '2014-11-15'
    or v_fields.purchase_date > (current_timestamp at time zone 'Europe/Warsaw')::date then
    raise exception using errcode = '22023', message = 'invalid_purchase_date';
  end if;

  if jsonb_typeof(p_valuation) is distinct from 'object'
    or (p_valuation - array['valuationDate','status','interestPln','unavailableReason','engineVersion','datasetVersion']) <> '{}'::jsonb
    or jsonb_typeof(p_valuation -> 'valuationDate') is distinct from 'string'
    or jsonb_typeof(p_valuation -> 'status') is distinct from 'string'
    or jsonb_typeof(p_valuation -> 'engineVersion') is distinct from 'string'
    or jsonb_typeof(p_valuation -> 'datasetVersion') is distinct from 'string'
    or coalesce(p_valuation ->> 'valuationDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or length(btrim(p_valuation ->> 'engineVersion')) = 0
    or length(btrim(p_valuation ->> 'datasetVersion')) = 0 then
    raise exception using errcode = '22023', message = 'invalid_purchase_valuation';
  end if;
  v_fields.valuation_date := (p_valuation ->> 'valuationDate')::date;
  if v_fields.valuation_date < v_fields.purchase_date
    or v_fields.valuation_date > (current_timestamp at time zone 'Europe/Warsaw')::date then
    raise exception using errcode = '22023', message = 'invalid_valuation_date';
  end if;
  if p_valuation ->> 'status' = 'available' then
    if jsonb_typeof(p_valuation -> 'interestPln') is distinct from 'string'
      or coalesce(p_valuation ->> 'interestPln', '') !~ '^[0-9]+(\.[0-9]{1,2})?$'
      or p_valuation ->> 'unavailableReason' is not null then
      raise exception using errcode = '22023', message = 'invalid_purchase_valuation';
    end if;
    v_fields.interest_pln := (p_valuation ->> 'interestPln')::numeric;
  elsif p_valuation ->> 'status' = 'unavailable' then
    if p_valuation ->> 'interestPln' is not null
      or p_valuation ->> 'unavailableReason' is distinct from 'missing_cpi' then
      raise exception using errcode = '22023', message = 'invalid_purchase_valuation';
    end if;
  else
    raise exception using errcode = '22023', message = 'invalid_purchase_valuation';
  end if;

  v_fields.bond_type := p_input ->> 'bondType';
  v_fields.issue := p_input ->> 'issue';
  v_fields.valuation_status := p_valuation ->> 'status';
  v_fields.unavailable_reason := p_valuation ->> 'unavailableReason';
  v_fields.engine_version := p_valuation ->> 'engineVersion';
  v_fields.dataset_version := p_valuation ->> 'datasetVersion';
  return v_fields;
end;
$$;

create or replace function public.create_purchase_with_valuation(p_input jsonb, p_valuation jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_submission_id uuid;
  v_fields public.purchases%rowtype;
  v_creation_result jsonb;
  v_created boolean;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'authentication_required';
  end if;
  if jsonb_typeof(p_input -> 'submissionId') is distinct from 'string'
    or p_input ->> 'submissionId' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception using errcode = '22023', message = 'invalid_purchase_input';
  end if;
  v_submission_id := (p_input ->> 'submissionId')::uuid;
  v_fields := purchase_internal.validate_fields(p_input - 'submissionId', p_valuation);

  insert into public.purchases (
    user_id, submission_id, bond_type, issue, purchase_date, quantity, first_year_rate, margin,
    valuation_date, valuation_status, interest_pln, unavailable_reason, engine_version, dataset_version
  ) values (
    v_user_id, v_submission_id, v_fields.bond_type, v_fields.issue,
    v_fields.purchase_date, v_fields.quantity, v_fields.first_year_rate, v_fields.margin,
    v_fields.valuation_date, v_fields.valuation_status, v_fields.interest_pln,
    v_fields.unavailable_reason, v_fields.engine_version, v_fields.dataset_version
  ) on conflict (user_id, submission_id) do nothing
  returning creation_result into v_creation_result;
  v_created := found;

  if not v_created then
    -- A separate statement sees the winner of a concurrent insert.
    select creation_result into v_creation_result from public.purchases
      where user_id = v_user_id and submission_id = v_submission_id;
    if not found then
      raise exception using errcode = '40001', message = 'purchase_retry_required';
    end if;
    if (v_creation_result - array['id','createdAt','valuation'])
      is distinct from (purchase_internal.purchase_json(v_fields) - array['id','createdAt','valuation']) then
      raise exception using errcode = 'P0001', message = 'submission_id_conflict';
    end if;
  end if;

  return jsonb_build_object('created', v_created, 'purchase', v_creation_result);
end;
$$;

create function public.update_purchase_with_valuation(
  p_id uuid, p_expected_revision uuid, p_input jsonb, p_valuation jsonb
)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_current public.purchases%rowtype;
  v_fields public.purchases%rowtype;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'authentication_required';
  end if;
  if p_id is null or p_expected_revision is null then
    raise exception using errcode = '22023', message = 'invalid_purchase_revision';
  end if;
  v_fields := purchase_internal.validate_fields(p_input, p_valuation);

  select * into v_current from public.purchases
    where id = p_id and user_id = v_user_id
    for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'purchase_not_found';
  end if;
  if v_current.revision <> p_expected_revision then
    raise exception using errcode = 'P0001', message = 'purchase_revision_conflict';
  end if;
  if row(v_current.bond_type, v_current.issue, v_current.purchase_date, v_current.quantity,
      v_current.first_year_rate, v_current.margin)
    is distinct from row(v_fields.bond_type, v_fields.issue, v_fields.purchase_date, v_fields.quantity,
      v_fields.first_year_rate, v_fields.margin) then
    -- The trigger invalidates the old valuation on a parameter change. Store
    -- the new one in the same transaction without changing parameters again.
    update public.purchases set
      bond_type = v_fields.bond_type,
      issue = v_fields.issue,
      purchase_date = v_fields.purchase_date,
      quantity = v_fields.quantity,
      first_year_rate = v_fields.first_year_rate,
      margin = v_fields.margin
    where id = p_id and user_id = v_user_id
    returning * into v_current;

    update public.purchases set
      valuation_date = v_fields.valuation_date,
      valuation_status = v_fields.valuation_status,
      interest_pln = v_fields.interest_pln,
      unavailable_reason = v_fields.unavailable_reason,
      engine_version = v_fields.engine_version,
      dataset_version = v_fields.dataset_version
    where id = p_id and user_id = v_user_id;
  end if;

  return jsonb_build_object('purchaseId', p_id, 'revision', v_current.revision);
end;
$$;

create or replace function public.get_own_purchases()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object('purchases', coalesce(jsonb_agg(purchase_internal.purchase_json(p) || jsonb_build_object('revision', p.revision) order by p.purchase_date desc, p.created_at desc, p.id desc), '[]'::jsonb))
  from public.purchases as p
  where p.user_id = (select auth.uid());
$$;

revoke all on function purchase_internal.purchase_json(public.purchases) from public, anon, authenticated;
revoke all on function purchase_internal.validate_fields(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.update_purchase_with_valuation(uuid, uuid, jsonb, jsonb) from public, anon, authenticated, service_role;
grant execute on function purchase_internal.purchase_json(public.purchases) to authenticated, service_role;
grant execute on function purchase_internal.validate_fields(jsonb, jsonb) to authenticated;
grant execute on function public.update_purchase_with_valuation(uuid, uuid, jsonb, jsonb) to authenticated;
