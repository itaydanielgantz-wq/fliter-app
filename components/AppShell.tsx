import { cookies } from "next/headers";
import Link from "next/link";
import { ViewTransition, type ReactNode } from "react";
import type { AppUser } from "@/lib/auth";
import { signOut } from "@/lib/auth-actions";
import { greetingFor } from "@/lib/greeting";
import { MENU_ITEMS, MOBILE_MORE, MOBILE_TABS, type MenuHref } from "@/lib/nav/menu";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "./Icon";
import { NavigatedFlag } from "./NavigatedFlag";
import { MenuToggle } from "./MenuToggle";
import { NavLink } from "./NavLink";
import { BrandMark } from "./BrandMark";

export { MENU_ITEMS, type MenuHref };

/** New faults waiting for Li: the number on the "תקלות" tab. Null when it can't be read (the tab shows no number). */
async function newFaultCount(): Promise<number | null> {
  try {
    const supabase = await createClient();
    const { count, error } = await supabase.from("tickets").select("id", { count: "exact", head: true }).eq("status", "new");
    return error ? null : (count ?? 0);
  } catch {
    return null;
  }
}

function faultWords(count: number): string {
  return count === 1 ? "תקלה חדשה אחת" : `${count} תקלות חדשות`;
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
  const faults = await newFaultCount();
  const collapsed = (await cookies()).get("fliter-menu")?.value === "collapsed";
  const currentItem = MENU_ITEMS.find((i) => i.href === current) ?? null;
  const initials = user.name.trim().slice(0, 1);
  const moreIsCurrent = MOBILE_MORE.some((i) => i.href === current);

  return (
    <div className="app-shell" data-menu-collapsed={collapsed ? "" : undefined}>
      <NavigatedFlag />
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
        <BrandMark onDark />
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
          </NavLink>
        ))}
        <MenuToggle initialCollapsed={collapsed} />
        <form action={signOut} className="menu-footer">
          <span className="menu-user">
            <span className="avatar" aria-hidden="true">
              {initials}
            </span>
            <span className="nav-label">{user.name}</span>
          </span>
          <button type="submit" className="btn btn-secondary">
            יציאה
          </button>
        </form>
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
                placeholder="חיפוש דירה, דייר או ספק"
                defaultValue={query ?? ""}
                autoComplete="off"
              />
              <button type="submit" className="btn btn-secondary">
                חיפוש
              </button>
            </form>
            <a className="btn btn-secondary topbar-export" href="/api/export" download>
              ייצוא כל הנתונים
            </a>
            <button type="button" className="btn btn-primary topbar-new" popoverTarget="new-menu" aria-haspopup="menu">
              <Icon name="plus" />
              חדש
            </button>
            <div id="new-menu" popover="auto" className="new-menu">
              <p className="new-menu-title">מה ליצור?</p>
              <Link className="new-menu-link" href="/tickets/new">
                <Icon name="wrench" />
                תקלה חדשה
              </Link>
              <Link className="new-menu-link" href="/contracts/new">
                <Icon name="file-plus" />
                חוזה חדש
              </Link>
              <Link className="new-menu-link" href="/ask">
                <Icon name="question" />
                שאלה על חוזה
              </Link>
            </div>
            <Link className="topbar-bell" href="/tickets?status=new" aria-describedby={faults ? "menu-faults-count" : undefined}>
              <Icon name="bell" />
              <span className="visually-hidden">תקלות חדשות</span>
              {faults ? (
                <span className="nav-badge" aria-hidden="true">
                  {faults}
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

      <nav className="tabbar" aria-label="תפריט ראשי">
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
              <a className="sheet-link" href="/api/export" download>
                <Icon name="download" />
                <span className="nav-label">ייצוא כל הנתונים</span>
              </a>
            </li>
          </ul>
          <form action={signOut} className="sheet-footer">
            <span className="muted">{user.name}</span>
            <button type="submit" className="btn btn-secondary">
              יציאה
            </button>
          </form>
          <button type="button" className="btn btn-secondary sheet-close" popoverTarget="more-sheet" popoverTargetAction="hide">
            סגירה
          </button>
        </div>
      </nav>
    </div>
  );
}
