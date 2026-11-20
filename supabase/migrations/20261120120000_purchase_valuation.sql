-- Keep legacy purchases readable while storing the first valuation atomically.
alter table public.purchases
  add column submission_id uuid,
  add column valuation_date date,
  add column valuation_status text,
  add column interest_pln numeric,
  add column unavailable_reason text,
  add column engine_version text,
  add column dataset_version text,
  add constraint purchases_user_submission_unique unique (user_id, submission_id),
  add constraint purchases_valuation_snapshot_check check (
    (valuation_date is null and valuation_status is null and interest_pln is null
      and unavailable_reason is null and engine_version is null and dataset_version is null)
    or coalesce(
      valuation_date is not null
      and engine_version is not null and length(btrim(engine_version)) > 0
      and dataset_version is not null and length(btrim(dataset_version)) > 0
      and (
        (valuation_status = 'available' and interest_pln is not null
          and interest_pln not in ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric)
          and interest_pln >= 0 and trunc(interest_pln, 2) = interest_pln
          and unavailable_reason is null)
        or (valuation_status = 'unavailable' and interest_pln is null
          and unavailable_reason = 'missing_cpi')
      ), false)
  );

create function public.invalidate_purchase_valuation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if row(new.bond_type, new.issue, new.purchase_date, new.quantity, new.first_year_rate, new.margin)
    is distinct from
    row(old.bond_type, old.issue, old.purchase_date, old.quantity, old.first_year_rate, old.margin) then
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

create trigger purchases_invalidate_valuation
  before update on public.purchases
  for each row execute function public.invalidate_purchase_valuation();

