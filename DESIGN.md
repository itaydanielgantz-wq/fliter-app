# Fliter design rules

> 21.12.2026 (night): Itay sent a new reference, a **light glassy ops dashboard**
> (`docs/design-reference/2026-12-21-ops-dashboard.png`), and called it the current design. It replaces the navy
> DoorLoop look: monochrome ink on frosted white panels, black pill buttons, one lime accent for "good", a giant hero
> number with a dot chart, a "needs you" queue and a work list with status pills. The **workflow** stays (one dashboard
> for the whole portfolio, each list with one next step), and so do the Hebrew RTL, Open Sans Hebrew and Fliter's own
> house logo (recolored ink, `public/brand/fliter-logo-ink.png`; the white original stays for dark backgrounds).
> Nothing from the reference's brand or words is used. The Stage A scope is unchanged.

The tokens live as CSS custom properties in `:root` of `app/globals.css`. Use the token, never a raw value.
**Theme rule:** every color, border and shadow is a token, so a dark theme can be added later by overriding the
tokens only (for example under `[data-theme="dark"]`), without touching a component. No dark theme is built yet.

## Principles

- Hebrew, right-to-left everywhere: `<html lang="he" dir="rtl">`. No English or left-to-right strings on screen.
- Use logical CSS properties (`margin-inline-start`, `border-inline-end`, `inset-block-start`, `text-align: start`), never `left`/`right`.
- Numbers that must read left-to-right inside Hebrew text (phones, amounts, dates) go in `<span class="ltr">`.
- Li is a self-described technophobe: every action is a button **with words** (no icon-only buttons), big targets (48px), high contrast, little on screen at once.
- Status is shown by a colored label **with its text**, never by color alone.

## Colors

| Token | Value | Use |
|---|---|---|
| `--color-ink` / `--color-primary` | `#111111` | Primary buttons (black pills, white text 19:1), headings, the current menu item's icon and words. |
| `--color-primary-hover` | `#2B2B2B` | Primary button hover. |
| `--color-brand-blue` | `#111111` | Kept name: the focus ring. |
| `--color-accent` | `#E6E8EB` | Light gray: selected chips, the phone tab's active pill. |
| `--color-accent-soft` | `#F2F3F5` | Table header, soft tints, the "tap registered" tint. |
| `--color-accent-strong` | `#111111` | Links and text accents (underlined). |
| `--color-lime` / `--color-on-lime` | `#C8F36E` / `#1D3300` | "Good" pills: the trend chip, the count chips beside card titles (13:1). |
| `--color-lime-dot` | `#7CC417` | This month in the dot chart and the legend dot (decorative, always with words). |
| `--color-ending` | `#F5A524` | Amber: "lease ending" in the donut (decorative; always next to words). |
| `--color-purple` | `#A3A8B0` | Kept name: gray, "vacant" in the donut. |
| `--color-bg` | `#E8EAED` | Page background, with two soft white radial glows (`body`). |
| `--color-glass` / `--color-glass-strong` | white at 70% / 86% | Cards, panels, the menu / the hero, with `--glass-blur` (`backdrop-filter`). |
| `--color-surface` | `#FFFFFF` | Inputs, popovers, queue cards, the current menu item's pill. |
| `--color-border-soft` | white at 90% | The bright rim around glass cards. |
| `--color-border` | `#E1E3E7` | Dividers inside cards and tables, secondary button borders. |
| `--color-border-strong` | `#8A8F98` | Input borders (3.3:1, non-text). |
| `--color-text` / `--color-heading` | `#141414` / `#0B0B0B` | Body text / titles. |
| `--color-text-muted` | `#5B6069` | Labels and helper text (6.4:1 on white, 5.3:1 on the background). |
| `--color-danger` | `#C2185B` | Pink: overdue, urgent, destructive. |
| `--color-whatsapp` | `#1F7A45` | The WhatsApp button (white text 5.4:1). |

