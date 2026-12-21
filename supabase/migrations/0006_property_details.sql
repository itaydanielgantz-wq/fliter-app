-- Apartment details from the client's apartments sheet ("דירות פליטר"), so the import keeps everything in it.
-- Free text where the sheet is free text (floor "קרקע", balcony "220 גינה", parking "פרטית"), numbers where it is
-- numbers. No ID numbers anywhere: lease_tenants.id_number stays the only such field and the import never fills it.

alter table public.properties
  add column floor text,
  add column size_sqm numeric(8, 2) check (size_sqm > 0),
  add column rooms numeric(3, 1) check (rooms > 0),
  add column has_elevator boolean,
  add column balcony text,
  add column parking text,
  add column has_safe_room boolean,
  add column listing_type text,          -- the sheet's "סוג": השכרה, השכרה (בניהול), מסחרי, מכירה + השכרה
  add column asking_price numeric(12, 2) check (asking_price >= 0), -- asked rent of a vacant apartment, or sale price
  add column notes text,
  add column contract_note text,         -- the sheet's "חוזה": חוזה ✓ / טיוטת חוזה
  add column parking_rental text,        -- a parking space rented to someone else
  add column has_photos boolean;

alter table public.owners
  add column notes text;                 -- extra phones and the contact person beside them

alter table public.leases
  add column option_terms text;          -- the option as written ("שנה נוספת, עד +5%"); option_months keeps the length
