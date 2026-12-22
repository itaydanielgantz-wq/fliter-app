# Fliter Stage A Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Li runs the daily work of 100+ apartments alone, from one app. The app holds apartments, contracts (AI extraction that Li approves, and Q&A that cites the clause), faults from the tenant's link to close, the vendor book, and the 120-day and option reminders. Every message goes out from Li's or Tal's own WhatsApp.

**Architecture:** Next.js App Router + TypeScript on Vercel, with Supabase (Postgres + RLS, Auth, private Storage). Only two users, Tal and Li. The tenant page is the only public surface, and it goes through server actions using the service role. The AI runs server-side only, in two places: contract extraction and contract Q&A. Messages are fixed Hebrew templates opened as `wa.me` links. Nothing is sent from the server.

**Tech Stack:** Next.js (App Router), TypeScript, `@supabase/ssr` + `@supabase/supabase-js`, `@anthropic-ai/sdk` + `zod`, Vitest, Playwright, Supabase CLI (local DB for tests), and plain CSS ported from `demo.html`. Check every library API with Context7, and the Claude API with the `claude-api` skill, before using it.

**Spec:** `docs/superpowers/specs/2026-12-14-fliter-stage-a-design.md`. It is built on `docs/fliter/אפיון_שלב_א_טל_ולי.pdf`, which wins where the two disagree. Look reference: `demo.html` (copy it into `docs/fliter/` in Task 0).

## Global Constraints

- Hebrew UI, `<html lang="he" dir="rtl">`, and no English or left-to-right strings on screen.
- Li's screens are built for desktop at 1280px: tables and lists, a button text on every action, and colored status labels (red = new, orange = with vendor, blue = scheduled, green = closed). Tal's flows (handover photos, opening a fault, contract Q&A) must work at 375px.
- No code path sends a message. The only way out is a `wa.me` link that Li or Tal opens. The UI says "נפתח בוואטסאפ".
- Nothing from a contract is saved until Li presses "אשר ושמור".
- A contract answer always shows the cited text and its page, or "לא מצאתי את זה בחוזה". It never shows an uncited answer, and it shows the line "התשובה עוזרת למצוא מידע ואינה ייעוץ משפטי".
- A tenant sees only their own lease's address and faults. Contracts, ID numbers and photos live in a private bucket and are opened only through signed URLs that last 10 minutes.
- The AI model is `claude-opus-5-5` with `output_config.effort: "low"`. Every call has the beta `server-side-fallback-2026-07-01` and `fallbacks: "default"`, checks `stop_reason` before reading any output, and on failure returns `null` without throwing.
- The Supabase project is dedicated and in the EU region, and so is the Vercel project. `SUPABASE_SERVICE_ROLE_KEY` and `ANTHROPIC_API_KEY` are server-only, never under `NEXT_PUBLIC_`.
- Tests that call the real Claude API run only with Itay's yes. Unit tests use a mocked client.
- Nothing is deployed until Itay has seen it running locally in the browser pane and said yes, and `~/.claude/toolkit/release-gate.md` has been passed. After that, all apartments go in at once.

## Review Focus

1. **Israeli phone formats:** `050-1234567`, `0501234567`, `+972 50 123 4567`, `972501234567`, `03-1234567`, an empty value, and `"12"`. The link uses `972…` with digits only. An empty or invalid number disables the button and shows "חסר טלפון". *(Task 3)*
2. **Poor contract input:** a crooked phone photo, a handwritten addendum, a 30-page PDF, a contract with no option clause, and a file that is not a contract. The review form still opens. Fields that weren't found stay empty and are marked "לא נמצא". Nothing is saved, and a non-contract file shows "זה לא נראה כמו חוזה שכירות". *(Task 5)*
3. **Q&A with no answer in the contract:** for example, "האם מותר לגדל תוכי?" on a contract that doesn't mention pets. The answer is "לא מצאתי את זה בחוזה", never a guess. The same applies when the model answers without a citation block. *(Task 7)*
4. **Reminder dates:** an end date 120 or 121 days away, an option notice date already passed, no end date, and a renewal that replaces the dates. The right reminder shows exactly once and disappears after renewal. *(Task 6)*
5. **Tenant link edges:** an ended lease, a regenerated token, a second tenant's fault on the same apartment from an older lease, a 6th photo, a 20 MB file, and the 6th submission in an hour. Each one gets a clear Hebrew message, and none of them shows another lease's data. *(Task 8)*

