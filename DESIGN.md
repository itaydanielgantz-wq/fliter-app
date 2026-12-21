# Fliter design rules

> 21.12.2026 (afternoon): Itay chose a **DoorLoop-style navy and blue** look (Heebo at first, Open Sans Hebrew since the evening), replacing the green Behance
> look of the morning. The **workflow** stays DoorLoop's (one dashboard for the whole portfolio, each list with one next
> step). The **brand** is Fliter's own house logo (fliter.co.il), white on the navy menu and recolored navy on light
> backgrounds (`public/brand/`). Nothing from DoorLoop's brand, name or assets is used. The Stage A scope is unchanged:
> no collection, payments, expenses or financial reports.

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
| `--color-navy-900` | `#162050` | The side menu background and main headings (white text 15.5:1). |
| `--color-navy-800` | `#182C4C` | Body text (`--color-text`). |
| `--color-navy-600` | `#2F3E83` | Active menu item fill and menu hover (white text 9.8:1). |
| `--color-on-navy-muted` | `#C8CEE0` | Menu words on navy (9.9:1). |
| `--color-primary` | `#1665D8` | Primary buttons (white text 5.4:1), links and text accents (`--color-accent-strong`). |
| `--color-primary-hover` | `#1254B5` | Primary button hover. |
| `--color-brand-blue` | `#3185FC` | Bright blue: focus ring, the active menu bar, this month's chart bar. **Never text** (white on it is only 3.6:1). |
| `--color-accent` | `#DBEAFF` | Light blue: selected chips, chart bars, the phone tab's active pill. |
| `--color-accent-soft` | `#F3F8FF` | Table header, soft tints. |
| `--color-on-accent` | `#162050` | Navy text on light blue (12.7:1). |
| `--color-ending` | `#F5A524` | Amber: "lease ending" in the donut (decorative; always next to words). |
| `--color-purple` | `#748AFC` | Second chart series, "vacant" in the donut. |
| `--color-bg` | `#FAFAFA` | Page background. |
| `--color-surface` | `#FFFFFF` | Cards, tables, top bar, search field. |
| `--color-border-soft` / `--color-border` | `#ECEEF5` / `#DDE3EE` | The 1px line around cards / dividers inside them. |
| `--color-border-strong` | `#7A849E` | Input borders (3.7:1, non-text). |
| `--color-heading` | `#162050` | Page and card titles. |
| `--color-text-muted` | `#595959` | Labels and helper text (7:1 on white). |
| `--color-danger` | `#C2185B` | Pink: overdue, urgent, destructive. |
| `--color-success` | `#00764A` | Success text. |
| `--color-whatsapp` | `#1F7A45` | The WhatsApp button (white text 5.4:1). |

Focus ring: 2px white then 2px `#3185FC`. All text/background pairs meet WCAG AA (4.5:1).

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
Radii: `--radius-sm` 6, `--radius-md` 8 (buttons, inputs, menu items), `--radius-lg` 16 (cards, tables, KPI cards),
`--radius-pill` (chips, status labels, the search field).
Controls: `--control-height` 48px for buttons and inputs. Cards: white, `1px solid var(--color-border-soft)`,
soft shadow `--shadow-card` (hover on a link card: `--shadow-raised`), 24px padding, 16px gaps between cards.
Focus: `--focus-ring` (bright blue).

## Components (classes in `app/globals.css`)

- **Buttons:** `.btn` plus one of `.btn-primary` (blue fill, the one main action per screen), `.btn-secondary` (white, blue border and text),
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
  `aria-current="true"` (light-blue fill, blue border). Used for the vendor book's trade filter.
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
    <BrandMark onDark/> <MenuToggle/>
    <a class="menu-link" href="/" aria-current="page">לוח בקרה</a> …
    <div class="menu-user"><span class="avatar">ל</span> name · יציאה</div>
  </nav>
  <div class="app-body">
    <header class="topbar">breadcrumbs · search · "+ חדש" · bell</header>
    <main class="app-main">…</main>
  </div>
</div>
```

The menu is a **navy full-height column** (260px). Words are light gray on navy; the current page's link has
`aria-current="page"`, a `--color-navy-600` fill and a 3px bright-blue bar on its inline-end edge. "כיווץ התפריט"
(`MenuToggle`) collapses it to 72px (icons only, the house icon in place of the logo; every link keeps its word for
screen readers) and remembers the choice in the `fliter-menu` cookie. The avatar with the user's initial, the name and
"יציאה" sit at the bottom. Content is capped at 1440px.

**Top bar** (`.topbar`, white, 64px, bottom border): breadcrumbs on the start side (`nav aria-label="מיקום"`:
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

1. **Page header:** "לוח בקרה" with today's date; "חוזה חדש" (secondary) and "פתיחת תקלה" (primary).
2. **KPI row** (`nav.kpi-row.dash-kpis`, aria-label "מספרים על התיק"), 4 link cards with an icon: תפוסה (percent, a
   progress bar, "X מתוך Y דירות מושכרות"), שכר דירה צפוי החודש (with the change from last month), לקראת סיום חוזה,
   תקלות פתוחות (`.kpi-alert` when a new fault waits). 4 across, 2 across under 1100px, 1 under 360px.
3. **דורש טיפול עכשיו** (`#home-urgent`, full width, a pink inline-start edge `.dash-urgent` while it has rows): a new
   fault untouched for 24 hours, a fault waiting for the owner's approval, a lease at 90/60 days whose renewal isn't
   settled (`lib/dashboard/attention.ts`). "לטפל היום" then skips the faults listed here.
4. **Row 2** (`.dash-row-2-1`, 2fr / 1fr): "הכנסה צפויה לפי חודש" (12 light-blue bars, the last 6 on a phone, this month bright blue, labels in
   thousands with the caption "באלפי ₪") and "התיק שלך: N דירות" (a donut, `role="img"`, with a legend in words:
   מושכרות / לקראת סיום חוזה / פנויות).
5. **Row 3** (`.dash-row-3`, 3 columns; 2 under 1280px with the last one full width; 1 under 1024px): "לקראת סיום חוזה",
   "בחיפוש שוכרים", "לטפל היום" (new faults, waiting for the owner, visits today, then the longest open, at most 8).
   Each row (`.dash-list`): what (bold address + muted detail), a status pill with words, one small button.
6. **פעילות אחרונה** (`.timeline`): the last 6 fault events with date and time.

The dashboard is built from separate cards so more can be added later (for example tenant leads
from the posting module, or management fees once a lease has that field).
