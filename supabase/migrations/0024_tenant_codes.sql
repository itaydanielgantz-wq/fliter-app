-- The permanent code a tenant chooses on the first entry to the tenant link (Itay, 2.1.2027). From then on the link asks
-- for the phone number and then for this code. Changes no existing rows.
-- One code per phone number on a lease: a tenant whose number is replaced chooses a new one.
create table public.tenant_codes (
  lease_id uuid not null references public.leases (id) on delete cascade,
  phone_key text not null, -- lib/tenant/phone.ts phoneKey()
  code_hash text not null, -- lib/tenant/code-hash.ts; the code itself is never stored
  created_at timestamptz not null default now(),
  primary key (lease_id, phone_key)
);

alter table public.tenant_codes enable row level security;
revoke all on table public.tenant_codes from anon, authenticated;
-- Tal and Li see who has a code and can reset it ("איפוס קוד"). They can't read the hash or write a code.
grant select (lease_id, phone_key, created_at), delete on table public.tenant_codes to authenticated;
create policy tenant_codes_app_users_read on public.tenant_codes for select to authenticated
  using ((select public.is_app_user()));
create policy tenant_codes_app_users_reset on public.tenant_codes for delete to authenticated
  using ((select public.is_app_user()));
grant select, insert, update, delete on table public.tenant_codes to service_role;
