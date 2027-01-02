# Fliter design rules

> 21.12.2026 (night): Itay sent a new reference, a **light glassy ops dashboard**
> (`docs/design-reference/2026-12-21-ops-dashboard.png`), and called it the current design. It replaces the navy
> DoorLoop look: monochrome ink on frosted white panels, lime pill buttons, gray glass statuses, a giant hero
> number with a dot chart, a "needs you" queue and a work list with status pills. The **workflow** stays (one dashboard
> for the whole portfolio, each list with one next step), and so do the Hebrew RTL, Open Sans Hebrew and Fliter's own
> house logo (recolored ink, `public/brand/fliter-logo-ink.png`; the white original stays for dark backgrounds).
> Nothing from the reference's brand or words is used. The Stage A scope is unchanged.

The tokens live as CSS custom properties in `:root` of `app/globals.css`. Use the token, never a raw value.
**Theme rule:** every color, border and shadow is a token, so a dark theme can be added later by overriding the
tokens only (for example under `[data-theme="dark"]`), without touching a component. The night theme does exactly that.

## Principles

- Hebrew, right-to-left everywhere: `<html lang="he" dir="rtl">`. No English or left-to-right strings on screen.
- Use logical CSS properties (`margin-inline-start`, `border-inline-end`, `inset-block-start`, `text-align: start`), never `left`/`right`.
- Numbers that must read left-to-right inside Hebrew text (phones, amounts, dates) go in `<span class="ltr">`.
- Li is a self-described technophobe: every action is a button **with words** (no icon-only buttons), big targets (48px), high contrast, little on screen at once.
- Status is shown by a colored label **with its text**, never by color alone.

## Colors

**Black, gray and lime green only** (Itay, 21.12.2026). No orange, amber or blue anywhere. One exception (Itay, same
night): the small **red light** (`--color-alert`, glowing) on a status that needs attention. Never red text, borders or fills.

| Token | Day | Night | Use |
|---|---|---|---|
| `--color-ink` / `--color-on-ink` | `#111111` / white | `#ECECEE` / `#141517` | Headings, links, filled dots. Flips to light gray at night. |
| `--color-bg` | `#E8EAED` | `#202225` | Page background, with two soft glows. |
| `--color-glass`, `-strong`, `-soft` | white, translucent | gray, translucent | Cards, menu / hero / user box, with `--glass-blur`. |
| `--color-surface` | white | `#303338` | Inputs, popovers, queue cards. |
| `--color-text` / `--color-text-muted` | `#141414` / `#5B6069` | `#E4E5E8` / `#B8BCC3` | Body / helper text. |
| `--color-lime` / `--color-on-lime` | `#C8F36E` / `#1D3300` | same | **Every action button** (`.btn-primary`, `.btn-whatsapp`, with `--lime-glow`), count chips, the stat buttons' arrow. |
| `--color-lime-dot` | `#7CC417` | `#C8F36E` | Dots, and "rented" in the donut (ending = ink, vacant = gray). Darker by day so it shows on white. |
| `--color-chart-on` / `-off` | dark / faint gray | light / faint gray | Dot chart and day bars. |

**A status is read, a button is pressed, and they never look alike:** every status is the same gray glass pill; every
action is a glowing lime button. The same status or action looks the same on every screen. See "Status labels".

**Night mode:** `<html data-theme="light|dark">`, set by the server from the `fliter-theme` cookie (`lib/theme/theme.ts`;
no cookie = day). `ThemeToggle` ("מצב לילה" / "מצב יום") sits in the side menu and in the phone's "עוד" sheet.
The dark block in `app/globals.css` overrides tokens only. Never write a raw color in a component.

## Type

