"use client";

import { useState } from "react";
import { THEME_COLOR, THEME_COOKIE, type Theme } from "@/lib/theme/theme";
import { Icon } from "./Icon";

/** "מצב לילה" / "מצב יום": flips the look in place and remembers it in a cookie for the next page. */
export function ThemeToggle({ initial, className = "menu-toggle" }: { initial: Theme; className?: string }) {
  const [theme, setTheme] = useState<Theme>(initial);
  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[next]);
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  }
  return (
    <button type="button" className={className} onClick={toggle} aria-pressed={theme === "dark"}>
      <Icon name={theme === "dark" ? "sun" : "moon"} />
      <span className="nav-label">{theme === "dark" ? "מצב יום" : "מצב לילה"}</span>
    </button>
  );
}
