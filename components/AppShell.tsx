import { cookies } from "next/headers";
import Link from "next/link";
import { ViewTransition, type ReactNode } from "react";
import { Glass } from "./Glass";
import type { AppUser } from "@/lib/auth";
import { signOut } from "@/lib/auth-actions";
import { googleSignInOn } from "@/lib/google-sign-in";
import { greetingFor } from "@/lib/greeting";
import { MENU_ITEMS, MOBILE_MORE, MOBILE_TABS, type MenuHref } from "@/lib/nav/menu";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "./Icon";
import { LiveRefresh } from "./LiveRefresh";
import { VoiceCommand } from "./VoiceCommand";
import { NavigatedFlag } from "./NavigatedFlag";
import { MenuToggle } from "./MenuToggle";
import { ThemeToggle } from "./ThemeToggle";
import { THEME_COOKIE, themeFrom } from "@/lib/theme/theme";
import { NavLink } from "./NavLink";
import { BrandMark } from "./BrandMark";

export { MENU_ITEMS, type MenuHref };

type ShellCounts = { faults: number | null; apartments: number | null; byStatus: Record<LiveStatus, number> | null; open: OpenFault[] | null };
const LIVE = [
  { status: "new", label: "תקלות חדשות" },
  { status: "awaiting_owner", label: "ממתין לאישור בעלים" },
  { status: "with_vendor", label: "אצל ספק" },
  { status: "scheduled", label: "נקבע מועד" },
] as const;
type OpenFault = { id: string; status: string };
type LiveStatus = (typeof LIVE)[number]["status"];

/**
 * The numbers in the menu: new faults (the badge on "תקלות"), apartments (the count beside "דירות"), and the open faults by status ("עכשיו"). Null when they can't be read: the menu then shows no number.
 */
async function shellCounts(): Promise<ShellCounts> {
  try {
    const supabase = await createClient();
    const [tickets, apartments] = await Promise.all([
      supabase.from("tickets").select("id, status, properties!inner(archived_at)").is("properties.archived_at", null).neq("status", "closed").order("created_at"),
      supabase.from("properties").select("id", { count: "exact", head: true }).is("archived_at", null),
    ]);
    const rows = tickets.error ? null : ((tickets.data ?? []) as OpenFault[]);
    const byStatus = rows
      ? (Object.fromEntries(LIVE.map((l) => [l.status, rows.filter((r) => r.status === l.status).length])) as Record<LiveStatus, number>)
      : null;
    return {
      faults: byStatus ? byStatus.new : null,
      apartments: apartments.error ? null : (apartments.count ?? 0),
      byStatus,
      open: rows,
    };
  } catch {
    return { faults: null, apartments: null, byStatus: null, open: null };
  }
}

function faultWords(count: number): string {
  return count === 1 ? "תקלה חדשה אחת" : `${count} תקלות חדשות`;
}

/** The bell. Li is told about new faults; Tal about faults over the limit, waiting for the owner's approval. */
const ALERTS = {
  li: { status: "new", label: "תקלות חדשות", message: "נכנסה תקלה חדשה" },
  tal: { status: "awaiting_owner", label: "תקלות שמחכות לאישור בעל הדירה", message: "תקלה מחכה לאישור בעל הדירה" },
} as const;

/** A plain count beside a menu word (apartments, open faults); the words around it say what it counts. */
function MenuCount({ n }: { n: number }) {
  return (
    <span className="menu-count" aria-hidden="true">
      {n}
    </span>
  );
}

/** The number on the תקלות link (visual only; the words are its aria-describedby, outside the link so its name stays "תקלות"). */
function FaultBadge({ count }: { count: number | null }) {
  if (!count) return null;
  return (
    <span className="nav-badge" aria-hidden="true">
      {count}
    </span>
  );
}

/**
 * The staff shell. Desktop (Li, 1280px): a floating menu panel on the right with an icon and a word per screen.
 * Phone (Tal, 375px): a slim header and a tab bar at the bottom, in thumb reach, with the same icons and words;
 * "עוד" opens a sheet with the rest. The gold "you are here" fill glides between tabs, and the page content
 * crossfades. See DESIGN.md "Layout" and "Navigation".
 */
