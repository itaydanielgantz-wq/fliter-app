-- Client spec of 20.12.2026: a reminder Tal or Li sets by voice (or by typing). Both see it on their morning screen.
-- Adds a table, changes no rows.

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  text text not null check (char_length(btrim(text)) between 1 and 300),
  due_date date not null,
  property_id uuid references public.properties (id) on delete cascade, -- null: not about one apartment
  created_by uuid references public.app_users (user_id),
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index reminders_open_idx on public.reminders (due_date) where done_at is null;
create index reminders_property_idx on public.reminders (property_id);

alter table public.reminders enable row level security;
revoke all on table public.reminders from anon;
create policy reminders_app_users_only on public.reminders
  for all to authenticated
  using ((select public.is_app_user()))
  with check ((select public.is_app_user()));
