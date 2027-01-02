-- An owner who left Fliter (Itay, 2.1.2027): "סיום ניהול" moves the owner's apartments to the archive, and they can come
-- back. Deleting for good is a separate step, only from the archive and only by the admin.
-- An archived apartment's active lease gets a status of its own, so everything that asks for active leases (income,
-- the tenant link, reminders, contract questions) leaves it out. Changes no existing rows.
alter table public.properties add column archived_at timestamptz; -- null: managed

alter table public.leases drop constraint leases_status_check;
alter table public.leases add constraint leases_status_check check (status in ('active', 'ended', 'archived'));

-- Past months' rents of apartments that were deleted for good: only the sum, so the totals of those months don't change.
create table public.month_rents_removed (
  month date primary key check (extract(day from month) = 1),
  rent numeric(12, 2) not null check (rent > 0)
);
alter table public.month_rents_removed enable row level security;
revoke all on table public.month_rents_removed from anon, authenticated;
grant select on table public.month_rents_removed to authenticated;
create policy month_rents_removed_app_users_read on public.month_rents_removed
  for select to authenticated using ((select public.is_app_user()));

-- "Only the admin deletes" holds in the database too: no signed-in user deletes these rows directly (the app never did),
-- and nobody gives themselves another role.
revoke delete on table public.owners, public.properties, public.leases from authenticated;
revoke insert, update, delete on table public.app_users from authenticated;

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.app_users where user_id = (select auth.uid()) and role = 'admin');
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;

-- A screen that was open before the apartment was archived can't start anything new on it.
create function public.refuse_on_archived()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.properties
    where id = new.property_id and archived_at is not null
      -- Moving the data to another database (scripts/move-data.ts) brings the faults from before the archive.
      and (tg_table_name = 'leases' or archived_at <= new.created_at)
  ) then
    raise exception 'the apartment is archived' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger leases_not_on_archived
  before insert or update of status on public.leases
  for each row when (new.status = 'active') execute function public.refuse_on_archived();
create trigger tickets_not_on_archived
  before insert on public.tickets
  for each row execute function public.refuse_on_archived();

-- "סיום ניהול": all the chosen apartments, or none.
create function public.archive_properties(p_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not (select public.is_app_user()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.properties set archived_at = now() where id = any (p_ids) and archived_at is null;
  get diagnostics v_count = row_count;
  if v_count = 0 or v_count <> (select count(distinct i) from unnest(p_ids) as i) then
    raise exception 'apartment not found or already archived' using errcode = 'P0002';
  end if;
  update public.leases set status = 'archived' where property_id = any (p_ids) and status = 'active';
  -- Its place in the posting queue is free for another apartment.
  delete from public.listings where property_id = any (p_ids) and posted_at is null;
end;
$$;

create function public.restore_property(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not (select public.is_app_user()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.properties set archived_at = null where id = p_id and archived_at is not null;
  if not found then
    raise exception 'archived apartment not found' using errcode = 'P0002';
  end if;
  update public.leases set status = 'active' where property_id = p_id and status = 'archived';
end;
$$;

-- Every file of an archived apartment in the private bucket. The server deletes the files first and the rows after:
-- if a file can't be deleted, the rows still say where it is and the step can be tried again.
create function public.archived_property_files(p_id uuid)
returns text[]
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(array_agg(f.path), '{}') from (
    select path from public.property_photos where property_id = p_id
    union select d.path from public.lease_documents d join public.leases l on l.id = d.lease_id where l.property_id = p_id
    union select path from public.contract_drafts where property_id = p_id
    union select tp.path from public.ticket_photos tp join public.tickets t on t.id = tp.ticket_id where t.property_id = p_id
    union select path from public.reels where property_id = p_id
    union select cover_path from public.reels where property_id = p_id
  ) f
  where exists (select 1 from public.properties where id = p_id and archived_at is not null);
$$;

-- "מחיקה לצמיתות": security definer, because signed-in users have no right to delete these rows; the admin is checked here.
create function public.delete_archived_property(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid;
begin
  if not (select public.is_admin()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select owner_id into v_owner_id from public.properties where id = p_id and archived_at is not null for update;
  if not found then
    raise exception 'archived apartment not found' using errcode = 'P0002';
  end if;

  insert into public.month_rents_removed as r (month, rent)
  select month, rent from public.month_rents
  where property_id = p_id and month < date_trunc('month', now() at time zone 'Asia/Jerusalem')::date
  on conflict (month) do update set rent = r.rent + excluded.rent;

  delete from public.tenant_submissions where token in (select token from public.leases where property_id = p_id);
  delete from public.contract_drafts
  where property_id = p_id
     or path in (select d.path from public.lease_documents d join public.leases l on l.id = d.lease_id where l.property_id = p_id);
  delete from public.tickets where property_id = p_id; -- photos and timeline cascade
  delete from public.leases where property_id = p_id; -- tenants, codes, guarantees and documents cascade
  delete from public.properties where id = p_id; -- photos, reel, listing, reminders and month rents cascade
  delete from public.owners o
  where o.id = v_owner_id and not exists (select 1 from public.properties where owner_id = o.id);
end;
$$;

revoke all on function public.refuse_on_archived() from public, anon;
revoke all on function public.archive_properties(uuid[]) from public, anon;
revoke all on function public.restore_property(uuid) from public, anon;
revoke all on function public.archived_property_files(uuid) from public, anon;
revoke all on function public.delete_archived_property(uuid) from public, anon;
grant execute on function public.archive_properties(uuid[]) to authenticated;
grant execute on function public.restore_property(uuid) to authenticated;
grant execute on function public.archived_property_files(uuid) to authenticated;
grant execute on function public.delete_archived_property(uuid) to authenticated;

-- record_month_income, as in 0017, now also counts the sums of the apartments that were deleted.
create or replace function public.record_month_income()
returns table (month date, total numeric)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_today date := (now() at time zone 'Asia/Jerusalem')::date;
  v_month date := date_trunc('month', v_today)::date;
begin
  if not (select public.is_app_user()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('month_rents'));

  delete from public.month_rents r
  where r.month = v_month
    and not exists (
      select 1 from public.leases l
      where l.property_id = r.property_id and l.status = 'active' and l.rent > 0
        and (l.start_date is null or l.start_date <= v_today) and (l.end_date is null or l.end_date >= v_today)
    );
  insert into public.month_rents as r (month, property_id, rent)
  select v_month, l.property_id, sum(l.rent)
  from public.leases l
  where l.status = 'active' and l.rent > 0
    and (l.start_date is null or l.start_date <= v_today) and (l.end_date is null or l.end_date >= v_today)
  group by l.property_id
  on conflict (month, property_id) do update set rent = excluded.rent where r.rent is distinct from excluded.rent;

  return query
    select a.month, sum(a.rent) from (
      select r.month, r.rent from public.month_rents r
      union all
      select d.month, d.rent from public.month_rents_removed d
    ) a
    where a.month > v_month - interval '12 months'
    group by a.month order by a.month;
end;
$$;
