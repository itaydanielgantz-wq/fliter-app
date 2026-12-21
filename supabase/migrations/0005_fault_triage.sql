-- AI fault triage (Stage A, approved by Itay 21.12.2026). Claude suggests a category, an urgency, a vendor and a
-- short line for the vendor message. The suggestion is stored in `triage` and changes nothing until Li presses
-- "אישור המיון": then the category and urgency are saved and `triage_confirmed_at` is set. Nothing is sent.

alter table public.tickets
  add column urgency text check (urgency in ('urgent', 'normal', 'low')),
  add column triage jsonb,
  add column triage_confirmed_at timestamptz;
