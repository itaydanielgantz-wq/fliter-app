"use client";

import { useEffect, useRef, useState } from "react";

const OPEN_AFTER_MS = 120;
const CLOSE_AFTER_MS = 250;

/**
 * A panel that opens over the page from its button. A mouse opens it by resting on it; a tap, a click or Enter opens it
 * and keeps it open. It closes when the mouse leaves (unless it was clicked), on a click elsewhere, on Escape and on
 * "סגירה" (`dismiss`). Nothing around it moves.
 */
export function usePopPanel<T extends HTMLElement>() {
  const root = useRef<T>(null);
  const button = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [open, setOpen] = useState<"no" | "hover" | "kept">("no");

  const later = (ms: number, run: () => void) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(run, ms);
  };
  const close = () => {
    clearTimeout(timer.current);
    setOpen("no");
  };

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (open === "no") return;
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (root.current?.contains(document.activeElement)) button.current?.focus();
      close();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return {
    open: open !== "no",
    root: {
      ref: root,
      onPointerEnter: (e: React.PointerEvent) => {
        if (e.pointerType === "mouse") later(OPEN_AFTER_MS, () => setOpen((o) => (o === "no" ? "hover" : o)));
      },
      onPointerLeave: (e: React.PointerEvent) => {
        if (e.pointerType === "mouse") later(CLOSE_AFTER_MS, () => setOpen((o) => (o === "hover" ? "no" : o)));
      },
    },
    button: {
      ref: button,
      "aria-expanded": open !== "no",
      onClick: () => {
        clearTimeout(timer.current);
        setOpen((o) => (o === "kept" ? "no" : "kept"));
      },
    },
    dismiss: () => {
      button.current?.focus();
      close();
    },
  };
}
