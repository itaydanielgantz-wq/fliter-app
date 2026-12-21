// Day or night look, remembered in the "fliter-theme" cookie (no cookie = day). The server puts it on <html>
// (data-theme), so the first paint is already right; the toggle flips it in place.
export const THEME_COOKIE = "fliter-theme";
export type Theme = "light" | "dark";

export function themeFrom(cookie: string | undefined): Theme {
  return cookie === "dark" ? "dark" : "light";
}

/** The browser bar color for each look (the background under the glass). */
export const THEME_COLOR: Record<Theme, string> = { light: "#e8eaed", dark: "#202225" };