export async function AppShell({
  current,
  user,
  query,
  children,
}: {
  current: MenuHref | null;
  user: AppUser;
  /** The search text to keep in the top bar's box (the /search page passes it). */
  query?: string;
  children: ReactNode;
}) {
  const [counts, google] = await Promise.all([shellCounts(), googleSignInOn()]);
  const faults = counts.faults;
  const alert = ALERTS[user.role];
  const alertIds = counts.open?.filter((t) => t.status === alert.status).map((t) => t.id) ?? null;
  const alertCount = alertIds?.length ?? null;
  const alertHref = `/tickets?status=${alert.status}`;
  const jar = await cookies();
  const collapsed = jar.get("fliter-menu")?.value === "collapsed";
  const theme = themeFrom(jar.get(THEME_COOKIE)?.value);
  const currentItem = MENU_ITEMS.find((i) => i.href === current) ?? null;
  const initials = user.name.trim().slice(0, 1);
  const moreIsCurrent = MOBILE_MORE.some((i) => i.href === current);

  return (
    <div className="app-shell" data-menu-collapsed={collapsed ? "" : undefined}>
      <Glass kind="frame" />
      <NavigatedFlag />
      <LiveRefresh ids={alertIds} href={alertHref} message={alert.message} />
      {faults ? (
        <>
          <span id="menu-faults-count" className="visually-hidden">
            {faultWords(faults)}
          </span>
          <span id="tab-faults-count" className="visually-hidden">
            {faultWords(faults)}
          </span>
        </>
      ) : null}
      <nav id="app-menu" className="app-menu" aria-label="תפריט ראשי">
        <Glass />
        <div className="app-menu-scroll">
          <BrandMark />
          {MENU_ITEMS.map((item) => (
            <NavLink
              key={item.href}
              href={item.href}
              current={item.href === current}
              indicator="menu-active"
              className="menu-link"
              describedBy={item.href === "/tickets" && faults ? "menu-faults-count" : undefined}
            >
              <Icon name={item.icon} />
              <span className="nav-label">{item.label}</span>
              {item.href === "/tickets" ? <FaultBadge count={faults} /> : null}
              {item.href === "/properties" && counts.apartments ? <MenuCount n={counts.apartments} /> : null}
            </NavLink>
          ))}
          {counts.byStatus ? (
            <div className="menu-live">
              <p className="menu-section" id="menu-live-title">
                עכשיו
              </p>
              <ul aria-labelledby="menu-live-title">
                {LIVE.map((l) => (
                  <li key={l.status}>
                    <Link className="menu-live-link" href={`/tickets?status=${l.status}`}>
                      <span className={`live-dot live-dot-${l.status}${counts.byStatus![l.status] ? "" : " is-empty"}`} aria-hidden="true" />
                      <span className="nav-label">{l.label}</span>
                      <span className="menu-count">{counts.byStatus![l.status]}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <MenuToggle initialCollapsed={collapsed} />
          <ThemeToggle initial={theme} />
          <form action={signOut} className="menu-footer">
            <span className="menu-user">
              <span className="avatar" aria-hidden="true">
                {initials}
              </span>
              <span className="nav-label">{user.name}</span>
            </span>
            <div className="menu-footer-actions">
              {google ? null : (
                <Link className="btn btn-secondary" href="/account">
                  <Glass kind="soft" />
                  החלפת סיסמה
                </Link>
              )}
              <button type="submit" className="btn btn-secondary">
                <Glass kind="soft" />
                יציאה
              </button>
            </div>
          </form>
        </div>
      </nav>

      <div className="app-body">
        <header className="topbar">
          <div className="topbar-start">
            <BrandMark className="topbar-brand" />
            <p className="topbar-greeting">
              {greetingFor()}, {user.name}
            </p>
          </div>
          <div className="topbar-actions">
            <form role="search" action="/search" method="get" className="topbar-search">
              <label htmlFor="topbar-q" className="visually-hidden">
                חיפוש דירה, דייר או ספק
              </label>
              <input
                id="topbar-q"
                type="search"
                name="q"
                className="input"
                placeholder="דירה, דייר, ספק"
                defaultValue={query ?? ""}
                autoComplete="off"
              />
              <button type="submit" className="btn btn-secondary">
                <Glass kind="soft" />
                חיפוש
              </button>
            </form>
            <button type="button" className="btn btn-primary topbar-new" popoverTarget="new-menu" aria-haspopup="menu">
              <Glass kind="action" />
              <Icon name="plus" />
              חדש
            </button>
            <div id="new-menu" popover="auto" className="new-menu">
              <p className="new-menu-title">מה ליצור?</p>
              <Link className="new-menu-link" href="/tickets/new">
                <Icon name="wrench" />
                תקלה חדשה
              </Link>
              <Link className="new-menu-link" href="/properties/new">
                <Icon name="building" />
                דירה חדשה
              </Link>
              <Link className="new-menu-link" href="/contracts/new">
                <Icon name="file-plus" />
                חוזה שכירות חדש
              </Link>
              <Link className="new-menu-link" href="/vendors/new">
                <Icon name="people" />
                ספק חדש
              </Link>
              <Link className="new-menu-link" href="/ask">
                <Icon name="question" />
                שאלה על חוזה
              </Link>
            </div>
            <Link className="topbar-bell" href={alertHref}>
              <Icon name="bell" />
              <span className="visually-hidden">
                {alert.label}: {alertCount ?? "לא ידוע"}
              </span>
              {alertCount ? (
                <span className="nav-badge" aria-hidden="true">
                  {alertCount}
                </span>
              ) : null}
            </Link>
          </div>
        </header>
        <main className="app-main">
          {currentItem && currentItem.href !== "/" ? (
            <nav className="breadcrumbs" aria-label="מיקום">
              <Link href="/">לוח בקרה</Link>
              <Icon name="chevron" />
              <span aria-current="page">{currentItem.label}</span>
            </nav>
          ) : null}
          <ViewTransition enter="page-in" exit="page-out" default="none">
            <div className="page-content">{children}</div>
          </ViewTransition>
        </main>
      </div>

      <VoiceCommand />

      <nav className="tabbar" aria-label="תפריט ראשי">
        <Glass />
        {MOBILE_TABS.map((item) => (
          <NavLink
            key={item.href}
            href={item.href}
            current={item.href === current}
            indicator="tab-active"
            className="tab"
            describedBy={item.href === "/tickets" && faults ? "tab-faults-count" : undefined}
          >
            <span className="tab-icon">
              <Icon name={item.icon} />
              {item.href === "/tickets" ? <FaultBadge count={faults} /> : null}
            </span>
            <span className="nav-label">{item.label}</span>
          </NavLink>
        ))}
        <button
          type="button"
          className="tab"
          popoverTarget="more-sheet"
          aria-haspopup="dialog"
          data-current={moreIsCurrent ? "" : undefined}
        >
          {moreIsCurrent ? (
            <ViewTransition name="tab-active" share="nav-glide" default="none">
              <span className="nav-indicator" aria-hidden="true" />
            </ViewTransition>
          ) : null}
          <span className="tab-icon">
            <Icon name="more" />
          </span>
          <span className="nav-label">עוד</span>
        </button>

        <div id="more-sheet" popover="auto" className="sheet" role="dialog" aria-labelledby="more-sheet-title">
          <div className="sheet-handle" aria-hidden="true" />
          <h2 id="more-sheet-title" className="sheet-title">
            עוד
          </h2>
          <ul className="sheet-list">
            {MOBILE_MORE.map((item) => (
              <li key={item.href}>
                <NavLink href={item.href} current={item.href === current} indicator="sheet-active" className="sheet-link">
                  <Icon name={item.icon} />
                  <span className="nav-label">{item.label}</span>
                </NavLink>
              </li>
            ))}
            <li>
              <ThemeToggle initial={theme} className="sheet-link" />
            </li>
            <li>
              <a className="sheet-link" href="/api/export" download>
                <Icon name="download" />
                <span className="nav-label">ייצוא כל הנתונים</span>
              </a>
            </li>
            {google ? null : (
              <li>
                <Link className="sheet-link" href="/account">
                  <Icon name="lock" />
                  <span className="nav-label">החלפת סיסמה</span>
                </Link>
              </li>
            )}
          </ul>
          <form action={signOut} className="sheet-footer">
            <span className="muted">{user.name}</span>
            <button type="submit" className="btn btn-secondary">
              <Glass kind="soft" />
              יציאה
            </button>
          </form>
          <button type="button" className="btn btn-secondary sheet-close" popoverTarget="more-sheet" popoverTargetAction="hide">
            <Glass kind="soft" />
            סגירה
          </button>
        </div>
      </nav>
    </div>
  );
}
