-- A third kind of apartment photo: "listing", the photos an apartment was advertised with (for example Tal's
-- Facebook posts). They are not a record of the apartment's state, so they stay apart from handover and moveout.
alter table public.property_photos drop constraint property_photos_kind_check;
alter table public.property_photos add constraint property_photos_kind_check check (kind in ('handover', 'moveout', 'listing'));
