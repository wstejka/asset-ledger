create table bond_catalog.import_runs (
  id uuid primary key default gen_random_uuid(),
  mode text not null check (mode in ('scheduled', 'operator')),
  observed_at timestamptz not null,
  sale_month date not null,
  started_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  mf_status text check (mf_status in ('recognized', 'unavailable', 'format_changed')),
  news_status text check (news_status in ('recognized', 'unavailable', 'format_changed')),
  outcome text check (outcome in ('completed', 'failed')),
  check ((finished_at is null) = (outcome is null))
);

create table bond_catalog.offer_months (
  sale_month date primary key,
  advertised boolean not null default false
);

create table bond_catalog.offer_issues (
  sale_month date not null references bond_catalog.offer_months,
  issue text not null check (issue ~ '^(EDO|ROS|ROD)(0[1-9]|1[0-2])[0-9]{2}$'),
  primary key (sale_month, issue)
);

create table bond_catalog.import_results (
  run_id uuid not null references bond_catalog.import_runs,
  sale_month date not null references bond_catalog.offer_months,
  issue text not null check (issue ~ '^(EDO|ROS|ROD)(0[1-9]|1[0-2])[0-9]{2}$'),
  recorded_at timestamptz not null default clock_timestamp(),
  outcome text not null check (outcome in (
    'published', 'unchanged', 'conflict', 'waiting_for_letter', 'review', 'unavailable', 'format_changed'
  )),
  reason text check (reason in (
    'source_disagreement', 'unreadable_letter', 'unexpected_identity', 'unexpected_sale_window', 'unsupported_terms'
  )),
  evidence jsonb,
  primary key (run_id, sale_month, issue)
);
create index import_results_by_issue on bond_catalog.import_results (sale_month, issue, recorded_at desc);

alter table bond_catalog.import_runs enable row level security;
alter table bond_catalog.offer_months enable row level security;
alter table bond_catalog.offer_issues enable row level security;
alter table bond_catalog.import_results enable row level security;

-- Include unresolved older months even after the current-offer page rolls forward.
create view bond_catalog.import_coverage with (security_invoker = true) as
select m.sale_month, case
  when m.advertised and count(o.issue) > 0 and count(o.issue) = count(i.issue)
    and count(*) filter (where r.outcome in ('conflict', 'review')) = 0 then 'complete'
  when m.advertised then 'incomplete'
  when m.sale_month > (select max(sale_month) from bond_catalog.import_runs where mode = 'scheduled') then 'awaiting_offer'
  else 'gap'
end as status,
coalesce(jsonb_agg(jsonb_build_object(
  'issue', o.issue, 'published', i.issue is not null, 'latestOutcome', r.outcome, 'latestReason', r.reason
) order by o.issue) filter (where o.issue is not null), '[]'::jsonb) as issues
from bond_catalog.offer_months m
left join bond_catalog.offer_issues o using (sale_month)
left join bond_catalog.issues i on i.issue = o.issue and o.sale_month between
  date_trunc('month', i.sale_start::timestamp)::date and date_trunc('month', i.sale_end::timestamp)::date
left join lateral (
  select outcome, reason
  from bond_catalog.import_results r
  where (r.sale_month, r.issue) = (o.sale_month, o.issue)
  order by recorded_at desc, run_id desc limit 1
) r on true
group by m.sale_month, m.advertised;

