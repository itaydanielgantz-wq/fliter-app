-- Contract intake fixes (Itay, 1.1.2027). Replaces one function, adds one. Changes no existing row.
--   1. save_approved_contract, as in 0007, also saves the builder's warranty (bedek) written in the contract into the
--      apartment, and no longer takes tenants' ID numbers.
--   2. save_contract_addendum: a file uploaded for an apartment that already has a contract is its addendum.

create or replace function public.save_approved_contract(p_document_path text, p_fields jsonb, p_property_id uuid)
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

  -- The builder's warranty, when the contract writes it: what it says wins; what it does not say stays as it was.
  update public.properties
  set bedek_start = coalesce((p_fields ->> 'bedekStart')::date, bedek_start),
      bedek_end = coalesce((p_fields ->> 'bedekEnd')::date, bedek_end),
      bedek_contractor_name = coalesce(nullif(btrim(p_fields ->> 'bedekContractorName'), ''), bedek_contractor_name),
      bedek_contractor_phone = coalesce(nullif(btrim(p_fields ->> 'bedekContractorPhone'), ''), bedek_contractor_phone)
  where id = v_property_id;

  -- A tenant already on the lease (same name) only gets the missing phone; nobody is removed.
  for v_tenant in
    select btrim(t ->> 'name') as name, nullif(btrim(t ->> 'phone'), '') as phone
    from jsonb_array_elements(coalesce(p_fields -> 'tenants', '[]'::jsonb)) as t
    where nullif(btrim(t ->> 'name'), '') is not null
  loop
    select id into v_tenant_id from public.lease_tenants
    where lease_id = v_lease_id and btrim(name) = v_tenant.name limit 1;
    if v_tenant_id is null then
      insert into public.lease_tenants (lease_id, name, phone)
      values (v_lease_id, v_tenant.name, v_tenant.phone);
    else
      update public.lease_tenants
      set phone = coalesce(phone, v_tenant.phone)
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

-- "אשר ושמור" on an addendum: updates the apartment's active lease, as renew_lease does, and keeps the file beside the
-- contract. What the addendum says wins; an empty field stays as it was. Tenants, guarantees and the tenant link stay.
--   no active lease with a contract   refused (FL003): then the file is the contract itself, not an addendum
-- security invoker: it runs as the caller, so RLS still applies to every write.
create function public.save_contract_addendum(p_document_path text, p_fields jsonb, p_property_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_draft_id uuid;
  v_lease_id uuid;
  v_end date := (p_fields ->> 'endDate')::date;
begin
  if not (select public.is_app_user()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  -- Lock the draft so a double click cannot save the same file twice.
  select id into v_draft_id
  from public.contract_drafts
  where path = p_document_path and status in ('waiting', 'reading', 'ready', 'failed')
  for update;
  if v_draft_id is null then
    raise exception 'contract draft not found or already handled' using errcode = 'P0002';
  end if;

  perform 1 from public.properties where id = p_property_id for update;
  select l.id into v_lease_id
  from public.leases l
  where l.property_id = p_property_id and l.status = 'active'
    and exists (select 1 from public.lease_documents d where d.lease_id = l.id and d.kind = 'contract')
  order by l.created_at desc limit 1;
  if v_lease_id is null then
    raise exception 'no active contract to add to' using errcode = 'FL003';
  end if;

  update public.leases
  set renewal_status = case when v_end is distinct from end_date and v_end is not null then null else renewal_status end,
      renewal_status_at = case when v_end is distinct from end_date and v_end is not null then null else renewal_status_at end,
      start_date = coalesce((p_fields ->> 'startDate')::date, start_date),
      end_date = coalesce(v_end, end_date),
      rent = coalesce((p_fields ->> 'rent')::numeric, rent),
      option_months = coalesce((p_fields ->> 'optionMonths')::integer, option_months),
      option_notice_date = coalesce((p_fields ->> 'optionNoticeDate')::date, option_notice_date)
  where id = v_lease_id;

  update public.properties
  set bedek_start = coalesce((p_fields ->> 'bedekStart')::date, bedek_start),
      bedek_end = coalesce((p_fields ->> 'bedekEnd')::date, bedek_end),
      bedek_contractor_name = coalesce(nullif(btrim(p_fields ->> 'bedekContractorName'), ''), bedek_contractor_name),
      bedek_contractor_phone = coalesce(nullif(btrim(p_fields ->> 'bedekContractorPhone'), ''), bedek_contractor_phone)
  where id = p_property_id;

  insert into public.lease_documents (lease_id, path, kind) values (v_lease_id, p_document_path, 'addendum');

  update public.contract_drafts
  set status = 'approved', error = null, property_id = p_property_id, new_property = false
  where id = v_draft_id;

  return jsonb_build_object('propertyId', p_property_id, 'leaseId', v_lease_id);
end;
$$;

revoke all on function public.save_contract_addendum(text, jsonb, uuid) from public, anon;
grant execute on function public.save_contract_addendum(text, jsonb, uuid) to authenticated;