---

### Task 0: Project, look, and test harness

**Files:** Next.js app at the repo root (`FreakREP/`), `app/layout.tsx`, `app/globals.css` (tokens and components from `demo.html`), `DESIGN.md` (derived from the demo: colors, type, spacing, status labels, desktop shell with a right-side menu), `app/manifest.ts`, `vitest.config.ts`, `playwright.config.ts` (projects `desktop` 1280×800 and `mobile` 375×812), `supabase/` (`supabase init`), `.env.example`, `.gitignore`, `CLAUDE.md` (project rules: spec path, Global Constraints, never edit `docs/fliter/`)
**Test:** `e2e/smoke.spec.ts`

- [ ] `git init`, then add the empty README commit.
- [ ] Write the test: `/login` has `html[dir=rtl]`, `lang=he` and the heading "כניסה" in both projects. Run it and confirm it fails.
- [ ] Scaffold the app, port the CSS, write DESIGN.md and CLAUDE.md.
- [ ] Run `npx playwright test e2e/smoke.spec.ts`: PASS.
- [ ] Commit "chore: scaffold Fliter app".

### Task 1: Schema, row-level security, storage

**Files:** `supabase/migrations/0001_core.sql`, `supabase/seed.sql` (fake data: 3 apartments from the demo, one inside a bedek period, one with a lease ending in 100 days, and vendors יוסי/מוטי/אבי)
**Test:** `tests/db/rls.test.ts` (runs against local Supabase)

**Tables:**
- `app_users(user_id, name)`
- `owners(name, phone, approval_limit default 500)`
- `properties(address, city, unit, owner_id, status: occupied|vacant, bedek_start, bedek_end, bedek_contractor_name, bedek_contractor_phone)`
- `leases(property_id, start_date, end_date, rent, option_months, option_notice_date, status: active|ended, token unique, token_created_at)`
- `lease_tenants(lease_id, name, phone, id_number)`
- `guarantees(lease_id, kind: cheque|bank|promissory|deposit|other, amount, notes, returned bool)`
- `lease_documents(lease_id, path, kind: contract|addendum, uploaded_at)`
- `property_photos(property_id, path, kind: handover|moveout, taken_at)`
- `vendors(name, phone, trades text[])`
- `tickets(property_id, lease_id, category, description, status: new|with_vendor|scheduled|closed, vendor_id, estimated_cost, owner_approved_at, owner_approval_note, scheduled_at, vendor_cost, payer: owner|tenant|fliter, owner_charge, opened_by: tenant|staff, created_at, closed_at)`
- `ticket_photos(ticket_id, path)`
- `ticket_events(ticket_id, kind, text, at, by_user)`
- `tenant_submissions(token, at)`

**Rules:**
- `is_app_user()` returns true when `auth.uid()` is in `app_users`.
- Every table has RLS, which only allows `is_app_user()`. There are no anon policies.
- The private bucket is `private`.

- [ ] Write the tests:
  - anon selects from `lease_tenants` and gets 0 rows or an error.
  - A signed-in user not in `app_users` selects from `properties` and gets 0 rows.
  - An app user can insert and select a ticket.
  - anon cannot list the `private` bucket.

  Run them and confirm they fail.
- [ ] Write the migration, the seed and the bucket.
- [ ] Run `supabase db reset && npx vitest run tests/db`: PASS.
- [ ] Commit.

### Task 2: Sign-in for Tal and Li

**Files:** `lib/supabase/server.ts` (`createClient()` using `createServerClient` with `getAll`/`setAll`), `lib/supabase/browser.ts`, `lib/supabase/admin.ts` (service role, server-only), `middleware.ts` (refreshes the session; `/t/*` and `/login` are public), `app/login/page.tsx` (email code, Hebrew), `lib/auth.ts`
**Test:** `e2e/auth.spec.ts`

**Interfaces:**
- Produces: `requireAppUser(): Promise<{ id: string; name: string }>`. It redirects to `/login`, or shows "אין לך גישה" when the user is not in `app_users`.

