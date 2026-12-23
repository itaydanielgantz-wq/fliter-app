-- The expected rent of each month, kept per apartment: renewing a lease overwrites its old rent, so a past month can't be
-- worked out from the leases. The dashboard records the month it is opened in; a month that has passed never changes.
-- Adds a table and a function and changes no existing rows. There is nothing to record for the months before it.
create table public.month_rents (
  month date not null check (extract(day from month) = 1), -- the first of the month
  property_id uuid not null references public.properties (id) on delete cascade,
  rent numeric(12, 2) not null check (rent > 0),
  primary key (month, property_id)
);
create index month_rents_property_id_idx on public.month_rents (property_id);

alter table public.month_rents enable row level security;
-- Read only for the app's users: rows are written by record_month_income alone.
revoke all on table public.month_rents from anon, authenticated;
grant select on table public.month_rents to authenticated;
create policy month_rents_app_users_read on public.month_rents
  for select to authenticated
  using ((select public.is_app_user()));

-- Brings this month's rows up to date with the active leases that cover today (the same rule as monthlyIncome in
-- lib/dashboard/portfolio.ts), and returns the total of each of the last 12 months that was recorded.
create function public.record_month_income()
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
    select r.month, sum(r.rent) from public.month_rents r
    where r.month > v_month - interval '12 months'
    group by r.month order by r.month;
end;
$$;
revoke all on function public.record_month_income() from public, anon;
grant execute on function public.record_month_income() to authenticated;
