# Putting Fliter online

Every step that creates, pays for or publishes something waits for Itay's yes. Loading the real data is a separate yes.

## What runs where

| Part | Where | Note |
|---|---|---|
| Database, files, sign-in | Supabase, a new project only for Fliter, `eu-central-1` (Frankfurt) | in Itay's organization (Pro) |
| The app | Vercel, a new project, functions in `fra1` (Frankfurt), see `vercel.json` | deploys `main` only; other branches don't deploy |
| Contract reading, questions, voice, fault suggestions | Claude API | works only once `ANTHROPIC_API_KEY` is set |

Without the key the app works, but reads nothing: a contract is filled in by hand. The demo answers (`AI_MOCK`) are off in production, so a made-up reading can never be approved there.

## 1. Supabase (after yes no. 1)

1. Create the project in `eu-central-1`.
2. Apply `supabase/migrations/` in order, 0001 to the last. Never `seed.sql`.
3. Authentication settings:
   - "Allow new users to sign up": **off**. Anonymous sign-ins: off.
   - Require current password when changing password: **on**. Minimum password length: 10. Leaked password protection: on.
4. Run the security advisor. Expected: no errors. Check that the bucket `private` is not public.

## 2. Vercel (same yes)

1. Create the project from the GitHub repository `fliter-app`.
2. Environment variables, for **Production only**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (sensitive), and `ANTHROPIC_API_KEY` (sensitive) when approved. Itay enters the secret ones himself. Never set `AI_MOCK`.
3. Deploy `main`.

## 3. Users

On Itay's PC, with the hosted URL and service key in the environment of that one terminal:

```
npm run user:set -- tal --name טל --role tal --allow-remote
npm run user:set -- li --name לי --role li --allow-remote
```

Each prints a password once. Tal and Li change it under "החלפת סיסמה". A forgotten password: run the same command again.

## 4. Check while the database is still empty

- Signed out: every screen goes to `/login`; `/api/export` answers 401; an unknown `/t/…` link says it is not valid.
- Signing up through the Auth API is refused.
- Tal's phone: sign in, add to the home screen, open full screen, speak a command, take a photo.
- Response headers as in `e2e/security-headers.spec.ts`.
- `~/.claude/toolkit/release-gate.md`.

## 5. Real data (yes no. 2)

1. On the PC, back up, then `npm run data:move -- export data/private/move`.
2. With the hosted URL and key in the environment: `npm run data:move -- import data/private/move --allow-remote`. It refuses a database that has data, compares every count and file size, and removes what it wrote if anything fails.
3. Open three apartments and one contract online. Then delete `data/private/move`.
4. From here the hosted database is the real one. The PC copy is old: don't work in it.
5. Only now send tenants their links. They point to the online address when copied from the online app.

## Signing in with Google

/login shows "כניסה עם גוגל" by itself once the Google provider is on in Supabase (`lib/google-sign-in.ts`, read once a minute), and the username and password form until then. Sign-ups stay off, so only an address that is already a user's gets in. Order matters:

1. Google Cloud Console: an OAuth client of type "Web application" with the redirect URI `https://<project ref>.supabase.co/auth/v1/callback`. The consent screen must be published ("In production"), or only its test users get in.
2. Supabase → Authentication → URL Configuration: Site URL is the app's address, and `<app address>/auth/callback` is in the redirect URLs.
3. Each user's Google address: `npm run user:set -- tal --google <address> --allow-remote`, the same for the others. From this moment until step 4 they type that address instead of the username.
4. Supabase → Authentication → Sign In / Providers → Google: paste the client id and secret, and turn it on.
5. After all of them signed in with Google once: turn the Email provider off, so no password opens the app.

Going back: turn Email on and Google off. Within a minute the password form is there again, with the Google address as the username.

## Going back

- App: Vercel → Deployments → the previous one → Promote.
- Data: Supabase keeps daily backups (Pro). They do not include the files in storage. The saved contracts are copied every night to the office's Google Drive once `docs/contract-backup.md` is set up; photos are not.
