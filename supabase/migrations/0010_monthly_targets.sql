-- Client spec of 20.12.2026: Tal's morning screen shows the month's target against what the system knows.
-- One row per month, entered by hand. An empty amount means no target for that line. Adds a table, changes no rows.

create table public.monthly_targets (
  month date primary key check (extract(day from month) = 1), -- the first of the month
  rent numeric(12, 2) check (rent >= 0),             -- expected rent
  management numeric(12, 2) check (management >= 0), -- management fees
  commission numeric(12, 2) check (commission >= 0), -- vendor commissions from closed faults
  updated_at timestamptz not null default now(),
  updated_by uuid references public.app_users (user_id)
);

alter table public.monthly_targets enable row level security;
revoke all on table public.monthly_targets from anon;
create policy monthly_targets_app_users_only on public.monthly_targets
  for all to authenticated
  using ((select public.is_app_user()))
  with check ((select public.is_app_user()));
