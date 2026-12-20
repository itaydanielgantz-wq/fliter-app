-- End of contract (Task 10): renewal ("ממשיכים") and move-out ("עוזבים").
-- Both run as the caller (security invoker), so RLS still applies to every write, and each is one transaction.

-- renew_lease: Li's "אשר ושמור" on a renewal. Updates the active lease's dates, rent and option, and adds the
-- uploaded addendum / new contract as a document. Existing documents and the tenant token are left as they are.
-- The caller passes the final values (the server action already merged empty fields with the current ones).
create function public.renew_lease(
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
  if p_document_path is null or p_document_path !~ '^contracts/[0-9a-f-]{36}\.(pdf|jpg|png)$' then
    raise exception 'bad document path' using errcode = '22023';
  end if;
  if exists (select 1 from public.lease_documents where path = p_document_path)
     or exists (select 1 from public.contract_drafts where path = p_document_path) then
    raise exception 'document already used' using errcode = '23505';
  end if;

  update public.leases
  set start_date = p_start_date,
      end_date = p_end_date,
      rent = p_rent,
      option_months = p_option_months,
      option_notice_date = p_option_notice_date
  where id = p_lease_id and status = 'active'
  returning property_id into v_property_id;
  if v_property_id is null then
    raise exception 'active lease not found' using errcode = 'P0002';
  end if;

  insert into public.lease_documents (lease_id, path, kind) values (p_lease_id, p_document_path, 'addendum');
  return v_property_id;
end;
$$;

revoke all on function public.renew_lease(uuid, text, date, date, numeric, integer, date) from public, anon;
grant execute on function public.renew_lease(uuid, text, date, date, numeric, integer, date) to authenticated;

-- end_lease: "סיים חוזה". Refuses while any guarantee is not returned (the server action also requires
-- "תשלומים נסגרו"). Sets the lease to ended (its tenant link stops working) and the property to vacant
-- when it has no other active lease.
create function public.end_lease(p_lease_id uuid)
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

  select property_id into v_property_id
  from public.leases
  where id = p_lease_id and status = 'active'
  for update;
  if v_property_id is null then
    raise exception 'active lease not found' using errcode = 'P0002';
  end if;

  if exists (select 1 from public.guarantees where lease_id = p_lease_id and not returned) then
    raise exception 'guarantees not returned' using errcode = '23514';
  end if;

  update public.leases set status = 'ended' where id = p_lease_id;
  update public.properties
  set status = 'vacant'
  where id = v_property_id
    and not exists (select 1 from public.leases where property_id = v_property_id and status = 'active');
  return v_property_id;
end;
$$;

revoke all on function public.end_lease(uuid) from public, anon;
grant execute on function public.end_lease(uuid) to authenticated;
