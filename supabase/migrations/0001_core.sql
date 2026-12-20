-- Fliter Stage A: core schema, row-level security and the private storage bucket.
-- Only two users (Tal and Li, listed in app_users) may read or write anything.
-- The tenant page never talks to the database as anon: it goes through server actions with the service role.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.app_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null
);

create table public.owners (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  approval_limit numeric(12, 2) not null default 500 check (approval_limit >= 0),
  created_at timestamptz not null default now()
);

create table public.properties (
  id uuid primary key default gen_random_uuid(),
  address text not null,
  city text not null,
  unit text,
  owner_id uuid references public.owners (id) on delete restrict,
  status text not null default 'vacant' check (status in ('occupied', 'vacant')),
  bedek_start date,
  bedek_end date,
  bedek_contractor_name text,
  bedek_contractor_phone text,
  created_at timestamptz not null default now(),
  constraint properties_bedek_range check (bedek_start is null or bedek_end is null or bedek_start <= bedek_end)
);

create table public.leases (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete restrict,
  start_date date,
  end_date date,
  rent numeric(12, 2) check (rent >= 0),
  option_months integer check (option_months >= 0),
  option_notice_date date,
  status text not null default 'active' check (status in ('active', 'ended')),
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  token_created_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint leases_date_range check (start_date is null or end_date is null or start_date <= end_date)
);

create table public.lease_tenants (
  id uuid primary key default gen_random_uuid(),
  lease_id uuid not null references public.leases (id) on delete cascade,
  name text not null,
  phone text,
  id_number text
);

create table public.guarantees (
  id uuid primary key default gen_random_uuid(),
  lease_id uuid not null references public.leases (id) on delete cascade,
  kind text not null check (kind in ('cheque', 'bank', 'promissory', 'deposit', 'other')),
  amount numeric(12, 2) check (amount >= 0),
  notes text,
  returned boolean not null default false
);

create table public.lease_documents (
  id uuid primary key default gen_random_uuid(),
  lease_id uuid not null references public.leases (id) on delete cascade,
  path text not null,
  kind text not null check (kind in ('contract', 'addendum')),
  uploaded_at timestamptz not null default now()
);

create table public.property_photos (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  path text not null,
  kind text not null check (kind in ('handover', 'moveout')),
  taken_at timestamptz not null default now()
);

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  trades text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete restrict,
  lease_id uuid references public.leases (id) on delete set null,
  category text not null,
  description text,
  status text not null default 'new' check (status in ('new', 'with_vendor', 'scheduled', 'closed')),
  vendor_id uuid references public.vendors (id) on delete set null,
  estimated_cost numeric(12, 2) check (estimated_cost >= 0),
  owner_approved_at timestamptz,
  owner_approval_note text,
  scheduled_at timestamptz,
  vendor_cost numeric(12, 2) check (vendor_cost >= 0),
  payer text check (payer in ('owner', 'tenant', 'fliter')),
  owner_charge numeric(12, 2) check (owner_charge >= 0),
  opened_by text not null check (opened_by in ('tenant', 'staff')),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);

create table public.ticket_photos (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  path text not null
);

create table public.ticket_events (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  kind text not null,
  text text,
  at timestamptz not null default now(),
  by_user uuid references auth.users (id) on delete set null -- null = the tenant or the system
);

-- One row per tenant-link submission, for the "more than 5 in an hour" limit.
create table public.tenant_submissions (
  id uuid primary key default gen_random_uuid(),
  token text not null,
  at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes (foreign keys and lookups). leases.token already has its unique index.
-- ---------------------------------------------------------------------------

create index properties_owner_id_idx on public.properties (owner_id);
create index leases_property_id_idx on public.leases (property_id);
create index lease_tenants_lease_id_idx on public.lease_tenants (lease_id);
create index guarantees_lease_id_idx on public.guarantees (lease_id);
create index lease_documents_lease_id_idx on public.lease_documents (lease_id);
create index property_photos_property_id_idx on public.property_photos (property_id);
create index tickets_property_id_idx on public.tickets (property_id);
create index tickets_lease_id_idx on public.tickets (lease_id);
create index tickets_vendor_id_idx on public.tickets (vendor_id);
create index tickets_status_idx on public.tickets (status);
create index ticket_photos_ticket_id_idx on public.ticket_photos (ticket_id);
create index ticket_events_ticket_id_idx on public.ticket_events (ticket_id);
create index ticket_events_by_user_idx on public.ticket_events (by_user);
create index tenant_submissions_token_at_idx on public.tenant_submissions (token, at);

-- ---------------------------------------------------------------------------
-- Access: is_app_user() and row-level security
-- ---------------------------------------------------------------------------

-- security definer so it can read app_users regardless of the caller's RLS; fixed, empty search_path.
create function public.is_app_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.app_users where user_id = (select auth.uid()));
$$;

revoke all on function public.is_app_user() from public, anon;
grant execute on function public.is_app_user() to authenticated, service_role;

do $$
declare
  t text;
begin
  foreach t in array array[
    'app_users', 'owners', 'properties', 'leases', 'lease_tenants', 'guarantees', 'lease_documents',
    'property_photos', 'vendors', 'tickets', 'ticket_photos', 'ticket_events', 'tenant_submissions'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    -- anon gets nothing at all: no grants and no policies.
    execute format('revoke all on table public.%I from anon', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using ((select public.is_app_user())) with check ((select public.is_app_user()))',
      t || '_app_users_only', t
    );
  end loop;
end;
$$;

-- Tables created later in public do not reach anon by default either.
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke execute on functions from anon;

-- ---------------------------------------------------------------------------
-- Storage: the private bucket (contracts, ID copies, photos). Opened only through signed URLs.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('private', 'private', false)
on conflict (id) do update set public = false;

create policy private_bucket_app_users_only on storage.objects
  for all
  to authenticated
  using (bucket_id = 'private' and (select public.is_app_user()))
  with check (bucket_id = 'private' and (select public.is_app_user()));
