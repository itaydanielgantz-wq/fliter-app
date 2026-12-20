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