Status label colors are unchanged (red new, orange with vendor, blue scheduled, green closed: the plan's rule).
Focus ring: 2px white then 2px ink. All text/background pairs meet WCAG AA (4.5:1).
`--font-mono` (system monospace) is for numbers, times and counts only, never Hebrew words.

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

- **Buttons:** `.btn` plus one of `.btn-primary` (black pill, the one main action per screen), `.btn-secondary` (white pill, light gray border, ink text),
  `.btn-danger` (red outline), `.btn-whatsapp` (green, for "שלח בוואטסאפ"; show "נפתח בוואטסאפ" next to it).
  Disabled: the `disabled` attribute or `aria-disabled="true"`, with the reason in text next to it (for example "חסר טלפון").
  Group with `.btn-row`; `.btn-sm` for row buttons inside dashboard lists.
- **Confirm before a step that can't be undone:** `ConfirmButton` (native `<dialog>`, navy backdrop): a title, one line of
  text, a confirm button that names the action ("כן, לסיים את החוזה") and "ביטול". Used for ending a lease and for
  cancelling a contract draft.
- **Loading:** `app/loading.tsx` shows `.skeleton` blocks in the shape of the screen (soft shimmer, off under reduced motion).
- **Views:** `.segmented` (a "תצוגה" nav with two links, `aria-current` on the chosen one). Faults: טבלה / לוח לפי שלבים
  (`?view=board`, `.board`: 4 status columns, cards link to the fault; no drag and drop, because each stage has its own
  step). Apartments: טבלה / כרטיסים (`?view=cards`, `.property-cards`). Table headers are sticky.
- **Card:** `.card`, title `.card-title`.
- **Table:** `<div class="table-wrap"><table class="table">`. Add `.table-stack` to turn rows into stacked cards under 768px;
  each `<td>` then needs `data-label="<column name>"`.
- **Form field:** `<div class="field"><label>…</label><input class="input">` (also `.select`, `.textarea`),
  hint `.field-hint`, error `.field-error`. A field the AI did not find gets `.field-missing` on `.field` and the hint "לא נמצא".
- **Notice:** `.notice`, `.notice-warning`, `.notice-error` (blue/amber/pink bar on the inline-start side).
- **Filter chips:** `<nav class="chip-row" aria-label="…">` with `<a class="chip">` links; the selected one has
  `aria-current="true"` (black fill, white text). Used for the vendor book's trade filter.
  For a choice in a form, use `<label class="chip chip-choice"><input type="radio">…</label>` (the checked one gets the same
  blue tint). Used for the tenant link's fault category. A file picker hides the native input (`.visually-hidden`) and shows
  a `<label class="btn btn-secondary file-pick">` with Hebrew words instead.
- **KPI card:** `<nav class="kpi-row" aria-label="…">` with `<a class="kpi reveal" style="--i:N">` cards, each holding
  `.kpi-label` (Hebrew, bold, two lines reserved), `.kpi-value` (44px bold number, `--color-text`, 17.2:1 on white) and
  `.kpi-link` (blue text, "לרשימה" / "לפירוט למטה"). The whole card is the link. `.kpi-alert` (new faults waiting) shows
  the number in the "new" pink with a pink border. See the Dashboard section for the row's layout.
- **Search results:** `.card` groups with a `<ul class="result-list">`; trade links use `.chip.chip-sm`.
- **Helpers:** `.muted`, `.ltr`, `.visually-hidden`, `.stack`, `.grid-2`, `.page-header`.

## Status labels

`<span class="status status-<value>">טקסט</span>` — a pill with a colored dot, text and border. The class suffix
is the fault status value from the database.

| Status | Class | Meaning | Text / background |
|---|---|---|---|
| new | `.status-new` | Pink: new fault | `#C2185B` on `#FFE4F0` |
| with_vendor | `.status-with_vendor` | Amber: with the vendor | `#8A5A00` on `#FEF3DC` |
| scheduled | `.status-scheduled` | Blue: visit scheduled | `#1254B5` on `#DBEAFF` |
| closed | `.status-closed` | Green: closed | `#00764A` on `#E0F8EC` |

Contract drafts (review queue) reuse the same colors: `.status-draft-failed` (pink, "נכשל"),
`.status-draft-ready` (amber, "מוכן לבדיקה"), `.status-draft-waiting` (blue, "ממתין").

Apartment status: `.status-occupied` (green, "מושכרת") and `.status-vacant` (blue, "פנויה").
Lease renewal (`.status-renewal-<status>`): asked (blue, "נשלחה הודעה לשוכר"), renewing (amber, "מחדשים"),
signed (green, "החידוש נחתם"), not_renewing (gray, "לא מחדשים"). The apartment card's "חידוש חוזה" section
(`#renewal`) shows from 90 days before the end: the drafted WhatsApp message per tenant, then "מה השוכר ענה?" buttons.
Fault urgency (`.status-urgency-<urgent|normal|low>`): pink "דחוף", blue "רגיל", gray "יכול לחכות". It is set only
when Li confirms the ticket's "הצעת מיון" (AI triage: category, urgency, vendor, a line for the vendor message, and why;
always labelled as a suggestion that can be wrong). After she confirms, the vendor step opens with that vendor and line.
Lease reminders: `.status-reminder` (amber, coming up) and `.status-reminder-overdue` (pink, the option notice date passed: "עבר").
Wrap several labels in `.status-row`.

