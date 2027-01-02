-- Itay's check of the whole system (2.1.2027): the management fee can be a percent of the rent, the guarantees can be
-- edited with the apartment, and there is a yearly income target. Adds a column and a table and replaces save_apartment.
-- No existing row changes.

alter table public.properties
  add column management_percent numeric(5, 2) check (management_percent between 0 and 100); -- % of the rent; null = a fixed fee, or not known

create table public.yearly_targets (
  year integer primary key check (year between 2020 and 2100),
  rent numeric(14, 2) not null check (rent > 0), -- expected rent of the whole year
  updated_at timestamptz not null default now(),
  updated_by uuid references public.app_users (user_id)
);
alter table public.yearly_targets enable row level security;
revoke all on table public.yearly_targets from anon;
create policy yearly_targets_app_users_only on public.yearly_targets
  for all to authenticated
  using ((select public.is_app_user()))
  with check ((select public.is_app_user()));

-- save_apartment, as in 0016, now also keeps the percent and the guarantees of the active lease.
-- `guarantees` is the full list as the form shows it: one with an id is updated, one without is added, and one that is
-- not in the list is removed. `returned` is not touched here (it belongs to the move-out list). Without a list, or
-- without an active lease, the guarantees stay as they were.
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
  v_guarantees jsonb := p_fields -> 'guarantees';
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
      management_percent = (p_fields ->> 'managementPercent')::numeric,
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

    if jsonb_typeof(v_guarantees) = 'array' then
      delete from public.guarantees g
      where g.lease_id = v_lease_id
        and not exists (select 1 from jsonb_array_elements(v_guarantees) x where (x ->> 'id')::uuid = g.id);
      update public.guarantees g
      set kind = x ->> 'kind', amount = (x ->> 'amount')::numeric, notes = nullif(btrim(x ->> 'notes'), '')
      from jsonb_array_elements(v_guarantees) x
      where g.lease_id = v_lease_id and g.id = (x ->> 'id')::uuid;
      insert into public.guarantees (lease_id, kind, amount, notes)
      select v_lease_id, x ->> 'kind', (x ->> 'amount')::numeric, nullif(btrim(x ->> 'notes'), '')
      from jsonb_array_elements(v_guarantees) x
      where x ->> 'id' is null;
    end if;
  else
    update public.properties
    set asking_price = v_rent,
        vacant_since = case when p_fields ? 'vacantSince' then (p_fields ->> 'vacantSince')::date else vacant_since end
    where id = v_id;
  end if;

  return v_id;
end;
$$;
