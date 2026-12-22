-- The apartment's own terms (client spec of 20.12.2026): the approval limit is per apartment (default 500, can be
-- changed for each one), and a monthly management fee. Plus one function that saves the apartment form in one go.
-- Adds columns and a function. The only change to existing rows: each apartment gets its owner's current limit.

alter table public.properties
  add column approval_limit numeric(12, 2) not null default 500 check (approval_limit >= 0),
  add column management_fee numeric(12, 2) check (management_fee >= 0); -- ₪ per month; null = not known

update public.properties p
set approval_limit = o.approval_limit
from public.owners o
where o.id = p.owner_id and o.approval_limit <> p.approval_limit;

comment on column public.owners.approval_limit is 'Not used since 0008: the limit is on the apartment (properties.approval_limit).';

-- save_apartment: the "עריכת דירה" / "דירה חדשה" form, already validated on the server (lib/properties/form.ts).
--   p_property_id null  a new, vacant apartment
--   p_property_id set   that apartment
-- The owner is one from the list (ownerId), a new one (ownerName, ownerPhone), or none.
-- `rent` is written to the active lease; with no active lease it is the asking price. The other one stays as it was.
-- security invoker: it runs as the caller, so RLS still applies to every write.
create function public.save_apartment(p_property_id uuid, p_fields jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := p_property_id;
  v_owner_id uuid := (p_fields ->> 'ownerId')::uuid;
  v_owner_name text := nullif(btrim(p_fields ->> 'ownerName'), '');
  v_rent numeric := (p_fields ->> 'rent')::numeric;
  v_lease_id uuid;
begin
  if not (select public.is_app_user()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if v_owner_id is null and v_owner_name is not null then
    insert into public.owners (name, phone)
    values (v_owner_name, nullif(btrim(p_fields ->> 'ownerPhone'), ''))
    returning id into v_owner_id;
  end if;

  if v_id is null then
    insert into public.properties (address, city, status)
    values (btrim(p_fields ->> 'address'), btrim(p_fields ->> 'city'), 'vacant')
    returning id into v_id;
  else
    perform 1 from public.properties where id = v_id for update;
    if not found then
      raise exception 'apartment not found' using errcode = 'P0002';
    end if;
  end if;

  update public.properties
  set address = btrim(p_fields ->> 'address'),
      city = btrim(p_fields ->> 'city'),
      unit = nullif(btrim(p_fields ->> 'unit'), ''),
      owner_id = v_owner_id,
      approval_limit = (p_fields ->> 'approvalLimit')::numeric,
      management_fee = (p_fields ->> 'managementFee')::numeric,
      bedek_start = (p_fields ->> 'bedekStart')::date,
      bedek_end = (p_fields ->> 'bedekEnd')::date,
      bedek_contractor_name = nullif(btrim(p_fields ->> 'bedekContractorName'), ''),
      bedek_contractor_phone = nullif(btrim(p_fields ->> 'bedekContractorPhone'), '')
  where id = v_id;

  select id into v_lease_id from public.leases
  where property_id = v_id and status = 'active'
  order by created_at desc limit 1;
  if v_lease_id is not null then
    update public.leases set rent = v_rent where id = v_lease_id;
  else
    update public.properties set asking_price = v_rent where id = v_id;
  end if;

  return v_id;
end;
$$;

revoke all on function public.save_apartment(uuid, jsonb) from public, anon;
grant execute on function public.save_apartment(uuid, jsonb) to authenticated;
