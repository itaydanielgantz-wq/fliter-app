"use client";

import { useState } from "react";
import { Icon } from "./Icon";

/** Collapses Li's side menu to icons only (72px) and back. Remembered in a cookie so the next page starts the same way. */
export function MenuToggle({ initialCollapsed }: { initialCollapsed: boolean }) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    document.querySelector(".app-shell")?.toggleAttribute("data-menu-collapsed", next);
    document.cookie = `fliter-menu=${next ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
  }
  return (
    <button type="button" className="menu-toggle" onClick={toggle} aria-expanded={!collapsed} aria-controls="app-menu">
      <Icon name={collapsed ? "expand" : "collapse"} />
      <span className="nav-label">{collapsed ? "פתיחת התפריט" : "כיווץ התפריט"}</span>
    </button>
  );
}
