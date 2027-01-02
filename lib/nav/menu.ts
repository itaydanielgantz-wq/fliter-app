/**
 * The app's navigation, shared by Li's desktop menu, Tal's phone tab bar and the tenant link.
 * One list, one icon per screen, the same Hebrew words everywhere (see DESIGN.md "Navigation").
 */

export type IconName =
  | "home"
  | "building"
  | "wrench"
  | "people"
  | "file-plus"
  | "question"
  | "more"
  | "alert"
  | "list"
  | "download"
  | "logout"
  | "lock"
  | "search"
  | "collapse"
  | "expand"
  | "plus"
  | "bell"
  | "calendar"
  | "check"
  | "megaphone"
  | "mic"
  | "clock" | "chevron"
  | "grid"
  | "table"
  | "columns"
  | "sort"
  | "sort-asc"
  | "sort-desc"
  | "moon"
  | "sun";

export const MENU_ITEMS = [
  { href: "/", label: "לוח בקרה", icon: "home" },
  { href: "/properties", label: "דירות", icon: "building" },
  { href: "/tickets", label: "תקלות", icon: "wrench" },
  { href: "/vendors", label: "ספקים", icon: "people" },
  { href: "/contracts/new", label: "חוזה שכירות חדש", icon: "file-plus" },
  { href: "/ask", label: "שאלה על חוזה", icon: "question" },
  { href: "/publishing", label: "פרסום דירות", icon: "calendar" },
  { href: "/promotion", label: "קידום העסק", icon: "megaphone" },
] as const satisfies readonly { href: string; label: string; icon: IconName }[];

export type MenuItem = (typeof MENU_ITEMS)[number];
export type MenuHref = MenuItem["href"];

const byHref = (href: MenuHref) => MENU_ITEMS.find((i) => i.href === href)!;

/** Tal's phone: the four screens he uses on the go, then "עוד" for the desk work. */
export const MOBILE_TABS: readonly MenuItem[] = [byHref("/"), byHref("/properties"), byHref("/tickets"), byHref("/ask")];
export const MOBILE_MORE: readonly MenuItem[] = [byHref("/vendors"), byHref("/contracts/new"), byHref("/publishing"), byHref("/promotion")];

/** The menu item a path belongs to (a sub-page belongs to its screen), or null for pages outside the menu. */
export function menuItemFor(pathname: string): MenuItem | null {
  if (pathname === "/") return byHref("/");
  // Longest match first, so /contracts/new is not taken by a shorter prefix.
  const sorted = [...MENU_ITEMS].filter((i) => i.href !== "/").sort((a, b) => b.href.length - a.href.length);
  return sorted.find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`)) ?? null;
}

/** The tenant link's two sections, shown in the same tab bar as Tal's phone. */
export const TENANT_TABS = [
  { id: "open-fault", label: "פתיחת תקלה", icon: "alert" },
  { id: "my-faults", label: "התקלות שלי", icon: "list" },
] as const satisfies readonly { id: string; label: string; icon: IconName }[];