Contract Q&A citations: `<blockquote class="quote">` (blue bar on the inline-start side, muted fill) followed by "עמוד N".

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
status (תקלות חדשות, אצל ספק, נקבע מועד), each with its status dot and count, linking to the filtered fault list. "כיווץ התפריט"
(`MenuToggle`) collapses it to 72px (icons only, the house icon in place of the logo; every link keeps its word for
screen readers) and remembers the choice in the `fliter-menu` cookie. The avatar with the user's initial, the name and
"יציאה" sit at the bottom. Content is capped at 1440px.

**Top bar** (`.topbar`, transparent over the background, 64px): breadcrumbs on the start side (`nav aria-label="מיקום"`:
לוח בקרה › current screen, not on the dashboard itself); on the end side the search form (`role="search"`, GET to
`/search?q=`), "+ חדש" (a `popover` menu: תקלה חדשה, חוזה חדש, שאלה על חוזה) and the bell (a link to the new faults,
with the number). The page title is below it, in the page header. Breadcrumbs, "+ חדש" and the bell are desktop only.

**Mobile (Tal, under 768px; must work at 375px):** the side menu gives way to a **tab bar fixed at the bottom**
(`.tabbar`, in thumb reach, above the iPhone home bar via `env(safe-area-inset-bottom)`). The top bar keeps the brand
on one row, then the search row. Content padding drops to 16px and clears the tab bar, `.grid-2` becomes
one column, KPI cards go 2 per row, page-header actions stack, buttons in a `.btn-row` go full width, and `.table-stack`
tables become one card per row.

## Navigation

One list of screens (`lib/nav/menu.ts`), one icon per screen (`components/Icon.tsx`), and the same Hebrew words
everywhere: Li's desktop menu, Tal's phone tab bar and the tenant link. An icon never stands alone.

| Screen | Icon | Desktop menu | Phone |
|---|---|---|---|
| לוח בקרה | home | yes | tab |
| דירות | building | yes | tab |
| תקלות | wrench | yes | tab (with the new-fault number) |
| שאלה על חוזה | question | yes | tab |
| ספקים | people | yes | in "עוד" |
| חוזה חדש | file-plus | yes | in "עוד" |

- **You are here:** the current screen's link has `aria-current="page"` and a `.nav-indicator` behind it (navy-600 fill
  with the blue bar in the desktop menu; a light-blue pill behind the icon on a tab, with the word in bold dark text). The indicator has one
  shared view-transition name, so it **glides** from the old tab to the new one (0.32s, `cubic-bezier(0.32, 0.72, 0, 1)`).
  A sub-page lights its screen's tab (`/tickets/new` → תקלות). A screen inside "עוד" lights the "עוד" tab.
