-- Fliter Stage A: fake seed data for local development and tests.
-- Ids, emails, passwords and tokens are mirrored in tests/fixtures/seed.ts: keep them in step.
-- All dates are relative to current_date so the seed stays valid on any day.
-- Names and phone numbers are invented.

-- current_date is the day in Israel, like the app's "today". In UTC the seed was a day behind between midnight and 02:00.
set time zone 'Asia/Jerusalem';

-- ---------------------------------------------------------------------------
-- Auth users: Tal, Li and the admin Itay (app users) and a stranger (signed in, NOT an app user).
-- Passwords are for tests only; the username is the part before the @ (lib/username.ts).
-- ---------------------------------------------------------------------------

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token
)
select
  '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
  extensions.crypt(u.password, extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(),
  '', '', '', '', '', '', '', ''
from (values
  ('00000000-0000-4000-8000-0000000000a1'::uuid, 'tal@users.fliter.internal', 'seed-password-tal'),
  ('00000000-0000-4000-8000-0000000000a2'::uuid, 'li@users.fliter.internal', 'seed-password-li'),
  ('00000000-0000-4000-8000-0000000000a4'::uuid, 'itay@users.fliter.internal', 'seed-password-itay'),
  ('00000000-0000-4000-8000-0000000000a3'::uuid, 'stranger@users.fliter.internal', 'seed-password-stranger')
) as u (id, email, password);

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select
  gen_random_uuid(), u.id, u.id::text, 'email',
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true, 'phone_verified', false),
  now(), now(), now()
from auth.users u
where u.id in (
  '00000000-0000-4000-8000-0000000000a1',
  '00000000-0000-4000-8000-0000000000a2',
  '00000000-0000-4000-8000-0000000000a3',
  '00000000-0000-4000-8000-0000000000a4'
);

insert into public.app_users (user_id, name, role) values
  ('00000000-0000-4000-8000-0000000000a1', 'טל', 'tal'),
  ('00000000-0000-4000-8000-0000000000a2', 'לי', 'li'),
  ('00000000-0000-4000-8000-0000000000a4', 'איתי', 'admin');

-- ---------------------------------------------------------------------------
-- Owners
-- ---------------------------------------------------------------------------

insert into public.owners (id, name, phone, approval_limit) values
  ('00000000-0000-4000-8000-0000000000b1', 'משה כהן', '052-7001001', 500),
  ('00000000-0000-4000-8000-0000000000b2', 'רחל לוי', '054-7002002', 500);

-- ---------------------------------------------------------------------------
-- Properties
--   dizengoff: occupied, inside its bedek period
--   bialik:    occupied, lease ends in exactly 75 days (the 90-day renewal stage)
--   herzl:     vacant
-- ---------------------------------------------------------------------------

insert into public.properties (
  id, address, city, unit, owner_id, status, bedek_start, bedek_end, bedek_contractor_name, bedek_contractor_phone
) values
  ('00000000-0000-4000-8000-0000000000c1', 'דיזנגוף 120', 'תל אביב', '5', '00000000-0000-4000-8000-0000000000b1',
   'occupied', current_date - 400, current_date + 330, 'שמעון בנייה', '050-9009001'),
  ('00000000-0000-4000-8000-0000000000c2', 'ביאליק 15', 'רמת גן', '3', '00000000-0000-4000-8000-0000000000b2',
   'occupied', null, null, null, null),
  ('00000000-0000-4000-8000-0000000000c3', 'הרצל 40', 'תל אביב', '8', '00000000-0000-4000-8000-0000000000b1',
   'vacant', null, null, null, null);

-- ---------------------------------------------------------------------------
-- Leases. Only bialik's lease is within 90 days of its end; no option notice date is within 30 days.
-- ---------------------------------------------------------------------------

insert into public.leases (
  id, property_id, start_date, end_date, rent, option_months, option_notice_date, status, token, token_created_at
) values
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c1',
   current_date - 10, current_date + 355, 7200, 12, current_date + 265, 'active',
   'seedtoken-dizengoff-active-0001', now() - interval '10 days'),
  ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000c2',
   current_date - 290, current_date + 75, 5800, 12, current_date + 40, 'active',
   'seedtoken-bialik-active-0002', now() - interval '290 days'),
  ('00000000-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-0000000000c1',
   current_date - 380, current_date - 20, 6900, null, null, 'ended',
   'seedtoken-dizengoff-ended-0003', now() - interval '380 days');

insert into public.lease_tenants (id, lease_id, name, phone, id_number) values
  ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000d1', 'דנה ישראלי', '050-1234567', '000000018'),
  ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000d2', 'רוני אברהם', '052-2345678', '000000026'),
  ('00000000-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-0000000000d3', 'גיל שמש', '053-3456789', '000000034');

