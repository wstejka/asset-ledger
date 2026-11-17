-- Rates are percentage points, e.g. 6.5 means 6.5%, not 0.065.
-- Valuations and job-owned data are separate future migrations.
create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  bond_type text not null check (bond_type in ('ROS', 'EDO', 'ROD')),
  issue text not null check (issue ~ '^(ROS|EDO|ROD)[0-9]{4}$' and left(issue, 3) = bond_type),
  purchase_date date not null check (purchase_date >= date '2014-11-15'),
  quantity integer not null check (quantity > 0),
  first_year_rate numeric(10,6) not null check (first_year_rate >= 0 and first_year_rate <> 'NaN'::numeric),
  margin numeric(10,6) not null check (margin >= 0 and margin <> 'NaN'::numeric),
  created_at timestamptz not null default now()
);

create index purchases_user_date_idx on public.purchases (user_id, purchase_date);

alter table public.purchases enable row level security;

-- Default schema privileges must not expose this table to anonymous requests.
revoke all on public.purchases from public, anon, authenticated;
grant select, insert, update, delete on public.purchases to authenticated;

create policy purchases_select_own on public.purchases
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy purchases_insert_own on public.purchases
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy purchases_update_own on public.purchases
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy purchases_delete_own on public.purchases
  for delete to authenticated
  using ((select auth.uid()) = user_id);
