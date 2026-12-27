-- The photo an apartment is shown with on its card in the list (Itay, 27.12.2026). At most one per apartment; without
-- one, the app picks by itself (lib/properties/cover.ts). Changes no existing rows. 0019 belongs to the reel.
alter table public.property_photos add column is_cover boolean not null default false;
create unique index property_photos_one_cover on public.property_photos (property_id) where is_cover;
