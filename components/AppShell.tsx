import Link from "next/link";
import type { ReactNode } from "react";
import type { AppUser } from "@/lib/auth";
import { signOut } from "@/lib/auth-actions";
import { greetingFor } from "@/lib/greeting";

/** The screens in the right-side menu. Later tasks build the pages behind them. */
export const MENU_ITEMS = [
  { href: "/", label: "בוקר" },
  { href: "/properties", label: "דירות" },
  { href: "/tickets", label: "תקלות" },
  { href: "/vendors", label: "ספקים" },
  { href: "/contracts/new", label: "חוזה חדש" },
  { href: "/ask", label: "שאלה על חוזה" },
] as const;

export type MenuHref = (typeof MENU_ITEMS)[number]["href"];

/** Desktop shell (menu on the right in RTL), stacked under 768px. See DESIGN.md "Layout" and "Top bar". */
export function AppShell({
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
  return (
    <div className="app-shell">
      <nav className="app-menu" aria-label="תפריט ראשי">
        <p className="brand-mark">פליטר</p>
        {MENU_ITEMS.map((item) => (
          <Link
            key={item.href}
            className="menu-link"
            href={item.href}
            aria-current={item.href === current ? "page" : undefined}
          >
            {item.label}
          </Link>
        ))}
        <form action={signOut} className="menu-footer">
          <span className="muted">{user.name}</span>
          <button type="submit" className="btn btn-secondary">
            יציאה
          </button>
        </form>
      </nav>
      <div className="app-body">
        <header className="topbar">
          <p className="topbar-greeting">
            {greetingFor()}, {user.name}
          </p>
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
            <a className="btn btn-secondary" href="/api/export" download>
              ייצוא כל הנתונים
            </a>
          </div>
        </header>
        <main className="app-main">{children}</main>
      </div>
    </div>
  );
}
