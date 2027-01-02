# Fliter: project rules

Fliter Stage A: one app where Li runs the daily work of 100+ rented apartments (apartments, contracts, faults,
vendors, reminders), and Tal works from his phone. Next.js App Router + TypeScript, Supabase, Claude API server-side.

- **Spec:** `docs/superpowers/specs/2026-12-14-fliter-stage-a-design.md` (built on the client spec of 20.12.2026, https://claude.ai/artifact/SnGA9bDaEjS5tqjyP7nENU, which wins where they disagree; it replaces the 14.12 PDF in `docs/fliter/`).
- **Plan:** `docs/superpowers/plans/2026-12-14-fliter-stage-a.md`.
- **Design rules:** `DESIGN.md` (tokens and components live in `app/globals.css`). Use its tokens and classes; do not invent new colors.
- **Never edit anything under `docs/fliter/`.** Those are the client's source documents.
- Next.js here is newer than most training data: read `AGENTS.md` and the guides in `node_modules/next/dist/docs/` before using a Next API.

## Global Constraints (from the plan, verbatim)

- Hebrew UI, `<html lang="he" dir="rtl">`, and no English or left-to-right strings on screen.
- Li's screens are built for desktop at 1280px: tables and lists, a button text on every action, and statuses as one gray glass pill whose small light is red (glowing) when it needs attention, lime when good and white otherwise, while every action button is glowing lime (changed by Itay 21.12.2026; see DESIGN.md). Cards and buttons carry `<Glass>` as their first child, and only buttons move (28.12.2026; DESIGN.md "Glass"). Tal's flows (handover photos, opening a fault, contract Q&A) must work at 375px.
- No code path sends a message. The only way out is a `wa.me` link that Li or Tal opens. The UI says "נפתח בוואטסאפ".
- Nothing from a contract is saved until Li presses "אשר ושמור".
- A contract answer always shows the cited text and its page, or "לא מצאתי את זה בחוזה". What is saved in the database is answered from there, with the saved lines it rests on and "מקור: הנתונים ששמורים במערכת", and the answer does not wait for the contract (Itay, 1.1.2027). Under it comes the contract's clause, looked for in the contract once and then kept in `lease_clauses` without ID numbers (Itay, 2.1.2027). It never shows an uncited answer, and it shows the line "התשובה עוזרת למצוא מידע ואינה ייעוץ משפטי".
- A tenant sees only their own lease's address and faults. Contracts, ID numbers and photos live in a private bucket and are opened only through signed URLs that last 10 minutes.
- The AI model is `claude-opus-5-5` with `output_config.effort: "low"`. Every call has the beta `server-side-fallback-2026-07-01` and `fallbacks: "default"`, checks `stop_reason` before reading any output, and on failure returns `null` without throwing.
- The Supabase project is dedicated and in the EU region, and so is the Vercel project. `SUPABASE_SERVICE_ROLE_KEY` and `ANTHROPIC_API_KEY` are server-only, never under `NEXT_PUBLIC_`.
- Tests that call the real Claude API run only with Itay's yes. Unit tests use a mocked client.
- Nothing is deployed until Itay has seen it running locally in the browser pane and said yes, and `~/.claude/toolkit/release-gate.md` has been passed. After that, all apartments go in at once.

## Method: strict TDD

1. Write the task's tests first. Run them and confirm they FAIL for the right reason.
2. Write the smallest code that makes them pass. Keep to the files the task names.
3. Run the task's tests (PASS), plus `npx tsc --noEmit` and `npx vitest run` so nothing earlier broke.
4. Commit with a conventional message (`feat:`, `fix:`, `chore:`, `test:`).

Never skip, disable or weaken a test to get green.

## Commands

| What | Command |
|---|---|
| Dev server | `npm run dev` |
| Unit tests (Vitest: `lib/`, `tests/`, `app/` `*.test.ts`) | `npx vitest run` (or `npm test`) |
| E2E tests (Playwright, projects `desktop` 1280×800 and `mobile` 375×812, system Chrome, dev server on port 3100) | `npx playwright test` (or `npm run test:e2e`); one file: `npx playwright test e2e/smoke.spec.ts` |
| Type check | `npx tsc --noEmit` (or `npm run typecheck`) |
| Local Supabase (Docker) | `npx supabase start`, `npx supabase db reset`, `npx supabase status -o env` |
| DB / RLS tests (need local Supabase running and reset) | `npx supabase db reset && npx vitest run tests/db` |

Environment variables: see `.env.example`. `SUPABASE_SERVICE_ROLE_KEY` and `ANTHROPIC_API_KEY` are server-only.
`tests/db/*` run against local Supabase: `npx vitest run` (the full unit suite) fails in `tests/db` when Supabase is not running. They read the URL and keys from `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, or else from `npx supabase status -o env`.
Seed data (`supabase/seed.sql`) has fixed ids, users, passwords and tenant tokens; import them from `tests/fixtures/seed.ts`, never hard-code them.
Tests never call the real Claude API: unit tests mock the client, e2e runs with `AI_MOCK=1`.
