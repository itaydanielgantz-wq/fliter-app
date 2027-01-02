-- The clause of the contract behind a saved detail (Itay, 2.1.2027): an answer from the database also shows where the
-- contract says it. The contract is opened once per detail, and what was found is kept here for the next time.
-- Copies of what is in the files, without ID numbers: rows can be deleted at any time and are found again.
-- Changes no existing rows.
create table public.lease_clauses (
  lease_id uuid not null references public.leases (id) on delete cascade,
  topic text not null,          -- lib/contracts/clauses.ts CLAUSE_TOPICS
  docs_key text not null,       -- the lease's files when it was searched; another file means searching again
  summary text,                 -- null: searched and not found
  citations jsonb not null default '[]'::jsonb, -- [{docId, page, quote}]
  found_at timestamptz not null default now(),
  primary key (lease_id, topic)
);

alter table public.lease_clauses enable row level security;
revoke all on table public.lease_clauses from anon, authenticated;
grant select, insert, update, delete on table public.lease_clauses to authenticated, service_role;
create policy lease_clauses_app_users_only on public.lease_clauses for all to authenticated
  using ((select public.is_app_user())) with check ((select public.is_app_user()));
