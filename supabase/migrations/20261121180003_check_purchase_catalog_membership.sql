-- Audit existing unmatched identities before applying this migration. The
-- triggers apply to new writes and never rewrite or validate existing rows.
create function purchase_internal.require_published_bond_issue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from bond_catalog.issues
    where issue = new.issue and bond_type = new.bond_type
  ) then
    raise exception using errcode = '23514', message = 'purchase_issue_not_in_catalog';
  end if;
  return new;
end;
$$;

revoke all on function purchase_internal.require_published_bond_issue()
  from public, anon, authenticated, service_role, asset_ledger_portfolio_job, asset_ledger_catalog_job;

-- AFTER INSERT allows RPC replays through ON CONFLICT DO NOTHING, including a
-- legacy submission whose original issue was never in the verified catalog.
create trigger purchases_require_published_issue_on_insert
after insert on public.purchases
for each row
execute function purchase_internal.require_published_bond_issue();

create trigger purchases_require_published_issue_on_update
after update of bond_type, issue on public.purchases
for each row
when ((old.bond_type, old.issue) is distinct from (new.bond_type, new.issue))
execute function purchase_internal.require_published_bond_issue();