create function public.start_bond_catalog_run(p_mode text, p_at timestamptz, p_month date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run uuid;
  v_first date;
begin
  if p_mode is null or p_mode not in ('scheduled', 'operator') or p_at is null or p_month is null
    or p_month < date '2014-11-01' or p_month >= date '2100-01-01' or extract(day from p_month) <> 1
    or (p_mode = 'scheduled' and p_month <> date_trunc('month', p_at at time zone 'Europe/Warsaw')::date)
  then
    raise exception 'invalid_bond_catalog_run' using errcode = '22023';
  end if;

  if p_mode = 'scheduled' then
    select (date_trunc('month', max(sale_end)::timestamp) + interval '1 month')::date
    into v_first from bond_catalog.issues where seed_version is not null;
    if v_first is null then raise exception 'bond_catalog_seed_missing'; end if;
    insert into bond_catalog.offer_months (sale_month)
    select m::date from generate_series(v_first::timestamp, p_month + interval '1 month', interval '1 month') m
    on conflict do nothing;
  end if;
  insert into bond_catalog.offer_months values (p_month, false) on conflict do nothing;
  insert into bond_catalog.import_runs (mode, observed_at, sale_month) values (p_mode, p_at, p_month) returning id into v_run;
  return v_run;
end;
$$;

create function public.record_bond_catalog_discovery(p_run uuid, p_mf text, p_news text, p_offers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date;
  v_offer record;
begin
  update bond_catalog.import_runs set mf_status = p_mf, news_status = p_news
  where id = p_run and mode = 'scheduled' and outcome is null and mf_status is null and news_status is null
  returning sale_month into v_month;
  if not found or p_mf is null or p_news is null or jsonb_typeof(p_offers) is distinct from 'array'
    or jsonb_array_length(p_offers) > 2
  then raise exception 'invalid_bond_catalog_discovery' using errcode = '22023'; end if;

  for v_offer in select * from jsonb_to_recordset(p_offers) as o(month date, issues text[]) loop
    if v_offer.month is null or v_offer.month not in (v_month, (v_month + interval '1 month')::date)
      or v_offer.issues is null or cardinality(v_offer.issues) not between 1 and 6
    then raise exception 'invalid_bond_catalog_offer' using errcode = '22023'; end if;

    insert into bond_catalog.offer_months values (v_offer.month, true)
    on conflict (sale_month) do update set advertised = true;
    insert into bond_catalog.offer_issues (sale_month, issue)
    select v_offer.month, issue from unnest(v_offer.issues) as issue
    on conflict do nothing;
  end loop;

  return coalesce((select jsonb_agg(jsonb_build_object(
    'month', to_char(sale_month, 'YYYY-MM'), 'issue', issue
  ) order by sale_month, issue) from bond_catalog.offer_issues
  where sale_month in (v_month, (v_month + interval '1 month')::date)), '[]'::jsonb);
end;
$$;

create function public.record_bond_catalog_issue(
  p_run uuid, p_month date, p_issue text, p_status text, p_reason text, p_evidence jsonb
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run bond_catalog.import_runs%rowtype;
  v_existing bond_catalog.issues%rowtype;
  v_outcome text;
  v_start date;
  v_end date;
begin
  select * into v_run from bond_catalog.import_runs where id = p_run and outcome is null for share;
  if not found or p_month is null or p_issue is null or p_status is null
    or (v_run.mode = 'operator' and p_month <> v_run.sale_month)
    or (v_run.mode = 'scheduled' and not exists (
      select 1 from bond_catalog.offer_issues o where o.sale_month = p_month and o.issue = p_issue
        and p_month in (v_run.sale_month, (v_run.sale_month + interval '1 month')::date)
    ))
    or p_status not in ('verified', 'waiting_for_letter', 'review', 'unavailable', 'format_changed')
    or (p_evidence is not null and (jsonb_typeof(p_evidence) <> 'object' or octet_length(p_evidence::text) > 4096))
  then raise exception 'invalid_bond_catalog_issue_result' using errcode = '22023'; end if;

  -- An operator can recover an issue even when no historical offer page survives.
  insert into bond_catalog.offer_issues (sale_month, issue) values (p_month, p_issue)
  on conflict do nothing;
  v_outcome := p_status;

  if p_status = 'verified' then
    v_start := (p_evidence ->> 'saleStart')::date;
    v_end := (p_evidence ->> 'saleEnd')::date;
    if p_evidence ->> 'issue' is distinct from p_issue or v_start is null or v_end is null
      or p_month not between date_trunc('month', v_start::timestamp)::date and date_trunc('month', v_end::timestamp)::date
    then raise exception 'bond_catalog_letter_identity_mismatch' using errcode = '22023'; end if;

    insert into bond_catalog.issues (
      issue, bond_type, rule_group_id, term_years, sale_start, sale_end, descriptive_name,
      first_year_rate, margin, source_ids, letter_url, letter_number, letter_date, letter_sha256
    ) values (
      p_issue, p_evidence ->> 'bondType', p_evidence ->> 'ruleGroupId', (p_evidence ->> 'termYears')::integer,
      v_start, v_end, p_evidence ->> 'descriptiveName', p_evidence ->> 'firstYearRate', p_evidence ->> 'margin',
      array['mf-list-' || lower(p_issue)], p_evidence ->> 'letterUrl', p_evidence ->> 'letterNumber',
      (p_evidence ->> 'letterDate')::date, p_evidence ->> 'letterSha256'
    ) on conflict (issue) do nothing;

    if found then
      v_outcome := 'published';
    else
      -- A concurrent insert can win the unique-key race. This new statement sees that committed row.
      select * into strict v_existing from bond_catalog.issues where issue = p_issue;
      if (v_existing.bond_type, v_existing.rule_group_id, v_existing.term_years, v_existing.sale_start, v_existing.sale_end)
        is not distinct from (p_evidence ->> 'bondType', p_evidence ->> 'ruleGroupId', (p_evidence ->> 'termYears')::integer, v_start, v_end)
        and (v_existing.seed_version is not null or
          (v_existing.descriptive_name, v_existing.first_year_rate, v_existing.margin)
            is not distinct from (p_evidence ->> 'descriptiveName', p_evidence ->> 'firstYearRate', p_evidence ->> 'margin'))
      then
        v_outcome := 'unchanged';
      else
        v_outcome := 'conflict';
      end if;
    end if;
  elsif p_status = 'review' and p_reason in ('unsupported_terms', 'unexpected_sale_window', 'source_disagreement')
    and p_evidence ->> 'letterSha256' ~ '^[a-f0-9]{64}$'
    and exists (
      select 1 from bond_catalog.issues i where i.issue = p_issue and i.letter_sha256 is not null
        and i.letter_sha256 is distinct from p_evidence ->> 'letterSha256'
    )
  then
    v_outcome := 'conflict';
  end if;

  insert into bond_catalog.import_results (run_id, sale_month, issue, outcome, reason, evidence)
  values (p_run, p_month, p_issue, v_outcome, p_reason, p_evidence);
  return v_outcome;
end;
$$;

create function public.finish_bond_catalog_run(p_run uuid, p_outcome text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with finished as (
    update bond_catalog.import_runs set outcome = p_outcome, finished_at = clock_timestamp()
    where id = p_run and outcome is null and p_outcome in ('completed', 'failed')
    returning id
  )
  select exists (select from finished);
$$;

revoke all on all tables in schema bond_catalog from public, anon, authenticated, service_role,
  asset_ledger_portfolio_job, asset_ledger_catalog_job;
revoke execute on function public.start_bond_catalog_run(text,timestamptz,date),
  public.record_bond_catalog_discovery(uuid,text,text,jsonb),
  public.record_bond_catalog_issue(uuid,date,text,text,text,jsonb),
  public.finish_bond_catalog_run(uuid,text)
  from public, anon, authenticated, service_role, asset_ledger_portfolio_job, asset_ledger_catalog_job;
grant execute on function public.start_bond_catalog_run(text,timestamptz,date),
  public.record_bond_catalog_discovery(uuid,text,text,jsonb),
  public.record_bond_catalog_issue(uuid,date,text,text,text,jsonb),
  public.finish_bond_catalog_run(uuid,text)
  to asset_ledger_catalog_job;