- [ ] Write the tests:
  - Signed out, `/` goes to `/login`.
  - `/t/<seed token>` does not redirect.
  - The seed user reaches `/`.
  - A user who is not allowed sees "אין לך גישה".

  Run them and confirm they fail.
- [ ] Implement.
- [ ] Run the tests: PASS.
- [ ] Commit.

### Task 3: WhatsApp links and message templates

**Files:** `lib/whatsapp/link.ts`, `lib/messages/templates.ts`, `components/SendWhatsApp.tsx` (an editable textarea plus the button "שלח בוואטסאפ ל<name>". It logs a `ticket_event` and then opens the link.)
**Test:** `lib/whatsapp/link.test.ts`, `lib/messages/templates.test.ts`

**Interfaces:**
- Produces:
  - `toWaNumber(phone: string): string | null`
  - `waLink(phone: string, text: string): string | null`
  - `vendorMessage({vendorName, address, unit, description, tenantName, tenantPhone}): string`
  - `tenantArrivalMessage({tenantName, vendorName, when}): string`
  - `ownerApprovalMessage({ownerName, address, description, estimatedCost}): string`
  - `bedekContractorMessage({contractorName, address, description}): string`

  All messages are in Hebrew and signed "טל ולי".

- [ ] Write the tests:
  - The phone cases from Review Focus 1.
  - `waLink` encodes Hebrew and `\n`.
  - `tenantArrivalMessage` contains the vendor name and the time.
  - `vendorMessage` contains the tenant's phone.

  Run them and confirm they fail.
- [ ] Implement.
- [ ] Run the tests: PASS.
- [ ] Commit.

### Task 4: The vendor book

**Files:** `app/vendors/page.tsx` (table, add and edit, a filter by trade, "שלח הודעה" on each row), `lib/vendors/parse.ts`
**Test:** `lib/vendors/parse.test.ts`, `e2e/vendors.spec.ts`

**Interfaces:**
- Produces: `parseVendorList(text: string): {name: string; phone: string; trades: string[]}[]`. It reads lines such as `יוסי – אינסטלציה – 050-1234567`, and also commas or tabs.

- [ ] Write the tests:
  - 3 pasted lines in different formats produce 3 vendors.
  - A line with no phone is returned with `phone: ""`.
  - End-to-end at desktop size: add a vendor, filter by "חשמל", and see it.

  Run them and confirm they fail.
- [ ] Implement.
- [ ] Run the tests: PASS.
- [ ] Commit.

### Task 5: New contract, extraction, and Li's approval

**Files:** `lib/ai/client.ts`, `lib/ai/contract-extract.ts`, `lib/ai/schemas.ts`, `app/contracts/new/page.tsx` (upload one or many files, then "קורא את החוזים…"), `app/contracts/queue/page.tsx` (review queue: one row per uploaded contract with status waiting / ready / failed, opening the review form), `app/contracts/new/actions.ts`, table `contract_drafts(path, status, extracted jsonb, error)` added to the Task 1 migration
**Test:** `lib/ai/contract-extract.test.ts` (mocked), `e2e/new-contract.spec.ts` (`AI_MOCK=1`)

**Interfaces:**
- Produces:
  - `extractContract(file: {bytes: Uint8Array; mediaType: 'application/pdf'|'image/jpeg'|'image/png'}): Promise<ContractFields | null>`
  - `ContractFields = { isLease: boolean; address?; city?; unit?; ownerName?; ownerPhone?; tenants: {name; phone?; idNumber?}[]; startDate?; endDate?; rent?; optionMonths?; optionNoticeDate?; guarantees: {kind; amount?; notes?}[] }`
  - `saveApprovedContract(fields: ContractFields, documentPath: string): Promise<{ propertyId: string; leaseId: string }>`. It writes everything in one RPC, creates the token, and **only runs from the "אשר ושמור" action**.
- How it works: the file goes to Claude as a `document` (PDF) or `image` block, with structured output through `messages.parse` + `zodOutputFormat`. The upload goes to `private/contracts/` first. If Li cancels, the file is deleted.