insert into public.guarantees (lease_id, kind, amount, notes, returned) values
  ('00000000-0000-4000-8000-0000000000d1', 'cheque', 21600, 'צ׳ק ביטחון', false),
  ('00000000-0000-4000-8000-0000000000d1', 'deposit', 7200, 'פיקדון במזומן', false),
  ('00000000-0000-4000-8000-0000000000d2', 'bank', 17400, 'ערבות בנקאית', false),
  ('00000000-0000-4000-8000-0000000000d3', 'cheque', 20700, 'צ׳ק ביטחון', true);

-- ---------------------------------------------------------------------------
-- Vendors
-- ---------------------------------------------------------------------------

insert into public.vendors (id, name, phone, trades, commission_percent) values
  ('00000000-0000-4000-8000-0000000000f1', 'יוסי', '050-5550001', array['אינסטלציה'], 10),
  ('00000000-0000-4000-8000-0000000000f2', 'מוטי', '050-5550002', array['חשמל'], null),
  ('00000000-0000-4000-8000-0000000000f3', 'אבי', '050-5550003', array['מזגנים'], null);

-- ---------------------------------------------------------------------------
-- Tickets. Exactly ONE has status 'new' (the morning screen shows 1 new fault).
-- ---------------------------------------------------------------------------

insert into public.tickets (
  id, property_id, lease_id, category, description, status, vendor_id, estimated_cost,
  scheduled_at, vendor_cost, payer, owner_charge, opened_by, created_at, closed_at
) values
  -- new, tenant-opened, on the bedek apartment's current lease
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000d1',
   'מים ואינסטלציה', 'נזילה מתחת לכיור במטבח', 'new', null, null,
   null, null, null, null, 'tenant', now() - interval '3 hours', null),
  -- with a vendor for 12 days
  ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000d2',
   'חשמל', 'שקע בסלון לא עובד', 'with_vendor', '00000000-0000-4000-8000-0000000000f2', 300,
   null, null, null, null, 'staff', now() - interval '12 days', null),
  -- scheduled for today at 14:00 (Israel time)
  ('00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000d2',
   'מזגן', 'המזגן בחדר השינה מטפטף', 'scheduled', '00000000-0000-4000-8000-0000000000f3', 400,
   (current_date + time '14:00') at time zone 'Asia/Jerusalem', null, null, null, 'tenant', now() - interval '2 days', null),
  -- closed, from the earlier (ended) lease on the same apartment
  ('00000000-0000-4000-8000-000000000104', '00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000d3',
   'תריסים ונגרות', 'תריס בחדר השינה תקוע', 'closed', null, 250,
   null, 250, 'owner', 300, 'tenant', now() - interval '200 days', now() - interval '195 days');

insert into public.ticket_events (ticket_id, kind, text, at, by_user) values
  ('00000000-0000-4000-8000-000000000101', 'opened', 'נפתחה על ידי הדייר', now() - interval '3 hours', null),
  ('00000000-0000-4000-8000-000000000102', 'opened', 'נפתחה בשיחה עם הדייר', now() - interval '12 days', '00000000-0000-4000-8000-0000000000a2'),
  ('00000000-0000-4000-8000-000000000102', 'vendor', 'נשלח למוטי', now() - interval '12 days', '00000000-0000-4000-8000-0000000000a2'),
  ('00000000-0000-4000-8000-000000000103', 'opened', 'נפתחה על ידי הדייר', now() - interval '2 days', null),
  ('00000000-0000-4000-8000-000000000103', 'vendor', 'נשלח לאבי', now() - interval '2 days', '00000000-0000-4000-8000-0000000000a2'),
  ('00000000-0000-4000-8000-000000000103', 'scheduled', 'הגעה היום ב-14:00', now() - interval '1 day', '00000000-0000-4000-8000-0000000000a2'),
  ('00000000-0000-4000-8000-000000000104', 'opened', 'נפתחה על ידי הדייר', now() - interval '200 days', null),
  ('00000000-0000-4000-8000-000000000104', 'closed', 'נסגרה', now() - interval '195 days', '00000000-0000-4000-8000-0000000000a1');

-- Apartment details from the sheet (migration 0006) on the vacant herzl apartment. Mirrored in tests/fixtures/seed.ts.
update public.properties
set floor = '4', size_sqm = 65, rooms = 3, asking_price = 7200, notes = 'מרפסת שמש'
where id = '00000000-0000-4000-8000-0000000000c3';
