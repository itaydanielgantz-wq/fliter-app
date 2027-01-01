-- The secret in the link that a vendor opens to see a fault's photos (app/f/[token]). It works only while the fault is open.
alter table public.tickets
  add column photo_token text not null unique default encode(extensions.gen_random_bytes(24), 'hex');