- [ ] Write the tests:
  - A mocked parse returns the fields.
  - A mocked refusal, a `parsed_output: null`, or a thrown connection error each return `null`, and the form opens empty with "לא הצלחתי לקרוא, מלאו ידנית".
  - `isLease: false` shows "זה לא נראה כמו חוזה שכירות".
  - End-to-end: upload the seed PDF. The form is prefilled. Fields that weren't found are marked "לא נמצא". Leaving the page saves nothing (0 new rows). "אשר ושמור" creates the property, the lease, the tenants, the guarantees and the document.
  - The request uses `claude-opus-5-5`, `effort: "low"` and `fallbacks: "default"`.
  - Bulk: uploading 3 files creates 3 `contract_drafts`. Each is extracted on its own, so one failure doesn't stop the others. The queue shows 3 rows. Approving one creates exactly one property, and the other two stay waiting.

  Run them and confirm they fail.
- [ ] Implement.
- [ ] Run the tests: PASS.
- [ ] **With Itay's yes only:** run `npm run eval:extract` on 3 real contracts that Tal and Li gave, and compare the result field by field with Li's reading.
- [ ] Commit.

### Task 6: The apartment card and reminders

**Files:** `app/properties/page.tsx` (table with filters: status, reminders), `app/properties/[id]/page.tsx` (owner, tenants, lease, rent, guarantees, documents with "פתח", photos, fault history, tenant link with copy and "צור קישור חדש"), `app/properties/[id]/photos.tsx` (Tal: take or choose photos, kind handover or moveout, mobile), `lib/leases/reminders.ts`
**Test:** `lib/leases/reminders.test.ts`, `e2e/property.spec.ts`

**Interfaces:**
- Produces:
  - `leaseReminders(lease: {end_date: string|null; option_notice_date: string|null; status}, today: string): {kind: 'end120'|'option'; dueDate: string; daysLeft: number}[]`.
    - `end120` applies when 0 ≤ days to the end date ≤ 120.
    - `option` applies when 0 ≤ days to the notice date ≤ 30. It is also returned with a negative `daysLeft` and the label "עבר" for up to 7 days after the date.
    - Ended leases return `[]`.
  - `inBedek(property, onDate: string): boolean`

- [ ] Write the tests for the Review Focus 4 cases: 120 days returns `end120`, and 121 days returns `[]`. Also test `inBedek` on its boundary dates. Run them and confirm they fail.
- [ ] Implement.
- [ ] Run the tests: PASS.
- [ ] Commit.

### Task 7: Questions about a contract

**Files:** `lib/ai/contract-qa.ts`, `components/AskContract.tsx` (on the card and at `/ask` with an apartment picker; works at 375px), `app/api/contract-file/[docId]/route.ts` (redirects to a 10-minute signed URL with `#page=N`)
**Test:** `lib/ai/contract-qa.test.ts` (mocked)

**Interfaces:**
- Produces: `askContract(docs: {bytes: Uint8Array; docId: string; title: string}[], question: string): Promise<{ answer: string; citations: {docId: string; page: number; quote: string}[] } | { notFound: true } | null>`
- How it works:
  - Every document of the lease goes as a `document` block with `citations: {enabled: true}`.
  - The system prompt says: answer only from the documents, in Hebrew, and if the answer is not there, reply exactly `NOT_FOUND`.
  - The result is `notFound` when the reply is `NOT_FOUND` **or has no citations**. Structured output is not used, because citations don't work with it.

- [ ] Write the tests:
  - A mocked reply with a `page_location` citation maps to `{page, quote}`.
  - A mocked `NOT_FOUND` returns `notFound`.
  - A mocked text reply with no citations returns `notFound`.
  - A refusal returns `null`, and the UI shows "לא הצלחתי לענות כרגע".
  - The UI always shows the "אינה ייעוץ משפטי" line.

  Run them and confirm they fail.
- [ ] Implement.
- [ ] Run the tests: PASS.
- [ ] **With Itay's yes only:** run `npm run eval:qa`, 10 test questions over the 3 real contracts, each with the answer Li expects. This is the spec's success test.
- [ ] Commit.

### Task 8: The tenant link

**Files:** `app/t/[token]/page.tsx` (address, "פתיחת תקלה": category chips, description, up to 5 photos; "התקלות שלי" with status and date), `app/t/[token]/actions.ts`, `lib/tenant/limits.ts`
**Test:** `lib/tenant/limits.test.ts`, `e2e/tenant.spec.ts`

