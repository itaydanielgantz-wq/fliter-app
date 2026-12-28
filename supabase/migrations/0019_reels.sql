-- The automatic reel (Itay, 27.12.2026), moved here from the separate posting app: a short video made from an
-- apartment's advertising photos. Adds one table and lets the private bucket hold MP4 files. Changes no existing rows.

-- One reel per apartment. made_from is what the reel shows (rent, rooms, area, photos): when it no longer matches the
-- apartment's card, the reel is old and is not given to Muse.
create table public.reels (
  property_id uuid primary key references public.properties (id) on delete cascade,
  path text not null,
  cover_path text not null,
  made_from text not null,
  created_at timestamptz not null default now()
);

alter table public.reels enable row level security;
revoke all on table public.reels from anon;
create policy reels_app_users_only on public.reels for all to authenticated
  using ((select public.is_app_user())) with check ((select public.is_app_user()));

update storage.buckets
set allowed_mime_types = array_append(allowed_mime_types, 'video/mp4')
where id = 'private' and not ('video/mp4' = any (allowed_mime_types));
