"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";

const OPEN_AFTER_MS = 120;
const CLOSE_AFTER_MS = 250;

/**
 * A tile with a number that opens a list over the page. A mouse opens it by resting on the tile; a tap, a click or
 * Enter opens it and keeps it open. It closes when the mouse leaves (unless it was clicked), on a click elsewhere,
 * on Escape and on "סגירה". Nothing around it moves.
 */
export function PopTile({
  id,
  title,
  detail,
  count,
  alert = false,
  children,
}: {
  id: string;
  title: string;
  detail: string;
  count: number;
  /** A red light beside the number: something in the list needs attention. */
  alert?: boolean;
  children: ReactNode;
}) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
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

  return (
    <section
      ref={root}
      id={id}
      className="pop-tile"
      aria-labelledby={`${uid}-title`}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") later(OPEN_AFTER_MS, () => setOpen((o) => (o === "no" ? "hover" : o)));
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") later(CLOSE_AFTER_MS, () => setOpen((o) => (o === "hover" ? "no" : o)));
      }}
    >
      <button
        ref={button}
        type="button"
        className="pop-tile-button"
        aria-expanded={open !== "no"}
        aria-controls={`${uid}-panel`}
        onClick={() => {
          clearTimeout(timer.current);
          setOpen((o) => (o === "kept" ? "no" : "kept"));
        }}
      >
        <span className="pop-tile-title" id={`${uid}-title`}>
          {title}
        </span>
        <span className="pop-tile-detail">
          {detail.split(/([\d,.]+ ₪)/).map((part, i) =>
            i % 2 ? (
              <span key={i} className="ltr">
                {part}
              </span>
            ) : (
              part
            ),
          )}
        </span>
        <span className="pop-tile-count">
          {alert ? <span className="pop-tile-light" aria-hidden="true" /> : null}
          {count}
        </span>
        <Icon name="chevron" className="kpi-go" />
      </button>
      <div id={`${uid}-panel`} className="pop-panel" role="group" aria-labelledby={`${uid}-title`} hidden={open === "no"}>
        <div className="pop-panel-head">
          <b aria-hidden="true">{title}</b>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              button.current?.focus();
              close();
            }}
          >
            סגירה
          </button>
        </div>
        {children}
      </div>
    </section>
  );
}
