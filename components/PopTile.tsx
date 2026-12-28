"use client";

import { useId, type ReactNode } from "react";
import { Glass } from "./Glass";
import { Icon } from "./Icon";
import { usePopPanel } from "./usePopPanel";

/** A tile with a number that opens a list over the page (`usePopPanel`). */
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
  const { open, root, button, dismiss } = usePopPanel<HTMLElement>();

  return (
    <section
      {...root}
      id={id}
      className="pop-tile"
      aria-labelledby={`${uid}-title`}
    >
      <button
        {...button}
        type="button"
        className="pop-tile-button"
        aria-controls={`${uid}-panel`}
      >
        <Glass />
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
      <div id={`${uid}-panel`} className="pop-panel" role="group" aria-labelledby={`${uid}-title`} hidden={!open}>
        <div className="pop-panel-head">
          <b aria-hidden="true">{title}</b>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={dismiss}
          >
            <Glass kind="soft" />
            סגירה
          </button>
        </div>
        {children}
      </div>
    </section>
  );
}
