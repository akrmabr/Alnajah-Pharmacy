create table if not exists public.pharmacy_sync_records (
 pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
 table_name text not null check (table_name in ('products','batches','sales','sale_items','purchases','purchase_items','customers','suppliers','payments','expenses','returns','stock_movements','settings','users','audit_logs','stocktakes','stocktake_items')),
 record_id text not null,
 payload jsonb not null,
 updated_at timestamptz not null default now(),
 deleted_at timestamptz null,
 device_id text null,
 primary key (pharmacy_id,table_name,record_id)
);
create index if not exists pharmacy_sync_records_updated_idx on public.pharmacy_sync_records(pharmacy_id,updated_at);
alter table public.pharmacy_sync_records enable row level security;
drop policy if exists pharmacy_sync_records_member_select on public.pharmacy_sync_records;
create policy pharmacy_sync_records_member_select on public.pharmacy_sync_records for select to authenticated using (exists(select 1 from public.pharmacy_members m where m.pharmacy_id=pharmacy_sync_records.pharmacy_id and m.user_id=auth.uid() and m.is_active=true));
drop policy if exists pharmacy_sync_records_member_insert on public.pharmacy_sync_records;
create policy pharmacy_sync_records_member_insert on public.pharmacy_sync_records for insert to authenticated with check (exists(select 1 from public.pharmacy_members m where m.pharmacy_id=pharmacy_sync_records.pharmacy_id and m.user_id=auth.uid() and m.is_active=true));
drop policy if exists pharmacy_sync_records_member_update on public.pharmacy_sync_records;
create policy pharmacy_sync_records_member_update on public.pharmacy_sync_records for update to authenticated using (exists(select 1 from public.pharmacy_members m where m.pharmacy_id=pharmacy_sync_records.pharmacy_id and m.user_id=auth.uid() and m.is_active=true)) with check (exists(select 1 from public.pharmacy_members m where m.pharmacy_id=pharmacy_sync_records.pharmacy_id and m.user_id=auth.uid() and m.is_active=true));