**Interfaces:**
- Produces:
  - `validateUploads(files: {type: string; size: number}[]): 'ok'|'count'|'type'|'size'` (jpeg/png/heic/webp, up to 10 MB each, up to 5 files)
  - `isRateLimited(countLastHour: number): boolean` (more than 5 is limited)
  - `submitTenantTicket(token, form): Promise<{ok: true} | {ok: false; reason: 'token'|'ended'|'rate'|'file'}>`
- Categories: מים ואינסטלציה, חשמל, מזגן, תריסים ונגרות, מכשירי חשמל, אחר.

- [ ] Write the tests:
  - The Review Focus 5 cases.
  - The page lists only tickets whose `lease_id` is this lease's.
  - An ended lease shows "הקישור כבר לא פעיל, דברו עם טל ולי".
  - A submission creates a ticket with `opened_by: 'tenant'`, `status: 'new'` and one event.

  Run them and confirm they fail.
- [ ] Implement.
- [ ] Run the tests: PASS.
- [ ] Commit.

### Task 9: Faults, from report to close

**Files:** `app/tickets/page.tsx` (table with status labels, "פתוחה X ימים", and filters), `app/tickets/new/page.tsx` (Li or Tal open a fault for a tenant who called), `app/tickets/[id]/page.tsx`, `app/tickets/[id]/actions.ts`, `lib/tickets/flags.ts`
**Test:** `lib/tickets/flags.test.ts`, `e2e/ticket-flow.spec.ts`

**Interfaces:**
- Consumes: Tasks 3, 6 (`inBedek`) and 8.
- Produces:
  - `isRecurring(ticket, history: {category; created_at}[]): boolean` (2 or more other tickets in the same category on the same property in the 90 days before)
  - `needsOwnerApproval(estimatedCost: number|null, limit: number): boolean` (true when cost > limit)
  - `daysOpen(createdAt: string, now: string): number`
  - `profit(ownerCharge: number|null, vendorCost: number|null): number|null`

**The ticket page, top to bottom:**
1. Bedek banner with "שלח לקבלן", when `inBedek`.
2. Recurring banner, which lists the earlier faults and their total cost.
3. The tenant's description and photos.
4. "פתרתי בשיחה", which closes the fault with a note.
5. Vendor picker (trade first), then `SendWhatsApp` with the vendor message; status becomes `with_vendor`.
6. Estimated cost. Above the limit, a warning plus `SendWhatsApp` with the owner approval message, then "בעל הדירה אישר" (date and note). The warning does not block.
7. Arrival time; status becomes `scheduled`; then `SendWhatsApp` with the tenant arrival message.
8. Close: vendor cost, who pays, amount charged to the owner. Profit is shown. Status becomes `closed`.

Every step writes a `ticket_event`, and the timeline is shown.

