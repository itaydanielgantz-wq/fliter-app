-- From an empty apartment to a post (Itay, 27.12.2026): a vacated apartment gives Tal a task to photograph it, the
-- apartment then waits in a posting queue, and Tal's Muse opens one fixed link that shows what to post today.
-- Adds three tables and three triggers. Changes no existing rows.

-- One row per apartment that has a time to be posted. A null body means: the text is written from the apartment's card.
create table public.listings (
  property_id uuid primary key references public.properties (id) on delete cascade,
  body text check (char_length(btrim(body)) between 1 and 4000),
  publish_on date not null,
  publish_at time not null,
  posted_at timestamptz,
  created_at timestamptz not null default now()
);

-- The company's own posts (lib/promotion/posts.ts): only an approved one is shown to Muse.
create table public.promotion_approvals (
  post_key text primary key,
  publish_on date not null,
  approved_at timestamptz not null default now(),
  posted_at timestamptz
);

-- The secret in the link that Muse opens. One row; a new token closes the old link.
create table public.posting_link (
  id boolean primary key default true check (id),
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex')
);
insert into public.posting_link default values;

alter table public.listings enable row level security;
alter table public.promotion_approvals enable row level security;
alter table public.posting_link enable row level security;
revoke all on table public.listings, public.promotion_approvals, public.posting_link from anon;
create policy listings_app_users_only on public.listings for all to authenticated
  using ((select public.is_app_user())) with check ((select public.is_app_user()));
create policy promotion_approvals_app_users_only on public.promotion_approvals for all to authenticated
  using ((select public.is_app_user())) with check ((select public.is_app_user()));
create policy posting_link_app_users_only on public.posting_link for all to authenticated
  using ((select public.is_app_user())) with check ((select public.is_app_user()));

-- Which reminder is the photo task, so uploading the photos can close it.
alter table public.reminders add column listing_photos boolean not null default false;

create function public.on_property_status_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_due date := (now() at time zone 'Asia/Jerusalem')::date + 1;
begin
  if new.status = 'occupied' and old.status <> 'occupied' then
    delete from public.listings where property_id = new.id;
    delete from public.reminders where property_id = new.id and listing_photos and done_at is null;
  elsif new.status = 'vacant' and old.status = 'occupied' then
    if extract(dow from v_due) = 6 then -- Saturday
      v_due := v_due + 1;
    end if;
    insert into public.reminders (text, due_date, property_id, assignee, listing_photos)
    values ('לצלם את הדירה לפרסום', v_due, new.id, 'tal', true);
  end if;
  return new;
end;
$$;
create trigger properties_listing_steps
  after update of status on public.properties
  for each row execute function public.on_property_status_change();

create function public.on_listing_photo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.reminders set done_at = now()
  where property_id = new.property_id and listing_photos and done_at is null;
  return new;
end;
$$;
create trigger property_photos_close_task
  after insert on public.property_photos
  for each row when (new.kind = 'listing') execute function public.on_listing_photo();
