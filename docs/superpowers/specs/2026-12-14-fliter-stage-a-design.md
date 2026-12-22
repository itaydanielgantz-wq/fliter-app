# Fliter, Stage A: system design

**Date:** 2026-12-14, updated 2026-12-21 · **Source of truth:** the client spec of 20.12.2026, the version without a price: https://claude.ai/artifact/SnGA9bDaEjS5tqjyP7nENU. Itay chose it on 2026-12-21 as the document Stage A is closed against with Tal and Li. It replaces `docs/fliter/אפיון_שלב_א_טל_ולי.pdf` (sent 14.12) wherever the two differ, and it wins over the PRD (`docs/fliter/PRD_ניהול_נכסים_FreakAI.md`).

**What the 20.12 document adds to the 14.12 one:** an approval limit per apartment, a real "waiting for the owner" status with an alert to Tal, an alert to Li on a new fault, a mark on a fault not handled for a week, vendor commissions and management fees, separate morning screens for Tal and Li with a monthly target, voice from the phone, and reminders at 90 and 60 days (not 120).

## 1. Intent
Today the information on 100+ rented apartments lives in Tal's head and phone, and every fault goes through him. Stage A gives Tal and Li one place, on desktop and phone, for apartments, contracts, faults and vendors. With it, **Li runs the daily work on her own**, and Tal is free to grow the business. The service stays personal: the system organizes the information and prepares messages, and Tal and Li send them.

## 2. Goals (what Stage A delivers, from the spec)
1. **Morning screen, one for Tal and one for Li:** what needs handling today, open and stuck faults, recurring faults, and contracts nearing their end. Tal's also has the monthly target against the actual: expected rent, management fees, and vendor commissions from closed faults. The numbers come only from data in the system, with no collection and no invoices.
2. **Apartment card:** tenant, owner, contract, rent, guarantees, photos and fault history, whether the building is in its warranty period, and the apartment's approval limit (default ₪500, can be changed per apartment). Tal and Li can edit it and add an apartment by hand, and a change by one shows at once to the other.
3. **New contract:** Li uploads the signed contract (a file or a photo). The AI pulls out names, address, dates, amounts, option and guarantees. Li checks, fixes and approves; **nothing is saved without her approval**. Approving opens the card, sets the reminders and creates the tenant's link. At handover, Tal photographs the apartment and the photos go into the card.
4. **Questions about a contract**, in plain words, from desktop or phone. The answer shows the clause it is based on and lets you open the contract. If the contract doesn't answer it, the system says so and doesn't guess. Not legal advice.
5. **Fault, from report to close:**
   1. The tenant opens a fault on their own link. If they called instead, Li or Tal open it for them.
   2. Li gets an alert, checks what happened, and solves it on the phone when she can.
   3. If the apartment is still in its warranty (bedek) period, the system says so, so the contractor is contacted first.
   4. Li picks a vendor and sends the prepared message.
   5. Above the apartment's approval limit, Tal gets an alert. The system words a message to the owner, Tal sends it, and the fault is "ממתין לאישור בעלים" until the approval is recorded.
   6. Li records the arrival time and sends the tenant a prepared message.
   7. At the end they record the cost, who pays and the commission from the vendor, then close. Income, commissions and profit are visible only to Tal and Li.

   Every open fault shows how long it has been open, and one not handled for a week is marked. A fault that keeps coming back is flagged, and each apartment keeps its history.
6. **Vendor book:** name, trade, phone and commission, plus a WhatsApp message prepared in one click.
7. **Reminders:** 90 and 60 days before a contract ends (ask the owner and tenant what they want), and before the last day to give notice on the option.
8. **End of contract:**
   - **Renewing:** Li uploads the new contract or addendum, and the dates update.
   - **Leaving:** photos of the apartment, payments closed, guarantees (ערבויות) returned, apartment marked vacant.
9. **Voice from the phone:** Tal taps the microphone and says, for example, "המחיר בביאליק 103 עלה ל-5,500". The system shows the change it understood, and it is saved only when he taps to approve. Four actions: update the rent, open a fault, add an apartment, set a reminder.

## 3. Non-goals (Stage A, from the spec)
- Automatic WhatsApp replies to tenants.
- Rent collection and invoices.
- Advertising apartments, leads and sales.
- An owner login.
- Automatic fault diagnosis with the tenant.
- Digital signing.
- Also not in Stage A (my call):
  - Bid comparison between vendors.
  - A vendor link. The spec says vendors get a prepared WhatsApp message.

## 4. Anti-goals (failure even if it works)
- A message leaves without Tal or Li pressing send (their answer to Q31).
- A detail from a contract is saved without Li's approval, or a spoken change is saved without a tap.
- A contract answer that guesses, or that shows no clause.
- A tenant sees anything that isn't theirs.
- Li needs Tal to handle a fault, or keeps notes on the side.

