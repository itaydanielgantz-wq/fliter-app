-- Lease renewal at 90/60 days (Stage A, approved by Itay 21.12.2026).
-- Li sends the tenant a drafted WhatsApp message (wa.me, nothing is sent by the app) and records where the
-- renewal stands. null = nobody asked the tenant yet.
--   asked        the message to the tenant was opened in WhatsApp
--   renewing     the tenant wants to renew
--   not_renewing the tenant is leaving: the apartment will look for a new tenant
--   signed       the renewal is signed: Li enters the new dates in "סיום חוזה / חידוש"
-- The tenant link never reads these columns (app/t/[token]/lease.ts selects its own columns).

alter table public.leases
  add column renewal_status text check (renewal_status in ('asked', 'renewing', 'not_renewing', 'signed')),
  add column renewal_status_at timestamptz;

-- renew_lease, as in 0003, now also clears the renewal status: the next lease period starts from scratch.
create or replace function public.renew_lease(
  p_lease_id uuid,
  p_document_path text,
  p_start_date date,
  p_end_date date,
  p_rent numeric,
  p_option_months integer,
  p_option_notice_date date
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_property_id uuid;
begin
  if not (select public.is_app_user()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_document_path is null or p_document_path !~ '^contracts/[0-9a-f-]{36}\.(pdf|jpg|jpeg|png)$' then
    raise exception 'bad document path' using errcode = '22023';
  end if;
  -- A contract draft's file is not a renewal file (different table, so the index can't say it).
  if exists (select 1 from public.contract_drafts where path = p_document_path) then
    raise exception 'document already used' using errcode = '23505';
  end if;

  update public.leases
  set start_date = p_start_date,
      end_date = p_end_date,
      rent = p_rent,
      option_months = p_option_months,
      option_notice_date = p_option_notice_date,
      renewal_status = null,
      renewal_status_at = null
  where id = p_lease_id and status = 'active'
  returning property_id into v_property_id;
  if v_property_id is null then
    raise exception 'active lease not found' using errcode = 'P0002';
  end if;

  begin
    insert into public.lease_documents (lease_id, path, kind) values (p_lease_id, p_document_path, 'addendum');
  exception when unique_violation then
    raise exception 'document already used' using errcode = '23505';
  end;
  return v_property_id;
end;
$$;

revoke all on function public.renew_lease(uuid, text, date, date, numeric, integer, date) from public, anon;
grant execute on function public.renew_lease(uuid, text, date, date, numeric, integer, date) to authenticated;
