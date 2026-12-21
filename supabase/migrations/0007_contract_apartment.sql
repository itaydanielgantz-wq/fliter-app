-- Every contract belongs to an apartment (Itay, 21.12.2026: "חייב הפניה לדירה, כל דירה יש לה חוזה משלה").
-- Li picks the apartment when she uploads; "אשר ושמור" then saves into that apartment instead of always making a new one.
-- Adds columns and replaces one function. Changes no existing row.

alter table public.contract_drafts
  add column property_id uuid references public.properties (id) on delete set null,
  add column new_property boolean not null default false, -- true: Li said this apartment is not in the list yet
  add constraint contract_drafts_one_apartment check (not (new_property and property_id is not null));
create index contract_drafts_property_id_idx on public.contract_drafts (property_id);

drop function public.save_approved_contract(text, jsonb);

-- save_approved_contract, as in 0001, plus the apartment:
--   p_property_id null  a new apartment, from the form's address (as before)
--   p_property_id set   that apartment. Its address stays as it is; its owner too, if it has one.
--     no active lease                      a new active lease, and the apartment becomes occupied
--     an active lease without a contract   (it came from the apartments sheet) the contract completes that same
--                                          lease: the tenant link, tenants and guarantees already there are kept
--     an active lease with a contract      refused (FL001): one contract per apartment. End or renew it first.
--     the contract starts after that lease ends   refused (FL002): it is a later contract, not this one's.
create function public.save_approved_contract(p_document_path text, p_fields jsonb, p_property_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_draft_id uuid;
  v_owner_id uuid;
  v_owner_name text := nullif(btrim(p_fields ->> 'ownerName'), '');
  v_owner_phone text := nullif(btrim(p_fields ->> 'ownerPhone'), '');
  v_start date := (p_fields ->> 'startDate')::date;
  v_property_id uuid;
  v_property_owner uuid;
  v_lease_id uuid;
  v_lease_end date;
  v_tenant record;
  v_tenant_id uuid;
begin
  if not (select public.is_app_user()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  -- Lock the draft so a double click cannot save the same contract twice.
  select id into v_draft_id
  from public.contract_drafts
  where path = p_document_path and status in ('waiting', 'reading', 'ready', 'failed')
  for update;
  if v_draft_id is null then
    raise exception 'contract draft not found or already handled' using errcode = 'P0002';
  end if;

  if p_property_id is not null then
    -- Lock the apartment too, so two contracts cannot be saved into it at the same moment.
    select id, owner_id into v_property_id, v_property_owner
    from public.properties where id = p_property_id for update;
    if v_property_id is null then
      raise exception 'apartment not found' using errcode = 'P0002';
    end if;
    select id, end_date into v_lease_id, v_lease_end
    from public.leases where property_id = v_property_id and status = 'active'
    order by created_at desc limit 1;
    if v_lease_id is not null then
      if exists (select 1 from public.lease_documents where lease_id = v_lease_id and kind = 'contract') then
        raise exception 'apartment already has a contract' using errcode = 'FL001';
      end if;
      if v_start > v_lease_end then
        raise exception 'the current lease ends before this contract starts' using errcode = 'FL002';
      end if;
    end if;
  elsif nullif(btrim(p_fields ->> 'address'), '') is null or nullif(btrim(p_fields ->> 'city'), '') is null then
    raise exception 'address and city are required' using errcode = '22023';
  end if;

  if v_owner_name is not null and v_property_owner is null then
    -- Same owner = same name, and the phones do not contradict each other.
    select id into v_owner_id
    from public.owners
    where name = v_owner_name and (phone is null or v_owner_phone is null or phone = v_owner_phone)
    order by created_at
    limit 1;
    if v_owner_id is null then
      insert into public.owners (name, phone) values (v_owner_name, v_owner_phone) returning id into v_owner_id;
    elsif v_owner_phone is not null then
      update public.owners set phone = v_owner_phone where id = v_owner_id and phone is null;
    end if;
  end if;

  if v_property_id is null then
    insert into public.properties (address, city, unit, owner_id, status)
    values (
      btrim(p_fields ->> 'address'),
      btrim(p_fields ->> 'city'),
      nullif(btrim(p_fields ->> 'unit'), ''),
      v_owner_id,
      'occupied'
    )
    returning id into v_property_id;
  else
    update public.properties
    set status = 'occupied', owner_id = coalesce(owner_id, v_owner_id)
    where id = v_property_id;
  end if;

  if v_lease_id is null then
    insert into public.leases (
      property_id, start_date, end_date, rent, option_months, option_notice_date, status, token, token_created_at
    )
    values (
      v_property_id,
      v_start,
      (p_fields ->> 'endDate')::date,
      (p_fields ->> 'rent')::numeric,
      (p_fields ->> 'optionMonths')::integer,
      (p_fields ->> 'optionNoticeDate')::date,
      'active',
      encode(extensions.gen_random_bytes(24), 'hex'),
      now()
    )
    returning id into v_lease_id;
  else
    -- What the contract says wins; what it does not say stays as it was.
    update public.leases
    set start_date = coalesce(v_start, start_date),
        end_date = coalesce((p_fields ->> 'endDate')::date, end_date),
        rent = coalesce((p_fields ->> 'rent')::numeric, rent),
        option_months = coalesce((p_fields ->> 'optionMonths')::integer, option_months),
        option_notice_date = coalesce((p_fields ->> 'optionNoticeDate')::date, option_notice_date)
    where id = v_lease_id;
  end if;

  -- A tenant already on the lease (same name) only gets the missing phone / ID; nobody is removed.
  for v_tenant in
    select btrim(t ->> 'name') as name, nullif(btrim(t ->> 'phone'), '') as phone, nullif(btrim(t ->> 'idNumber'), '') as id_number
    from jsonb_array_elements(coalesce(p_fields -> 'tenants', '[]'::jsonb)) as t
    where nullif(btrim(t ->> 'name'), '') is not null
  loop
    select id into v_tenant_id from public.lease_tenants
    where lease_id = v_lease_id and btrim(name) = v_tenant.name limit 1;
    if v_tenant_id is null then
      insert into public.lease_tenants (lease_id, name, phone, id_number)
      values (v_lease_id, v_tenant.name, v_tenant.phone, v_tenant.id_number);
    else
      update public.lease_tenants
      set phone = coalesce(phone, v_tenant.phone), id_number = coalesce(id_number, v_tenant.id_number)
      where id = v_tenant_id;
    end if;
  end loop;

  insert into public.guarantees (lease_id, kind, amount, notes)
  select v_lease_id, g ->> 'kind', (g ->> 'amount')::numeric, nullif(btrim(g ->> 'notes'), '')
  from jsonb_array_elements(coalesce(p_fields -> 'guarantees', '[]'::jsonb)) as g;

  insert into public.lease_documents (lease_id, path, kind) values (v_lease_id, p_document_path, 'contract');

  update public.contract_drafts
  set status = 'approved', error = null, property_id = v_property_id, new_property = false
  where id = v_draft_id;

  return jsonb_build_object('propertyId', v_property_id, 'leaseId', v_lease_id);
end;
$$;

revoke all on function public.save_approved_contract(text, jsonb, uuid) from public, anon;
grant execute on function public.save_approved_contract(text, jsonb, uuid) to authenticated;
