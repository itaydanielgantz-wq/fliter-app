# Supabase

This directory holds the local configuration for your Supabase project, along with the migrations, functions, and seed data you add over time. Commit it to version control, but leave out local CLI state such as `.temp/` and any file with secrets, like `functions/.env`.

Run `supabase --help` to see what the CLI can do, or read the [local development guide](https://supabase.com/docs/guides/local-development).

[Supabase](https://supabase.com) is an open source Postgres development platform.

## Fliter

- `migrations/0001_core.sql`: tables, `is_app_user()`, row-level security (only users in `app_users`; anon gets nothing) and the private storage bucket `private`.
- `seed.sql`: fake data, loaded by `npx supabase db reset`. Dates are relative to `current_date`. Its fixed ids, emails, passwords and tenant tokens are listed in `tests/fixtures/seed.ts`:
  - Users: `tal@users.fliter.internal` / `seed-password-tal` and `li@users.fliter.internal` / `seed-password-li` (app users), `stranger@users.fliter.internal` / `seed-password-stranger` (signed in, not an app user). Passwords are for tests; the app signs in with a username (`tal`, `li`) and password, see `lib/username.ts`.
  - Apartments: דיזנגוף 120, תל אביב (in its bedek period), ביאליק 15, רמת גן (lease ends in exactly 100 days), הרצל 40, תל אביב (vacant).
  - Tenant tokens: `seedtoken-dizengoff-active-0001`, `seedtoken-bialik-active-0002` (active), `seedtoken-dizengoff-ended-0003` (ended lease).
  - Vendors יוסי (אינסטלציה), מוטי (חשמל), אבי (מזגנים). Exactly one ticket with status `new`.
- `migrations/0003_hardening.sql`: no TRUNCATE / TRIGGER / REFERENCES for `authenticated` and `anon` (RLS doesn't cover TRUNCATE); `claim_tenant_submission` (the tenant link's atomic 5-per-hour limit, service role only); a unique index on `lease_documents(path)` that `renew_lease` relies on; the private bucket limited to 20 MB per file and PDF / photo types.
- Sign-ups are off locally (`enable_signup: false` in `config.jsonc`): staff users are created with `npm run user:set`. **The hosted project must also turn sign-ups off** (Dashboard → Authentication → Sign In / Providers → "Allow new users to sign up" off), because `config.jsonc` only configures the local stack. All hosted steps: `docs/go-live.md`.