Font: **Open Sans Hebrew** for everything (fliter.co.il's font; 21.12.2026 evening, from the files Itay sent),
self-hosted with `next/font/local` from `app/fonts/open-sans-hebrew/` (WOFF, weights 300/400/700/800, Apache 2.0).
`--font-sans` is `--font-open-sans-hebrew`, then Heebo as a fallback for characters these files lack (the ₪ sign);
`--font-heading` is the same. There is no 500/600 file: medium text renders at 400 and semibold at 700.

| Token | Size | Use |
|---|---|---|
| `--text-xs` | 14px | Captions, table meta |
| `--text-sm` | 16px | Labels, secondary text, status labels, table headers |
| `--text-base` | 18px | Body, table cells, inputs, buttons (the default) |
| `--text-lg` | 22px | Card titles, `h3` |
| `--text-xl` | 28px | Page titles (`.page-header h1`), `h2` |
| `--text-2xl` | 36px | `h1` on standalone pages (login, tenant link) |

Weights: 400 regular, 500 medium (menu), 700 bold (headings, buttons, labels). Line height 1.6 body, 1.25 headings.

## Spacing and shape

4px base: `--space-1` 4, `--space-2` 8, `--space-3` 12, `--space-4` 16, `--space-5` 24, `--space-6` 32, `--space-7` 48.
Radii: `--radius-sm` 6, `--radius-md` 8 (inputs), `--radius-lg` 20 (cards, tables, queue cards),
`--radius-xl` 28 (the hero, the menu panel, dashboard panels), `--radius-pill` (buttons, menu items, chips, status labels, the search field).
Controls: `--control-height` 48px for buttons and inputs. Cards: frosted glass (`--color-glass` + `--glass-blur`),
`1px solid var(--color-border-soft)`, soft two-layer shadow `--shadow-card` (hover on a link card: `--shadow-raised`),
24px padding, 16px gaps between cards. Focus: `--focus-ring` (ink).

## Components (classes in `app/globals.css`)

- **Buttons:** `.btn` plus one of `.btn-primary` (glowing lime pill: every action, in lists too; since 28.12.2026 it swells a little under the pointer and gives when pressed, see "Glass"), `.btn-secondary` (white pill, light gray border, ink text),
  `.btn-danger` (red outline), `.btn-whatsapp` (green, for "שלח בוואטסאפ"; show "נפתח בוואטסאפ" next to it).
  Disabled: the `disabled` attribute or `aria-disabled="true"`, with the reason in text next to it (for example "חסר טלפון").
  Group with `.btn-row`; `.btn-sm` for row buttons inside dashboard lists.
- **Confirm before a step that can't be undone:** `ConfirmButton` (native `<dialog>`, navy backdrop): a title, one line of
  text, a confirm button that names the action ("כן, לסיים את החוזה") and "ביטול". Used for ending a lease and for
  cancelling a contract draft.
- **Loading:** `app/loading.tsx` shows `.skeleton` blocks in the shape of the screen (soft shimmer, off under reduced motion).
- **Views:** `.segmented` (a "תצוגה" nav with two links, `aria-current` on the chosen one). Faults: טבלה / לוח לפי שלבים
  (`?view=board`, `.board`: 5 status columns, a long status wraps inside its pill, cards link to the fault; no drag and drop, because each stage has its own
  step). Apartments: טבלה / כרטיסים (`?view=cards`, `.property-cards`; the top of a card is the
  apartment's cover photo, or the building icon when it has none). Table headers are sticky.
- **Card:** `.card`, title `.card-title`.
- **Table:** `<div class="table-wrap"><table class="table">`. Add `.table-stack` to turn rows into stacked cards under 768px;
  each `<td>` then needs `data-label="<column name>"`.
- **Form field:** `<div class="field"><label>…</label><input class="input">` (also `.select`, `.textarea`),
  hint `.field-hint`, error `.field-error`. A field the AI did not find gets `.field-missing` on `.field` and the hint "לא נמצא".
- **Notice:** `.notice`, `.notice-warning`, `.notice-error` (bar on the inline-start side).
- **Filter chips:** `<nav class="chip-row" aria-label="…">` with `<a class="chip">` links; the selected one has
  `aria-current="true"` (black fill, white text). Used for the vendor book's trade filter.
  For a choice in a form, use `<label class="chip chip-choice"><input type="radio">…</label>` (the checked one gets the same
  blue tint). Used for the tenant link's fault category. A file picker hides the native input (`.visually-hidden`) and shows
  a `<label class="btn btn-secondary file-pick">` with Hebrew words instead. No picker forces the
  camera, except "צילום עמוד" on "חוזה שכירות חדש" (`capture="environment"`, Itay 2.1.2027).
- **Leaving before saving:** `LeaveGuard` (`components/LeaveGuard.tsx`) opens the same dialog as the screen's "ביטול" when
  a link, the search, "יציאה" or the back button would leave it. Used on "בדיקת חוזה" and on "חוזה שכירות חדש". A link that
  loses nothing ("חזרה לרשימה") gets `data-leave-ok`.
- **KPI card:** `<nav class="kpi-row" aria-label="…">` with `<a class="kpi reveal" style="--i:N">` cards, each holding
  `.kpi-label` (Hebrew, bold, two lines reserved), `.kpi-value` (44px bold number, `--color-text`, 17.2:1 on white) and
  `.kpi-link` (blue text, "לרשימה" / "לפירוט למטה"). The whole card is the link. `.kpi-alert` (new faults waiting) shows
  the number in the "new" pink with a pink border. See the Dashboard section for the row's layout.
- **Choosing an apartment:** always `ApartmentPicker` (`components/ApartmentPicker.tsx`), never a native select: a field with a
  search icon; typing a street or a tenant's name narrows the list under it (`role="combobox"`, arrows, Enter, Escape).
  Before typing, the last searches that fit an apartment are on top of the list, under "חיפושים אחרונים". Used in
  "שאלה על חוזה", "תקלה חדשה", the fault filter, the voice sheet and the contract screens. The labels come from
  `loadApartmentOptions` / `apartmentOptions` (`lib/properties/apartment-options.ts`): address, tenants, and, only between
  apartments that would look the same, one more detail (floor, rooms, size, owner, then "רשומה 1 מתוך 2"). No two are alike.
- **Address:** always `formatAddress` (`lib/properties/address.ts`): "רחוב מספר, דירה X, עיר"; the floor when there is no flat number.
- **"לאיזו דירה?":** `ApartmentSelect` (`components/ApartmentSelect.tsx`), the same picker with "דירה חדשה
  שעוד לא ברשימה" on top. Every contract has one: per file on "חוזה שכירות חדש" (`.upload-list`, guessed from the file name when it names
  exactly one apartment), and first on "בדיקת חוזה". A file for an apartment that has a contract is its addendum.
- **Search results:** `.card` groups with a `<ul class="result-list">`; trade links use `.chip.chip-sm`.
- **Helpers:** `.muted`, `.ltr`, `.visually-hidden`, `.stack`, `.grid-2`, `.page-header`.

## Status labels

`<span class="status status-<value>">טקסט</span>`: one gray glass pill for all of them (`--color-status-glass`), day and
night. The words carry the meaning; only the small light before them changes. No per-status backgrounds or borders.

| Light | Token | Statuses |
|---|---|---|
| Red, glowing: needs attention | `--color-alert`, `--alert-glow` | `new`, `awaiting_owner`, `vacant` (no income), `attention`, `todo-new`, `todo-owner`, `reminder-overdue`, `renewal-not_renewing`, `urgency-urgent`, `draft-failed` |
| Lime: good | `--color-lime-dot` | `closed`, `occupied`, `renewal-signed` |
| White: everything else | `--color-lamp` | `with_vendor`, `scheduled`, `reminder`, `todo-today`, `todo-open`, `renewal-asked`, `renewal-renewing`, `urgency-normal`, `urgency-low`, other drafts |

`.status-attention` is for a reason to act that is not a database status: "עוד לא פנו לשוכר", "אין תשובה מהשוכר", "תקלה חוזרת", "לא טופלה שבוע".
The light is steady, it does not blink. Beside a count of zero (`.is-empty`: a board column, the menu) it stays white. The menu's "עכשיו" dots follow the same colors.

The apartment card's "חידוש חוזה" section (`#renewal`) shows from 90 days before the end: the drafted WhatsApp message per
tenant, then "מה השוכר ענה?" buttons. Fault urgency (`.status-urgency-<urgent|normal|low>`) is set only
when Li confirms the ticket's "הצעת מיון" (AI triage: category, urgency, vendor, a line for the vendor message, and why;
always labelled as a suggestion that can be wrong). After she confirms, the vendor step opens with that vendor and line.
Wrap several labels in `.status-row`.

