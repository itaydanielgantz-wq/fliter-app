# Fliter design rules

> **PROVISIONAL.** `demo.html` (the look reference) has not arrived yet. These rules and `app/globals.css`
> were written from the brand brief only (Fliter, gold accent `#C9A25E`, Heebo, calm neutral background,
> high contrast for a technophobe user). When `demo.html` is copied into `docs/fliter/`, port its tokens
> and components into `app/globals.css` and rewrite this file from it. Until then, this file is the rule.

The tokens live as CSS custom properties in `:root` of `app/globals.css`. Use the token, never a raw value.

## Principles

- Hebrew, right-to-left everywhere: `<html lang="he" dir="rtl">`. No English or left-to-right strings on screen.
- Use logical CSS properties (`margin-inline-start`, `border-inline-end`, `inset-block-start`, `text-align: start`), never `left`/`right`.
- Numbers that must read left-to-right inside Hebrew text (phones, amounts, dates) go in `<span class="ltr">`.
- Li is a self-described technophobe: every action is a button **with words** (no icon-only buttons), big targets (48px), high contrast, little on screen at once.
- Status is shown by a colored label **with its text**, never by color alone.

## Colors

| Token | Value | Use |
|---|---|---|
| `--color-accent` | `#C9A25E` | Fliter gold: primary button fill, focus ring, selected-menu bar, brand underline. Never body text. |
| `--color-accent-strong` | `#7A5C26` | Gold for text and links (5.6:1 on bg). |
| `--color-accent-soft` | `#F4EAD8` | Selected menu item background, highlights. |
| `--color-on-accent` | `#1F1A12` | Text on a gold fill (7.3:1). |
| `--color-bg` | `#F6F4EF` | Page background (calm warm neutral). |
| `--color-surface` | `#FFFFFF` | Cards, tables, menu. |
| `--color-surface-muted` | `#EFECE5` | Table header, hover, disabled fills. |
| `--color-border` | `#D9D4C9` | Card and table borders. |
| `--color-border-strong` | `#A8A194` | Input and secondary-button borders. |
| `--color-text` | `#1C1B19` | Main text (15.7:1 on bg). |
| `--color-text-muted` | `#55514A` | Secondary text (7.2:1 on bg). |
| `--color-danger` | `#B3261E` | Errors, destructive buttons. |
| `--color-success` | `#1E6B33` | Success text. |

All text/background pairs meet WCAG AA (4.5:1) and most meet AAA (7:1).

## Type

Font: **Heebo** (loaded with `next/font/google`, subsets `hebrew` + `latin`, exposed as `--font-heebo`),
falling back to `"Arial Hebrew", "Noto Sans Hebrew", Arial, sans-serif`. Token: `--font-sans`.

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
Radii: `--radius-sm` 6, `--radius-md` 10 (buttons, inputs), `--radius-lg` 14 (cards, tables), `--radius-pill` (status labels).
Controls: `--control-height` 48px for buttons and inputs. Card shadow: `--shadow-card`. Focus: `--focus-ring` (gold, 3px).

## Components (classes in `app/globals.css`)

- **Buttons:** `.btn` plus one of `.btn-primary` (gold fill, the one main action per screen), `.btn-secondary` (white, outlined),
  `.btn-danger` (red outline), `.btn-whatsapp` (green, for "שלח בוואטסאפ"; show "נפתח בוואטסאפ" next to it).
  Disabled: the `disabled` attribute or `aria-disabled="true"`, with the reason in text next to it (for example "חסר טלפון").
  Group with `.btn-row`.
- **Card:** `.card`, title `.card-title`.
- **Table:** `<div class="table-wrap"><table class="table">`. Add `.table-stack` to turn rows into stacked cards under 768px;
  each `<td>` then needs `data-label="<column name>"`.
- **Form field:** `<div class="field"><label>…</label><input class="input">` (also `.select`, `.textarea`),
  hint `.field-hint`, error `.field-error`. A field the AI did not find gets `.field-missing` on `.field` and the hint "לא נמצא".
- **Notice:** `.notice`, `.notice-warning`, `.notice-error` (gold/orange/red bar on the inline-start side).
- **Filter chips:** `<nav class="chip-row" aria-label="…">` with `<a class="chip">` links; the selected one has
  `aria-current="true"` (gold-tint fill, gold border). Used for the vendor book's trade filter.
  For a choice in a form, use `<label class="chip chip-choice"><input type="radio">…</label>` (the checked one gets the same
  gold tint). Used for the tenant link's fault category. A file picker hides the native input (`.visually-hidden`) and shows
  a `<label class="btn btn-secondary file-pick">` with Hebrew words instead.
- **Helpers:** `.muted`, `.ltr`, `.visually-hidden`, `.stack`, `.grid-2`, `.page-header`.

## Status labels

`<span class="status status-<value>">טקסט</span>` — a pill with a colored dot, text and border. The class suffix
is the fault status value from the database.

| Status | Class | Meaning | Text / background |
|---|---|---|---|
| new | `.status-new` | Red: new fault | `#A3231A` on `#FDE8E6` |
| with_vendor | `.status-with_vendor` | Orange: with the vendor | `#8A4B00` on `#FDEFD9` |
| scheduled | `.status-scheduled` | Blue: visit scheduled | `#1D4F91` on `#E3EEFB` |
| closed | `.status-closed` | Green: closed | `#1E6B33` on `#E3F3E6` |

Contract drafts (review queue) reuse the same colors: `.status-draft-failed` (red, "נכשל"),
`.status-draft-ready` (orange, "מוכן לבדיקה"), `.status-draft-waiting` (blue, "ממתין").

Apartment status: `.status-occupied` (neutral, "מושכרת") and `.status-vacant` (gold tint, "פנויה").
Lease reminders: `.status-reminder` (orange, coming up) and `.status-reminder-overdue` (red, the option notice date passed: "עבר").
Wrap several labels in `.status-row`.

Contract Q&A citations: `<blockquote class="quote">` (gold bar on the inline-start side, muted fill) followed by "עמוד N".

Card facts (label / value pairs): `<dl class="facts"><dt>…</dt><dd>…</dd></dl>`.
Photo thumbnails: `<ul class="photo-grid"><li><a><img></a></li></ul>` (square tiles, wraps at 375px).

Repeatable form rows (tenants, guarantees): `<fieldset class="repeat-row"><legend>דייר 1</legend>…</fieldset>`.

## Layout

**Desktop shell (Li, built for 1280px):**

```html
<div class="app-shell">
  <nav class="app-menu">            <!-- first grid column = the RIGHT side in RTL -->
    <p class="brand-mark">פליטר</p>
    <a class="menu-link" href="/" aria-current="page">בוקר טוב</a>
    …
  </nav>
  <main class="app-main">
    <header class="page-header"><h1>…</h1><div class="btn-row">…</div></header>
    …
  </main>
</div>
```

The menu is a 248px white column on the right, sticky, full height, with a border on its inner (left) edge.
The current page's link has `aria-current="page"`: gold-tint background and a gold bar on its right edge.
Content is capped at 1200px with 32px padding. Li's screens use tables and lists, not dashboards.

**Mobile (Tal, under 768px; must work at 375px):** the shell stacks. The menu becomes a wrapping row at the top
(brand on the right, links after it), content padding drops to 16px, `.grid-2` becomes one column, page-header actions
stack, buttons in a `.btn-row` go full width, and `.table-stack` tables become one card per row.

**Standalone pages** (login, tenant link): `.auth-page` centers one `.auth-card` (max 420px).
