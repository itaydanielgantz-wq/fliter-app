const MAX_QUERY = 80;

/** The search text from `?q=`: first value, trimmed, spaces collapsed, at most 80 characters. */
export function normalizeQuery(raw: string | string[] | undefined): string {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return (v ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_QUERY);
}

/**
 * A contains-pattern for PostgREST `ilike`: `\`, `%` and `_` are escaped so they match literally,
 * and `*` is dropped because PostgREST turns it into `%`.
 */
export function ilikePattern(text: string): string {
  const escaped = text.replace(/\*/g, "").replace(/[\\%_]/g, (c) => `\\${c}`);
  return `%${escaped}%`;
}
