import type { IconName } from "@/lib/nav/menu";

// Simple line icons (24×24, 1.75px stroke, currentColor). Always next to a Hebrew word, never alone.
const PATHS: Record<IconName, string> = {
  home: "M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-5.5h-5V21H5a1 1 0 0 1-1-1z",
  building: "M5 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M15 10h3a1 1 0 0 1 1 1v10M3 21h18M8.5 8h3M8.5 12h3M8.5 16h3",
  wrench:
    "M14.7 6.3a4 4 0 0 0 5 5L21 12.6a6 6 0 0 1-6.8 1.2L7 21a2.1 2.1 0 0 1-3-3l7.2-7.2A6 6 0 0 1 12.4 4l1.3 1.3z",
  people:
    "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.5a6.5 6.5 0 0 1 3.5 5.5",
  "file-plus": "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M12 11.5v6M9 14.5h6",
  question:
    "M21 12a8.5 8.5 0 0 1-12.4 7.6L3.5 21l1.4-4.6A8.5 8.5 0 1 1 21 12zM10 9.6a2.2 2.2 0 1 1 3 2.1c-.6.3-1 .8-1 1.5v.3M12 16.4v.1",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  alert: "M12 3 2.5 20h19zM12 10v4.5M12 17.4v.1",
  list: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  download: "M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  logout: "M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M14 16l4-4-4-4M18 12H9",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  // The side menu sits on the right (RTL): collapsing pushes it toward the right edge, expanding pulls it back.
  collapse: "M4 4h16v16H4zM15 4v16M8.5 9.5 11 12l-2.5 2.5",
  expand: "M4 4h16v16H4zM15 4v16M11 9.5 8.5 12l2.5 2.5",
  plus: "M12 5v14M5 12h14",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0",
  calendar: "M4 6h16v14H4zM4 10.5h16M8.5 3.5V8M15.5 3.5V8",
  check: "M4 4h16v16H4zM8 12.2l2.8 2.8L16.2 9.4",
  megaphone: "M4 10v4.5h3.5L17 19V5.5L7.5 10zM8 14.5l1.4 5h2.4l-1.3-4M20 10.3v4",
  mic: "M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3zM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3",
  clock: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM12 7.5V12l3 2",
  // Breadcrumb separator, mirrored for RTL: points left (the reading direction).
  chevron: "M14.5 6 8.5 12l6 6",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  table: "M3.5 5h17v14h-17zM3.5 10h17M3.5 14.5h17M9.5 10v9",
  columns: "M4 4h4.5v16H4zM9.75 4h4.5v11h-4.5zM15.5 4H20v7h-4.5z",
  // Column titles that sort: both ways = press to sort; up = from the start (א to ת), down = from the end.
  sort: "M8 10l4-4 4 4M8 14l4 4 4-4",
  "sort-asc": "M12 19V5M6.5 10.5 12 5l5.5 5.5",
  "sort-desc": "M12 5v14M6.5 13.5 12 19l5.5-5.5",
  moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z",
  sun: "M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
};

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      className={className ? `icon ${className}` : "icon"}
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === "more" ? 3 : 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