Contract Q&A citations: `<blockquote class="quote">` (blue bar on the inline-start side, muted fill) followed by "עמוד N" (a Word file has no pages, so only the clause).

Card facts (label / value pairs): `<dl class="facts"><dt>…</dt><dd>…</dd></dl>`.
Photo thumbnails: `<ul class="photo-grid"><li><a><img></a></li></ul>` (square tiles, wraps at 375px).

Repeatable form rows (tenants, guarantees): `<fieldset class="repeat-row"><legend>דייר 1</legend>…</fieldset>`.

## Layout

**Desktop shell (Li, built for 1280px; works from 768px):**

```html
<div class="app-shell" data-menu-collapsed?>
  <nav class="app-menu" id="app-menu" aria-label="תפריט ראשי">  <!-- the RIGHT side in RTL -->
    <BrandMark/> <MenuToggle/>
    <a class="menu-link" href="/" aria-current="page">לוח בקרה</a> …
    <div class="menu-user"><span class="avatar">ל</span> name · יציאה</div>
  </nav>
  <div class="app-body">
    <header class="topbar">breadcrumbs · search · "+ חדש" · bell</header>
    <main class="app-main">…</main>
  </div>
</div>
```

The menu is a **floating frosted panel** (260px, 16px from the window edges, `--radius-xl`). Words are ink with gray
icons; the current page's link has `aria-current="page"` and a white pill with a soft shadow behind it. "דירות" shows
the number of apartments and "תקלות" the red badge of new faults. Under the links, **"עכשיו"** lists the open faults by
status (תקלות חדשות, ממתין לאישור בעלים, אצל ספק, נקבע מועד), each with its status dot and count, linking to the filtered fault list. "כיווץ התפריט"
(`MenuToggle`) collapses it to 72px (icons only, the house icon in place of the logo; every link keeps its word for
screen readers) and remembers the choice in the `fliter-menu` cookie. The avatar with the user's initial, the name and
"יציאה" sit at the bottom. Content is capped at 1440px.