- [ ] Write the tests:
  - The flag functions, at their boundaries: 2 earlier tickets at 89 days is true, at 91 days is false; limit 500 with cost 500 is false and 501 is true.
  - End-to-end at desktop size, using the seed data: a tenant fault on the bedek apartment shows the bedek banner. Then pick the vendor (the href contains `wa.me/972` and the tenant's phone), cost 800 (warning, record approval), set the arrival time (the tenant message href), and close with cost 450 and charge 550 (profit 100). The status ends `closed`, with 6 or more events, and it appears in the apartment's history.

  Run them and confirm they fail.
- [ ] Implement.
- [ ] Run the tests: PASS.
- [ ] Commit.

### Task 10: End of contract

**Files:** `app/properties/[id]/end/page.tsx` (two paths: "ממשיכים" and "עוזבים")
**Test:** `e2e/lease-end.spec.ts`

- **Continuing:** upload the addendum or new contract. It runs through `extractContract`, and Li approves only the changed dates and rent. The approval updates the lease, keeps the documents, and leaves the token unchanged.
- **Leaving:** a checklist: move-out photos (Task 6 component), "תשלומים נסגרו", and each guarantee marked returned. "סיים חוזה" sets the lease to `ended`, the property to `vacant`, and the token stops working.

- [ ] Write the tests:
  - Renewal: after it, the `end120` reminder for that lease is gone.
  - Leaving: `/t/<old token>` shows the "not active" message, and the property shows "פנויה".

  Run them and confirm they fail.
- [ ] Implement.
- [ ] Run the tests: PASS.
- [ ] Commit.

### Task 11: Morning screen and export

**Files:** `app/page.tsx` (today: new faults, faults open longest, faults waiting for owner approval, reminders from `leaseReminders`, faults scheduled for today; each row links to its page; desktop layout with a stacked mobile version), `app/api/export/route.ts` (zip: a CSV for every table plus the private files)
**Test:** `e2e/home.spec.ts`, `app/api/export/route.test.ts`

- [ ] Write the tests:
  - With the seed data, the morning screen shows 1 new fault and the `end120` reminder for the lease ending in 100 days.
  - The export returns 401 to anon, and to Tal a zip containing `properties.csv` with Hebrew headers.

  Run them and confirm they fail.
- [ ] Implement.
- [ ] Run the tests: PASS.
- [ ] Commit.

## Tasks added 2026-12-21: closing the gap to the 20.12 client spec

Tasks 0-11 are built. Itay chose the 20.12 document as the spec Stage A is closed against, so Tasks 13-18 come before Task 12. Where an earlier task says "120 days", "per owner" or "no commission", the spec's current text wins. Each task: tests first, one pull request, and no migration on Itay's PC without his yes and a backup.

### Task 13: Edit an apartment, add one by hand

**Files:** `supabase/migrations/0008_apartment_terms.sql` (`properties.approval_limit`, filled from the owner's; `properties.management_fee`), `lib/properties/form.ts`, `app/properties/apartment-form.tsx`, `app/properties/new/page.tsx`, `app/properties/[id]/edit/page.tsx`
**Test:** `lib/properties/form.test.ts`, `tests/db/apartment-terms.test.ts`, `e2e/apartment-edit.spec.ts`

- One form: address, owner (from the list, or a new one), approval limit, management fee, rent, warranty dates and contractor.
- Rent belongs to the active lease; on a vacant apartment the field is the asking price.
- The approval limit is read from the apartment everywhere.

### Task 14: "ממתין לאישור בעלים", alerts, and a fault not handled for a week

- A ticket status `awaiting_owner`. One pure function decides the stage of an open fault from its cost, limit, approval, vendor and visit.
- The bell: Tal sees faults waiting for an owner, Li sees new faults.
- A fault with no activity for 7 days is marked in the list, on the board and on the morning screen.
- The tenant never sees the money side: their page says "בטיפול".

### Task 15: Vendor commission

- `vendors.commission_percent`, `tickets.commission`. The close step suggests the amount and Li can change it.

### Task 16: A morning screen each, and the monthly target

- `app_users.role`, `monthly_targets`. Tal: target against actual (expected rent, management fees, commissions from faults closed this month). Li: the daily work. Recurring faults on both.

### Task 17: Voice from the phone

- `reminders` table. Speech to text in the phone's own browser (free), then the text is turned into one of four actions, shown, and saved only on a tap. A typed sentence works the same way. No paid transcription service without Itay's yes.

### Task 18: Contracts in Word

- Upload, extraction and Q&A accept .docx and .doc. The cited clause is shown without a page number, because a Word file has none.

### Task 12: Check and hand to Itay

- [ ] Run `npx vitest run && npx playwright test`: all PASS. Paste the output in the hand-off.
- [ ] Run `/impeccable audit` on every screen at 1280px and 375px, and fix the material issues.
- [ ] Get an RTL and Hebrew pass (customer-saas `engineering-i18n-engineer`) and an RLS review (`engineering-database-optimizer`).
- [ ] Run `/insecure-defaults:audit` on the repo.
- [ ] Walk through `~/.claude/toolkit/release-gate.md`.
- [ ] Run the app locally with the seed data, open it in the browser pane, and walk Itay through: a new contract, a question, a tenant fault through to close, the end of a contract, and the morning screen.
- [ ] **Stop and wait for Itay's explicit yes.** Only then create the Supabase and Vercel projects (EU), set the env vars, deploy, then Li bulk-uploads all contracts and works through the review queue.
