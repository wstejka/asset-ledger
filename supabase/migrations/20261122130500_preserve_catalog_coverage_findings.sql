-- A transient fetch result must not close a finding that requires attention.
create or replace view bond_catalog.import_coverage with (security_invoker = true) as
select m.sale_month, case
  when m.advertised and count(o.issue) > 0 and count(o.issue) = count(i.issue)
    and count(*) filter (where finding.outcome in ('conflict', 'review')) = 0 then 'complete'
  when m.advertised then 'incomplete'
  when m.sale_month > (select max(sale_month) from bond_catalog.import_runs where mode = 'scheduled') then 'awaiting_offer'
  else 'gap'
end as status,
coalesce(jsonb_agg(jsonb_build_object(
  'issue', o.issue, 'published', i.issue is not null,
  'latestOutcome', attempt.outcome, 'latestReason', attempt.reason,
  'latestDefinitiveOutcome', finding.outcome, 'latestDefinitiveReason', finding.reason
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
) attempt on true
left join lateral (
  select outcome, reason
  from bond_catalog.import_results r
  where (r.sale_month, r.issue) = (o.sale_month, o.issue)
    and r.outcome in ('published', 'unchanged', 'conflict', 'review')
  order by recorded_at desc, run_id desc limit 1
) finding on true
group by m.sale_month, m.advertised;