**Top bar** (`.topbar`, transparent over the background, 64px): breadcrumbs on the start side (`nav aria-label="מיקום"`:
לוח בקרה › current screen, not on the dashboard itself); on the end side the search form (`role="search"`, GET to
`/search?q=`; with the cursor in it, the user's last five searches drop under it, `components/RecentSearches.tsx`; one list for every search field, started over at midnight), "+ חדש" (a `popover` menu: תקלה חדשה, דירה חדשה, חוזה שכירות חדש, ספק חדש, שאלה על חוזה) and the bell with a number.
The bell is per person: Li's counts new faults, Tal's counts faults waiting for the owner's approval. The page title is
below it, in the page header. Breadcrumbs and "+ חדש" are desktop only; on the phone the bell sits beside the search.

**Live screen** (`LiveRefresh`): the open screen refreshes every 30 seconds and when the user comes back to it, never while
a field is in use. When something new joins the user's bell, a small notice (`.alert-toast`, a red-light status, "לרשימה"
and "סגירה") appears. It works only while the app is open; nothing is pushed to a closed phone.

**Mobile (Tal, under 768px; must work at 375px):** the side menu gives way to a **tab bar fixed at the bottom**
(`.tabbar`, in thumb reach, above the iPhone home bar via `env(safe-area-inset-bottom)`). The top bar keeps the brand
on one row, then the search row. Content padding drops to 16px and clears the tab bar, `.grid-2` becomes
one column, KPI cards go 2 per row, page-header actions stack, buttons in a `.btn-row` go full width, and `.table-stack`
tables become one card per row. A `.table-sort` table keeps its column titles there, as chips over the cards.

**Sorting table** (`.table-sort`, the apartment list): every column title is a link (`.sort-link`) that sorts by its column,
and a second press turns the order around. The sorted column has `aria-sort`, ink text and one arrow; the others show two.

