-- Additive foundation for owner accounts and multi-device licensing.
-- Existing licenses remain valid and retain their current single-device limit.
alter table public.pharmacy_licenses
  add column if not exists max_devices integer not null default 1,
  add column if not exists pharmacy_id uuid null references public.pharmacies(id) on delete restrict,
  add column if not exists owner_auth_user_id uuid null references auth.users(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'pharmacy_licenses_max_devices_check'
      and conrelid = 'public.pharmacy_licenses'::regclass
  ) then
    alter table public.pharmacy_licenses
      add constraint pharmacy_licenses_max_devices_check
      check (max_devices between 1 and 20);
  end if;
end $$;

create index if not exists pharmacy_licenses_pharmacy_id_idx
  on public.pharmacy_licenses(pharmacy_id);
create index if not exists pharmacy_licenses_owner_auth_user_id_idx
  on public.pharmacy_licenses(owner_auth_user_id);

create table if not exists public.license_devices (
  id uuid primary key default gen_random_uuid(),
  license_id uuid not null references public.pharmacy_licenses(id) on delete cascade,
  device_id text not null check (length(device_id) between 32 and 128),
  device_name text null,
  platform text null,
  is_active boolean not null default true,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint license_devices_license_device_unique unique (license_id, device_id)
);

create index if not exists license_devices_license_active_idx
  on public.license_devices(license_id, is_active);

alter table public.license_devices enable row level security;
-- Intentionally no anon/authenticated policies. Device registration is performed
-- only by the license-check Edge Function using the server-side service role.
