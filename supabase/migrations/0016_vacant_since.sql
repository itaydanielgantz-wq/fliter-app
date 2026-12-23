-- "פנויה מאז": the day a vacant apartment became empty, for the days it stands empty on the dashboard.
-- Adds a column (null = nobody said yet) and changes no rows. Tal or Li fills it in for the apartments that are empty now;
-- from here on it is today's date when a lease is ended in the app, and it clears when the apartment is rented.
alter table public.properties add column vacant_since date;

create function public.set_vacant_since()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'occupied' then
    new.vacant_since := null;
  elsif old.status = 'occupied' and new.vacant_since is not distinct from old.vacant_since then
    new.vacant_since := (now() at time zone 'Asia/Jerusalem')::date;
  end if;
  return new;
end;
$$;

create trigger properties_vacant_since
  before update of status on public.properties
  for each row execute function public.set_vacant_since();

-- save_apartment, as in 0008, now also keeps the form's "פנויה מאז" of an apartment without an active lease.
-- A form that doesn't send it leaves the date as it was.
create or replace function public.save_apartment(p_property_id uuid, p_fields jsonb)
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
    update public.properties
    set asking_price = v_rent,
        vacant_since = case when p_fields ? 'vacantSince' then (p_fields ->> 'vacantSince')::date else vacant_since end
    where id = v_id;
  end if;

  return v_id;
end;
$$;
