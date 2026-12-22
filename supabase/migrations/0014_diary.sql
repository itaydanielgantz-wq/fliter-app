-- "לטפל היום" on the dashboard is also the diary of Tal and Li (Itay, 22.12.2026): tasks, meetings and conferences they
-- write for themselves. A reminder said by voice is a task with a date, so the diary is the same table with more fields.
alter table public.reminders
  alter column due_date drop not null, -- a task may have no date
  add column kind text not null default 'task' check (kind in ('task', 'meeting', 'conference')),
  add column due_time time,
  add column assignee text check (assignee in ('tal', 'li')), -- null: both of them
  add constraint reminders_time_needs_date check (due_time is null or due_date is not null),
  add constraint reminders_event_needs_date check (kind = 'task' or due_date is not null);