## 5. Constraints
- Hebrew and RTL throughout.
- **Li works on desktop** and calls herself a technophobe. She needs clear words on buttons, colored status labels, and no clutter.
- **Tal works on his phone** in the field.
- Israeli privacy law applies. Contracts, ID numbers and photos are kept in private storage.
- Approval rule from CLAUDE.md: Itay checks it locally in the browser, then the release gate, then his explicit yes, before anything goes live.
- Price is handled outside the system.
- **Go-live with all apartments, not a 10-apartment pilot.** This is Itay's decision of 2026-12-14 and overrides the signed-for spec. The first two weeks are a close-support period: Li works in the system and we fix things from her notes.
- **Timing alerts are not in Stage A.** These would be alerts for the repair times the law sets for owners, and they wait until a lawyer approves them. Stage A shows the elapsed time only.

## 6. Approach
| Option | Trade-off | Decision |
|---|---|---|
| A. Own web app: Next.js on Vercel, Supabase (Postgres, Auth, RLS, private Storage), Claude API on the server, sending through `wa.me` | Full control, cheap to run, and it matches the PRD's stack | **Chosen.** Approved by Itay 2026-12-14 |
| B. Airtable or no-code | Fast to start, but weak for contract Q&A with clauses and for tenant-only access | Rejected |
| C. WhatsApp Business API | Automatic sending, which Stage A does not want, plus provider cost and approval | Rejected for Stage A |

**Decided so far:**
- **Sending:** "שלח בוואטסאפ" opens WhatsApp on Li's or Tal's device with the text filled in. The UI says "נפתח בוואטסאפ".
- **Prepared messages** (to the vendor, the tenant and the owner) come from **fixed templates**, not AI. They are predictable, free and instant, and Li can edit them before sending. *(my call)*
- **AI is used in four places:** contract extraction, contract Q&A, fault triage (a suggestion Li confirms), and understanding a spoken request. All run server-side on `claude-opus-5-5`.
  - **Extraction** sends the PDF, the image or the text of a Word file, and gets back structured fields. Li reviews them in a prefilled form.
  - **Q&A** sends the contract PDF with citations on, and shows the cited text with its page. "פתח חוזה" opens the PDF at that page. A Word file is sent as text: the cited clause is shown without a page.
  - If there is no citation, the UI says "לא מצאתי את זה בחוזה".
- **Tenant link:** one unguessable link per lease (`/t/<token>`). It shows the address, a form to open a fault, and **only this tenant's faults** with their status. It can be regenerated.
- **Recurring fault:** 2 or more faults in the same category in the same apartment within 90 days *(PRD default, my call)*.
- **Owner approval limit:** per apartment, default ₪500 (the 20.12 document).
- **Two users,** Tal and Li, with equal rights and a morning screen each. They sign in with a username and password (Itay, 22.12.2026; it was an email code). The app can be added to the phone's home screen and opens full screen.
- **Look:** follows `demo.html` (tokens and components). Li's screens get a desktop layout with tables and lists; Tal's flows work at 375px.

## 7. Left to the builder
Folder structure, the exact schema, RLS policies, prompts, test setup, and the EU region.

## 8. Data we need from Tal and Li (from the spec)
- All contracts and addenda in force.
- The vendor list, with trade, phone and commission.
- The monthly target.
- The approval limit of each apartment where it is not ₪500.
- Which apartments are still in their warranty period, and the contractor's contact for each.
- One to two hours a week of Li's time for testing and feedback.

## 9. How we'll know it works (from the spec)
- Answers to test questions about the contracts match what the contracts say.
- A fault goes from open to closed with nothing recorded on the side.
- Li handles a fault alone, without needing Tal.

## 10. Calls I made after the builder check (check these)
1. **A vendor link is out.** Vendors get a prepared WhatsApp message. Voice was out until 2026-12-21; the 20.12 document puts it in.
2. **Alerts and reminders appear inside the app only:** on the bell at the top of every screen, on the morning screen and on the apartment card. No email and no push. The option notice date is pulled from the contract, and Li confirms it.
3. **Contracts:** one current lease per apartment. A lease has many documents (the contract and its addenda) and one or more tenants. Guarantees are a table: type (cheque, bank guarantee, promissory note, deposit, other), amount, and a returned yes/no.
4. **Warranty (bedek):** a start date, an end date, and the contractor's name and phone on the apartment. A fault opened inside that period is flagged and shows the contractor. There is no insurance-policy type.
5. **Owner approval:** a fault has an estimated cost. Above the apartment's limit, the fault's status is "ממתין לאישור בעלים" from the moment the cost is saved until the approval is recorded (date, note). It then goes back to the stage it was in. Raising the cost after an approval asks for a new one. The status does not stop them from writing to the vendor or setting a time.
6. **Closing a fault:** vendor cost, who pays (owner, tenant or Fliter), and the amount charged to the owner. Profit is the amount charged minus the vendor cost, plus the commission from the vendor, and only Tal and Li see it. A vendor can have a usual commission in percent; it fills in the amount at close, and can be changed there. A management fee is an amount in ₪ per month on the apartment.
7. **Tenant link:** a category list, a description, up to 5 photos (no video), and this tenant's own faults. The link stops working when the lease is marked ended, and it can be regenerated.
8. **Initial data:** Li uploads all contracts at once. The system reads each one and puts it in a review queue, and Li approves them one by one; an apartment exists only after its contract is approved. Vendors are added by hand or pasted as a list.
