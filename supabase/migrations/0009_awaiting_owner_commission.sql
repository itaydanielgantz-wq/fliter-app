-- Client spec of 20.12.2026: a fault over the apartment's approval limit waits for the owner as a real status,
-- Tal and Li get different alerts, and the vendor's commission is recorded when a fault is closed.
-- Adds columns and a status. Existing rows: open faults over the limit without an approval start waiting,
-- and Tal's role is set. Nothing is removed.

alter table public.tickets drop constraint tickets_status_check;
alter table public.tickets
  add constraint tickets_status_check check (status in ('new', 'awaiting_owner', 'with_vendor', 'scheduled', 'closed')),
  add column commission numeric(12, 2) check (commission >= 0); -- ₪ the vendor pays Fliter for this fault

alter table public.vendors
  add column commission_percent numeric(5, 2) check (commission_percent between 0 and 100); -- the usual one; null = not known

update public.tickets t
set status = 'awaiting_owner'
from public.properties p
where p.id = t.property_id and t.status <> 'closed' and t.owner_approved_at is null and t.estimated_cost > p.approval_limit;

-- Who sees which alerts and which morning screen. Both keep the same rights everywhere.
alter table public.app_users
  add column role text not null default 'li' check (role in ('tal', 'li'));
update public.app_users set role = 'tal' where btrim(name) = 'טל';
