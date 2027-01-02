import { normalizeQuery } from "./query";

/** How many of the last searches a search field lists. */
export const RECENT_LIMIT = 5;

/** Where the browser keeps one user's last searches: two people on one computer don't see each other's. */
export const recentKey = (userId: string) => `fliter-recent-searches:${userId}`;

/** The list with this search first, each search once. */
export function addRecent(list: string[], query: string): string[] {
  const q = normalizeQuery(query);
  return q ? [q, ...list.filter((x) => x !== q)].slice(0, RECENT_LIMIT) : list;
}

/** What is saved: the searches and the day (Israel) they belong to. */
export function packRecent(list: string[], today: string): string {
  return JSON.stringify({ day: today, list });
}

/** The saved searches of today. Yesterday's are gone: the list starts over at midnight (Itay, 2.1.2027). */
export function parseRecent(raw: string | null, today: string): string[] {
  try {
    const saved = JSON.parse(raw ?? "") as { day?: unknown; list?: unknown } | null;
    if (saved?.day !== today || !Array.isArray(saved.list)) return [];
    return saved.list.filter((x): x is string => typeof x === "string" && x !== "").slice(0, RECENT_LIMIT);
  } catch {
    return [];
  }
}
