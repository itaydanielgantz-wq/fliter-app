"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Glass } from "./Glass";
import { Icon } from "./Icon";
import { useRecentSearches } from "./RecentSearches";

/**
 * The top bar's search. While the cursor is in the box and nothing new is typed, the user's last five searches are
 * listed under it (RecentSearches), and a click opens one again. Give it `key={query}`, so that the box follows from
 * one results page to another.
 */
export function TopSearch({ query = "" }: { query?: string }) {
  const { read, add } = useRecentSearches();
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLInputElement>(null);
  /** The listed searches; empty when the list is closed. */
  const [recent, setRecent] = useState<string[]>([]);
  const open = recent.length > 0;

  const close = () => setRecent([]);
  const show = () => {
    const typed = box.current?.value.trim() ?? "";
    setRecent(typed === "" || typed === query ? read() : []);
  };

  useEffect(() => {
    if (query) add(query);
  }, [query, add]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!form.current?.contains(e.target as Node)) setRecent([]);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" && open) {
      e.preventDefault(); // Chrome would also empty the box
      box.current?.focus();
      close();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const rows = [...(form.current?.querySelectorAll<HTMLElement>(".recent-searches a") ?? [])];
      const at = rows.indexOf(document.activeElement as HTMLElement);
      if (!open) {
        if (e.key === "ArrowDown" && e.target === box.current) show();
        return;
      }
      e.preventDefault();
      const next = e.key === "ArrowDown" ? Math.min(at + 1, rows.length - 1) : at - 1;
      (next < 0 ? box.current : rows[next])?.focus();
    }
  };

  return (
    <form ref={form} role="search" action="/search" method="get" className="topbar-search" onKeyDown={onKeyDown}>
      <label htmlFor="topbar-q" className="visually-hidden">
        חיפוש דירה, דייר או ספק
      </label>
      <input
        ref={box}
        id="topbar-q"
        type="search"
        name="q"
        className="input"
        placeholder="דירה, דייר, ספק"
        defaultValue={query}
        autoComplete="off"
        onFocus={show}
        onClick={show}
        onInput={show}
      />
      <button type="submit" className="btn btn-secondary">
        <Glass kind="soft" />
        חיפוש
      </button>
      {open ? (
        <div className="recent-searches">
          <p id="recent-searches-title" className="new-menu-title">
            חיפושים אחרונים
          </p>
          <ul aria-labelledby="recent-searches-title">
            {recent.map((q) => (
              <li key={q}>
                <Link
                  className="new-menu-link"
                  href={`/search?q=${encodeURIComponent(q)}`}
                  prefetch={false}
                  onClick={() => {
                    if (box.current) box.current.value = q;
                    close();
                  }}
                >
                  <Icon name="clock" />
                  <span>{q}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </form>
  );
}
