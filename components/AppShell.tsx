import Link from "next/link";
import type { ReactNode } from "react";
import type { AppUser } from "@/lib/auth";
import { signOut } from "@/lib/auth-actions";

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

/** Desktop shell (menu on the right in RTL), stacked under 768px. See DESIGN.md "Layout". */
export function AppShell({ current, user, children }: { current: MenuHref; user: AppUser; children: ReactNode }) {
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
        <form action={signOut} className="stack" style={{ marginBlockStart: "auto", gap: "var(--space-2)" }}>
          <span className="muted">{user.name}</span>
          <button type="submit" className="btn btn-secondary">
            יציאה
          </button>
        </form>
      </nav>
      <main className="app-main">{children}</main>
    </div>
  );
}
