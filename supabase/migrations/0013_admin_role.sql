-- A third staff user: Itay, as admin. Access is by being listed in app_users, so an admin has the same full
-- access as Tal and Li. A role of its own keeps "tal" and "li" to one user each: the data move
-- (lib/transfer/tables.ts) translates user ids between databases by role.
alter table public.app_users drop constraint app_users_role_check;
alter table public.app_users add constraint app_users_role_check check (role in ('tal', 'li', 'admin'));