create function public.create_purchase_with_valuation(p_input jsonb, p_valuation jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_submission_id uuid;
  v_purchase_date date;
  v_valuation_date date;
  v_quantity integer;
  v_first_year_rate numeric;
  v_margin numeric;
  v_interest numeric;
  v_purchase public.purchases%rowtype;
  v_created boolean;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'authentication_required';
  end if;

  -- Validate JSON types and decimal precision before coercion to table types.
  if jsonb_typeof(p_input) is distinct from 'object'
    or (p_input - array['bondType','issue','purchaseDate','quantity','firstYearRate','margin','submissionId']) <> '{}'::jsonb
    or jsonb_typeof(p_input -> 'bondType') is distinct from 'string'
    or jsonb_typeof(p_input -> 'issue') is distinct from 'string'
    or jsonb_typeof(p_input -> 'purchaseDate') is distinct from 'string'
    or jsonb_typeof(p_input -> 'quantity') is distinct from 'number'
    or jsonb_typeof(p_input -> 'firstYearRate') is distinct from 'string'
    or jsonb_typeof(p_input -> 'margin') is distinct from 'string'
    or jsonb_typeof(p_input -> 'submissionId') is distinct from 'string' then
    raise exception using errcode = '22023', message = 'invalid_purchase_input';
  end if;
  if p_input ->> 'bondType' not in ('ROS','EDO','ROD')
    or p_input ->> 'issue' !~ '^(ROS|EDO|ROD)[0-9]{4}$'
    or left(p_input ->> 'issue', 3) <> p_input ->> 'bondType'
    or p_input ->> 'purchaseDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or p_input ->> 'quantity' !~ '^[0-9]{1,10}$'
    or p_input ->> 'firstYearRate' !~ '^[0-9]{1,4}(\.[0-9]{1,6})?$'
    or p_input ->> 'margin' !~ '^[0-9]{1,4}(\.[0-9]{1,6})?$'
    or p_input ->> 'submissionId' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception using errcode = '22023', message = 'invalid_purchase_input';
  end if;
  if (p_input ->> 'quantity')::numeric < 1 or (p_input ->> 'quantity')::numeric > 2147483647 then
    raise exception using errcode = '22023', message = 'invalid_purchase_quantity';
  end if;
  v_quantity := (p_input ->> 'quantity')::integer;
  v_first_year_rate := (p_input ->> 'firstYearRate')::numeric;
  v_margin := (p_input ->> 'margin')::numeric;
  v_submission_id := (p_input ->> 'submissionId')::uuid;
  v_purchase_date := (p_input ->> 'purchaseDate')::date;
  if v_purchase_date < date '2014-11-15'
    or v_purchase_date > (current_timestamp at time zone 'Europe/Warsaw')::date then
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
  v_valuation_date := (p_valuation ->> 'valuationDate')::date;
  if v_valuation_date < v_purchase_date
    or v_valuation_date > (current_timestamp at time zone 'Europe/Warsaw')::date then
    raise exception using errcode = '22023', message = 'invalid_valuation_date';
  end if;
  if p_valuation ->> 'status' = 'available' then
    if jsonb_typeof(p_valuation -> 'interestPln') is distinct from 'string'
      or coalesce(p_valuation ->> 'interestPln', '') !~ '^[0-9]+(\.[0-9]{1,2})?$'
      or p_valuation ->> 'unavailableReason' is not null then
      raise exception using errcode = '22023', message = 'invalid_purchase_valuation';
    end if;
    v_interest := (p_valuation ->> 'interestPln')::numeric;
  elsif p_valuation ->> 'status' = 'unavailable' then
    if p_valuation ->> 'interestPln' is not null
      or p_valuation ->> 'unavailableReason' is distinct from 'missing_cpi' then
      raise exception using errcode = '22023', message = 'invalid_purchase_valuation';
    end if;
  else
    raise exception using errcode = '22023', message = 'invalid_purchase_valuation';
  end if;

  insert into public.purchases (
    user_id, submission_id, bond_type, issue, purchase_date, quantity, first_year_rate, margin,
    valuation_date, valuation_status, interest_pln, unavailable_reason, engine_version, dataset_version
  ) values (
    v_user_id, v_submission_id, p_input ->> 'bondType', p_input ->> 'issue',
    v_purchase_date, v_quantity, v_first_year_rate, v_margin,
    v_valuation_date, p_valuation ->> 'status', v_interest, p_valuation ->> 'unavailableReason',
    p_valuation ->> 'engineVersion', p_valuation ->> 'datasetVersion'
  ) on conflict (user_id, submission_id) do nothing
  returning * into v_purchase;
  v_created := found;

  if not v_created then
    -- A separate statement gets a fresh Read Committed snapshot after waiting
    -- for a concurrent insert. An insert-or-select CTE can miss that row.
    select * into v_purchase from public.purchases
      where user_id = v_user_id and submission_id = v_submission_id;
    if not found then
      raise exception using errcode = '40001', message = 'purchase_retry_required';
    end if;
    if row(v_purchase.bond_type, v_purchase.issue, v_purchase.purchase_date,
      v_purchase.quantity, v_purchase.first_year_rate, v_purchase.margin)
      is distinct from row(p_input ->> 'bondType', p_input ->> 'issue', v_purchase_date,
        v_quantity, v_first_year_rate, v_margin) then
      raise exception using errcode = 'P0001', message = 'submission_id_conflict';
    end if;
  end if;

  return jsonb_build_object('created', v_created, 'purchase', jsonb_build_object(
    'id', v_purchase.id, 'bondType', v_purchase.bond_type, 'issue', v_purchase.issue,
    'purchaseDate', v_purchase.purchase_date, 'quantity', v_purchase.quantity,
    'firstYearRate', v_purchase.first_year_rate::text, 'margin', v_purchase.margin::text,
    'createdAt', v_purchase.created_at,
    'valuation', case when v_purchase.valuation_status is null then null else jsonb_build_object(
      'valuationDate', v_purchase.valuation_date, 'status', v_purchase.valuation_status,
      'capitalPln', round(v_purchase.quantity::numeric * 100, 2)::text,
      'interestPln', round(v_purchase.interest_pln, 2)::text,
      'unavailableReason', v_purchase.unavailable_reason,
      'engineVersion', v_purchase.engine_version, 'datasetVersion', v_purchase.dataset_version
    ) end
  ));
end;
$$;

create function public.get_own_purchases()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object('purchases', coalesce(jsonb_agg(jsonb_build_object(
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
  ) order by p.purchase_date desc, p.created_at desc, p.id desc), '[]'::jsonb))
  from public.purchases as p
  where p.user_id = (select auth.uid());
$$;

revoke all on function public.invalidate_purchase_valuation() from public, anon, authenticated;
revoke all on function public.create_purchase_with_valuation(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.get_own_purchases() from public, anon, authenticated;
grant execute on function public.create_purchase_with_valuation(jsonb, jsonb) to authenticated;
grant execute on function public.get_own_purchases() to authenticated;
-- Preserve the original table's authenticated CRUD and owner RLS policies.
revoke all on public.purchases from public, anon;
