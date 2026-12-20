-- Hardening after the Stage A review.

-- ---------------------------------------------------------------------------
-- Privileges: the app never truncates, adds triggers or foreign-key references as a signed-in user or as anon.
-- RLS does not cover TRUNCATE, so take it (and TRIGGER, REFERENCES) away from both roles, now and for tables
-- created later.
-- ---------------------------------------------------------------------------

revoke truncate, trigger, references on all tables in schema public from authenticated, anon;
alter default privileges for role postgres in schema public revoke truncate, trigger, references on tables from authenticated, anon;