- **The tap registered:** every link and button gives a little when pressed (`scale(0.97)`, 0.16s). While a dynamic
  screen loads, the pressed link shows a soft blue tint (`.nav-pending`, after 80ms so fast loads don't flash).
- **New faults:** the תקלות link carries `.nav-badge`, the number of new faults in the "new" pink; the same number in words
  sits in a visually hidden span next to the link (outside it, so the link's name stays "תקלות").
- **Tab bar** (`.tabbar`, `.tab`): 5 equal columns, 60px+ tall, icon above its word (14px). The 5th tab "עוד" opens a
  bottom sheet (`.sheet`, the HTML `popover`: closes on outside tap or Escape, no JavaScript): ספקים, חוזה חדש,
  "ייצוא כל הנתונים", the user's name with "יציאה", and "סגירה". The sheet slides up (0.32s) over a soft dim.
- **Tenant link** (`.phone-page`): the same phone language on a page of its own: a slim sticky white header with the
  brand, the cards, and the same tab bar (`.tabbar-always`, `SectionTabs`) for its two sections "פתיחת תקלה" and
  "התקלות שלי". A tap scrolls to the section; the blue pill follows the section on screen (`aria-current="location"`).

## Motion

Cards enter in reading order with a short rise: `.reveal` on a card plus `style="--i:N"` (0, 1, 2… in reading order).
Opacity 0→1, `translateY(26px)`→0, `scale(.985)`→1, 0.8s, expo-out (`--ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1)`),
each card delayed `--i × 60ms` (`--reveal-stagger`). CSS only, no animation library. Only on the first load: after the first move between screens `<html data-navigated>`
is set (`NavigatedFlag`) and cards no longer rise in, so switching tabs never feels slow. Nothing moves while Li works.

**Between screens** (React `<ViewTransition>` in `AppShell`): the old page fades out in 0.12s, the new one fades in and
settles 8px in 0.24s (expo-out). The menu stays put; only the indicator glides. Browsers without view transitions
just switch. Under `prefers-reduced-motion: reduce` there is no animation at all (no rise, no glide, no crossfade, no press,
no sheet slide) and everything shows at once. Use it on the
main cards of a page (KPI cards, section cards, result groups), not on rows, buttons or form fields.

**Standalone pages** (login, tenant link): `.auth-page` centers one `.auth-card` (max 420px).


## Dashboard (לוח בקרה)

The first screen is the **portfolio**, not a to-do list: Li manages 100+ apartments that bring in money.
Only figures derived from existing data (no collection or invoices). Order, top to bottom:

1. **Page header** (`.dash-header`): a small eyebrow "פליטר / לוח בקרה", "לוח בקרה" big (44px), today's date and the
   time in mono; "חוזה חדש" (secondary pill) and "+ פתיחת תקלה" (black pill).
2. **Hero** (`section.hero#home-chart`, "הכנסה צפויה לפי חודש", glass-strong, 28px radius):
   - on the start side, the KPI nav (`nav.hero-kpis.dash-kpis`, aria-label "מספרים על התיק"): "שכר דירה צפוי
     החודש" as the giant number (light weight, up to 88px), the lime trend chip "▲ N% לעומת החודש שעבר", then three
     rows with dotted leaders and mono numbers: תפוסה, לקראת סיום חוזה, תקלות פתוחות (red number via `.kpi-alert`
     while a new fault waits). Each is a link to its list.
   - on the end side, the **dot chart** (`ol.income-chart.dot-chart`): one column of 10 dots per month, filled up to
     its share of the best month; this month in lime with a black value tag. Oldest to newest from the left; the last
     6 months on a phone. Each month keeps its amount for screen readers.
   - under both, the **strip** (`.hero-strip`): the first item of "דורש טיפול עכשיו" in one sentence, with a black
     "לרשימה" button.
3. **Work row** (`.dash-row-work`, 1.6fr / 1fr; stacked under 1100px):
   - **לטפל היום** (`#home-todo`, lime count chip): new faults, waiting for the owner, visits today, then the longest
     open, at most 8. Each row: a wrench tile, the address + muted detail, a strip of 14 day bars (one per day open,
     red from 7 days; hidden from 1101 to 1360px and on a phone) with "N ימים", the status pill, "לתקלה".
   - **דורש טיפול עכשיו** (`#home-urgent`, lime count chip): a queue of white cards (`.queue-item`): a small kind
     line (תקלה חדשה / אישור בעל הדירה / חידוש חוזה, with hours or days), the address, the detail, then the status
     pill and one black button. Items come from `lib/dashboard/attention.ts`; "לטפל היום" skips the faults listed here.
4. **Row 3** (`.dash-row-3`): "לקראת סיום חוזה", "בחיפוש שוכרים", "התיק שלך: N דירות" (a donut, `role="img"`, with a
   legend in words; donut and legend side by side when the card is 520px or wider).
5. **פעילות אחרונה** (`.timeline`): the last 6 fault events with date and time.

The dashboard is built from separate cards so more can be added later (for example tenant leads
from the posting module, or management fees once a lease has that field).
