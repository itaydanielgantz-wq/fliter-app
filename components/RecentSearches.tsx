"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { todayInIsrael } from "@/lib/leases/reminders";
import { addRecent, packRecent, parseRecent, recentKey } from "@/lib/search/recent";

type Recent = { read: () => string[]; add: (query: string) => void };

const RecentContext = createContext<Recent>({ read: () => [], add: () => {} });

/**
 * The signed-in user's last five searches, one list for every search field on every screen (the top bar and
 * ApartmentPicker). Kept in this browser, also after signing out, and started over at midnight, Israel time.
 */
export function RecentSearches({ userId, children }: { userId: string; children: ReactNode }) {
  const value = useMemo<Recent>(() => {
    const key = recentKey(userId);
    // The browser may refuse its storage (private windows, settings): searching then works without the list.
    const read = () => {
      try {
        return parseRecent(localStorage.getItem(key), todayInIsrael());
      } catch {
        return [];
      }
    };
    const add = (query: string) => {
      try {
        localStorage.setItem(key, packRecent(addRecent(read(), query), todayInIsrael()));
      } catch {}
    };
    return { read, add };
  }, [userId]);
  return <RecentContext value={value}>{children}</RecentContext>;
}

export const useRecentSearches = () => useContext(RecentContext);