## Navigation

One list of screens (`lib/nav/menu.ts`), one icon per screen (`components/Icon.tsx`), and the same Hebrew words
everywhere: Li's desktop menu, Tal's phone tab bar and the tenant link. An icon never stands alone.

| Screen | Icon | Desktop menu | Phone |
|---|---|---|---|
| לוח בקרה | home | yes | tab |
| דירות | building | yes | tab |
| תקלות | wrench | yes | tab (with the new-fault number) |
| שאלה על חוזה | question | yes | tab |
| פרסום דירות | calendar | yes | "עוד" sheet |
| ספקים | people | yes | in "עוד" |
| חוזה שכירות חדש | file-plus | yes | in "עוד" |

- **You are here:** the current screen's link has `aria-current="page"` and a `.nav-indicator` behind it (navy-600 fill
  with the blue bar in the desktop menu; a light-blue pill behind the icon on a tab, with the word in bold dark text). The indicator has one
  shared view-transition name, so it **glides** from the old tab to the new one (0.32s, `cubic-bezier(0.32, 0.72, 0, 1)`).
  A sub-page lights its screen's tab (`/tickets/new` → תקלות). A screen inside "עוד" lights the "עוד" tab.
- **The tap registered:** the buttons (`.btn`) swell a little under the pointer and give when pressed (Itay, 28.12.2026, see "Glass"); everything else changes color or shadow only and never moves or changes size. While a dynamic
  screen loads, the pressed link shows a soft blue tint (`.nav-pending`, after 80ms so fast loads don't flash).
- **New faults:** the תקלות link carries `.nav-badge`, the number of new faults in a lime chip; the same number in words
  sits in a visually hidden span next to the link (outside it, so the link's name stays "תקלות").
- **Tab bar** (`.tabbar`, `.tab`): 5 equal columns, 60px+ tall, icon above its word (14px). The 5th tab "עוד" opens a
  bottom sheet (`.sheet`, the HTML `popover`: closes on outside tap or Escape, no JavaScript): ספקים, חוזה שכירות חדש,
  "ייצוא כל הנתונים", the user's name with "יציאה", and "סגירה". The sheet slides up (0.32s) over a soft dim.
- **Tenant link**: the first screen (`.auth-page`) asks only for the tenant's phone number and names no apartment or
  tenant; after a match the page opens (`.phone-page`): the same phone language on a page of its own: a slim sticky white header with the
  brand, the cards, and the same tab bar (`.tabbar-always`, `SectionTabs`) for its two sections "פתיחת תקלה" and
  "התקלות שלי". A tap scrolls to the section; the blue pill follows the section on screen (`aria-current="location"`).

## Glass

Itay, 28.12.2026: the **milky** Liquid Glass with moving buttons. `<Glass>` (`components/Glass.tsx`) goes in as the **first
child** of the element it covers, and draws it in WebGL with the third-party files in `components/liquid-glass/` (MIT, copied
as is, never edited).

| `kind` | On | Moves |
|---|---|---|
| `card` (default) | `.card`, `.hero`, `.pop-tile-button`, `.app-menu`, `.tabbar` | never |
| `frame` | `.app-shell`, from 1024px | never |
| `action` | `.btn-primary`, `.btn-whatsapp` | swells under the pointer, gives when pressed |
| `soft` | `.btn-secondary` | the same |

- Every new card and button on Li's and Tal's screens needs it (`tests/glass-hosts.test.ts` checks).
- Without it, on purpose: `.btn-danger` (keeps its red outline), tables, `.property-card` (it clips its photo), lists that open, sheets and fields (they keep the CSS
  glass), and the tenant link and the Muse page (they stay light to load).
- The code loads after the page. Until then, and on a computer without a graphics card for WebGL2 (where scrolling would
  stutter), the CSS glass of `app/glass.css` shows.
- A button that floats over the cards (`.voice-button`) carries `data-glass-skip`, so its lime does not spread into them.
- The glass reaches a few pixels past its element, so that element must not clip or scroll. A long list scrolls in a child
  (`.dash-panel-scroll`, `.app-menu-scroll`).
- It draws what is behind it, but cannot see `::before` / `::after`: the room is a real element (`.room` in `app/layout.tsx`).
- "Less motion" in the device's settings keeps the buttons still.

## Motion

Cards enter in reading order with a short rise: `.reveal` on a card plus `style="--i:N"` (0, 1, 2… in reading order).
Opacity 0→1, `translateY(26px)`→0, `scale(.985)`→1, 0.8s, expo-out (`--ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1)`),
each card delayed `--i × 60ms` (`--reveal-stagger`). CSS only, no animation library. Only on the first load: after the first move between screens `<html data-navigated>`
is set (`NavigatedFlag`) and cards no longer rise in, so switching tabs never feels slow. While Li works only the button under the pointer moves.

**Between screens** (React `<ViewTransition>` in `AppShell`): the old page fades out in 0.12s, the new one fades in and
settles 8px in 0.24s (expo-out). The menu stays put; only the indicator glides. Browsers without view transitions
just switch. Under `prefers-reduced-motion: reduce` there is no animation at all (no rise, no glide, no crossfade, no press,
no sheet slide) and everything shows at once. Use it on the
main cards of a page (KPI cards, section cards, result groups), not on rows, buttons or form fields.

**Standalone pages** (login, tenant link): `.auth-page` centers one `.auth-card` (max 420px).


## Apartment card (כרטיס דירה)

Reminders and faults are two equal tiles side by side, on the phone too (`.card-tiles`; Itay, 2.1.2027). The faults tile
(`.faults-tile`) shows open and total, with the red light when an open fault is new or waits for the owner, and is a link down
to "היסטוריית תקלות". At the bottom of the page "חזרה לתחילת העמוד" (`.to-top`) goes back up to `#page-top`, the top bar.

## Dashboard (לוח בקרה)

The first screen is the **portfolio**, not a to-do list: Li manages 100+ apartments that bring in money.
Only figures derived from existing data (no collection or invoices). Order, top to bottom:

**Glass look (22.12, `app/glass.css`, loaded after `globals.css` and winning over it):** the page is one large smoked-glass
frame over a gray living room (`public/brand/room-day.webp`, `room-night.webp`, rendered by us). The layout idea comes from
a paid component Itay pointed to; its code and pictures are not used. From 1024px the menu is a rail with each word under
its icon (no counts list, no collapse) and only the frame's inside scrolls. From 1100px the dashboard has three columns:
portfolio dial (`Dial`) and recent activity at the start, income as **bars** with repeating faults under it when there are any,
the three tiles over the diary at the end. It fits the window; the diary and the activity scroll inside their cards.
Below 1024px the cards stack in the order below. Where the list below says dots, donut or strip, read bars, dial and card.

1. **Page header** (`.dash-header`): a small eyebrow "פליטר / לוח בקרה", "לוח בקרה" big (44px), today's date and the
   time in mono. No buttons here (Itay, 22.12): a new fault or lease starts from the menu, "+ חדש" or its own screen, and
   "ייצוא כל הנתונים" is a secondary pill on the דירות screen (in "עוד" on the phone).
2. **Hero** (`section.hero#home-chart`, "הכנסה צפויה לפי חודש", glass-strong, 28px radius):
   - "שכר דירה צפוי החודש" as the giant number, a button (`IncomeFigure`) with "לפי N מתוך M חוזים פעילים" beside it. It
     opens "ממה מורכב הסכום" over the chart: the leases in the amount, the ones left out and why, and what was added,
     dropped or changed since last month. No percent against last month.
   - the **bars** (`ol.income-chart.bar-chart`): only months that were recorded (`month_rents`, migration 0017; the
     dashboard records the month it is opened in). Until there are six, the next months wait empty beside them, under
     "ההיסטוריה נבנית מהחודש". Never a past worked out from today's leases. This month is lime with a black value tag.
   - under the card, "מה חסר" (`#home-missing`, one low `PopTile` that opens upwards): each thing nobody typed in yet, how
     many out of how many, and "להשלמה" to `/properties?missing=…` or the right screen. A line goes away when it is
     filled in, and the tile with the last one (`lib/dashboard/missing.ts`).
   - קידום העסק (marketing the Fliter company itself, not an apartment) is a screen in the menu since 23.12, not a card here.
     `/promotion` lists the month's posts by week, a card for each network with "טיוטה" and a lime "העתקה". It never
     publishes.
3. **Tiles** (`.dash-tiles`, three `PopTile`s in the middle column, over the income card and as wide as it; stacked on a phone): תקלות, דירות לפני סיום חוזה, דירות פנויות. Each is a
   description and a number, with the red light when it is not zero. Hovering opens a panel over the page with the
   apartments, their state and a lime button to each; a tap or Enter opens it and keeps it open. Escape, a click outside
   or "סגירה" closes it. The tile itself never moves or grows. The description says how old or how much (the oldest
   fault, the closest lease end or the ones that have passed, the rent standing empty and on how many apartments that
   is based). A missing date or rent is named, never guessed (`lib/dashboard/tiles.ts`).
4. **לטפל היום** (`#home-todo`, lime count chip): one list of actions, the most pressing first (`lib/dashboard/todo.ts`),
   with Tal's and Li's shared diary in it. The form on top is one field and "הוספה"; the kind (משימה / פגישה / כנס), date,
   time and person open under "עוד פרטים". The groups, each shown only when it has rows:
   - "דחוף ולא טופל": urgent faults, new faults untouched for 24 hours, tasks whose day has passed, leases that have ended.
   - "היום": the diary and the visits, by the hour.
   - "מחכה לטיפול": owner approvals, new faults, faults nobody touched for a week, and the 3 soonest leases to renew ("ועוד N" for the rest).
   - "בהמשך": later diary entries; not in the count.
   A fault appears once. Each row has a status pill under its text and **one** lime button: "לטפל", "בוצע", or a message
   that opens in WhatsApp ("הודעה לבעלים", "הודעה לדייר"). After the owner's message was opened the button is "לטפל".
5. **Around them**: "התיק שלך: N דירות" (the dial: lime = running lease, ink = lease about to end, gray = vacant, with the same three in words under it), "תקלות חוזרות" (3 faults in the same field in
   90 days; hidden when there are none) and **פעילות אחרונה** (`.timeline`): the last 5 fault events.

**Voice** (`VoiceCommand`, phone only): a big lime "לדבר" pill (64px) above the tab bar, on the side away from the row buttons, opens a sheet and starts listening. The words
show while they are said, then a form with what was understood, open for changes. Only its lime button ("אישור ו...")
saves. Without a microphone the same sheet takes a typed sentence.

**Tal's screen** (`user.role === "tal"`, `.dash-top`) opens with what brings money, in this order:
1. "דירות פנויות" (`#home-empty`): the rent that stands empty each month, big, with how many apartments it is based on, the
   three longest empty with one lime button each, and a link to the rest. On a phone the amount shows without scrolling.
2. "יעד מול ביצוע החודש" (`.target-list`): expected rent, management fees and vendor commissions, each against its target
   in percent and a lime bar (no bar without a target). The target is set at `/target` and holds until it is changed.
3. "מחכים לאישור בעל הדירה" (`#home-approvals`, hidden when there are none): the message to the owner, ready in WhatsApp.
   These faults are not repeated in "לטפל היום".

Then two tiles (faults, leases ending), the diary and the hero. Li's screen has none of the three and keeps three tiles.

The dashboard is built from separate cards so more can be added later (for example tenant leads
from the posting module).

## Dates

A day on screen is always `dd/mm/yyyy`, on every screen, the tenant's and Muse's too (`dayText`, `instantDayText`, `instantText` in `lib/dates.ts`; `tests/dates-on-screen.test.ts` guards it). A date is always typed in `components/DateInput.tsx`, not in a native date field: that one follows the browser's language and shows `mm/dd/yyyy` in an English Chrome. An hour is always on a 24 hour clock and typed in `components/TimeInput.tsx`, for the same reason (AM/PM).
