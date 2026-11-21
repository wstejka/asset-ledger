-- Apply once to preview via npm run lock:preview-release -- bootstrap.
do $bootstrap$
begin
  create schema if not exists asset_ledger_preview_ops;
  revoke all on schema asset_ledger_preview_ops from public, anon, authenticated, service_role, authenticator;

  create table if not exists asset_ledger_preview_ops.release_lock (
    slot boolean primary key default true check (slot),
    holder uuid not null,
    sha text not null check (sha ~ '^[a-f0-9]{40}$'),
    acquired_at timestamptz not null default clock_timestamp()
  );

  revoke all on table asset_ledger_preview_ops.release_lock from public, anon, authenticated, service_role, authenticator;
  alter table asset_ledger_preview_ops.release_lock enable row level security;
end;
$bootstrap$;
