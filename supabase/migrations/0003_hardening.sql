-- Hardening after the Stage A review.

-- ---------------------------------------------------------------------------
-- Privileges: the app never truncates, adds triggers or foreign-key references as a signed-in user or as anon.
-- RLS does not cover TRUNCATE, so take it (and TRIGGER, REFERENCES) away from both roles, now and for tables
-- created later.
-- ---------------------------------------------------------------------------

revoke truncate, trigger, references on all tables in schema public from authenticated, anon;
alter default privileges for role postgres in schema public revoke truncate, trigger, references on tables from authenticated, anon;

-- ---------------------------------------------------------------------------
-- claim_tenant_submission: the tenant link's "5 per hour" limit, without a race. Under an advisory lock on the
-- token (held to the end of the transaction), it counts the last hour's submissions and, when under the limit,
-- inserts one and returns its id; at the limit it returns null. Two requests at the same moment can't both
-- pass the count. The server action deletes the row again if a later step fails, so failures use no quota.
-- security invoker and executable by service_role only: the tenant link's server action calls it with the
-- service role; anon and signed-in users can't.
-- ---------------------------------------------------------------------------

create function public.claim_tenant_submission(p_token text, p_limit integer)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('tenant_submission:' || p_token));
  if (
    select count(*) from public.tenant_submissions
    where token = p_token and at > now() - interval '1 hour'
  ) >= p_limit then
    return null;
  end if;
  insert into public.tenant_submissions (token) values (p_token) returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.claim_tenant_submission(text, integer) from public, anon, authenticated;
grant execute on function public.claim_tenant_submission(text, integer) to service_role;

-- ---------------------------------------------------------------------------
-- One storage path belongs to at most one lease document. renew_lease relies on this index instead of a
-- check-then-insert (two quick clicks could both pass the check).
-- ---------------------------------------------------------------------------

create unique index lease_documents_path_key on public.lease_documents (path);

-- renew_lease, as in 0002, with two changes: the path may end in .jpeg (like the app's CONTRACT_PATH), and a
-- path already used by a lease document is caught from the unique index (same error as before: 23505,
-- "document already used"; the raise rolls back the lease update too).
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
      option_notice_date = p_option_notice_date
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

-- ---------------------------------------------------------------------------
-- The private bucket takes only contracts and photos, each at most 20 MB (the app's own limit for contracts).
-- ---------------------------------------------------------------------------

update storage.buckets
set file_size_limit = 20 * 1024 * 1024,
    allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp']
where id = 'private';
