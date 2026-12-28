"use client";

import { useId, type ReactNode } from "react";
import { Glass } from "./Glass";
import { Icon } from "./Icon";
import { usePopPanel } from "./usePopPanel";

/** This month's expected rent, big. It opens what the amount is made of (`children`) over the chart. */
export function IncomeFigure({ amount, basis, children }: { amount: string; basis: string; children: ReactNode }) {
  const uid = useId();
  const { open, root, button, dismiss } = usePopPanel<HTMLDivElement>();
  return (
    <div className="income-figure" {...root}>
      <button {...button} type="button" className="kpi kpi-hero" aria-controls={`${uid}-panel`}>
        <span className="kpi-label" id={`${uid}-title`}>
          שכר דירה צפוי החודש
        </span>
        <span className="kpi-value">
          <span className="ltr">{amount}</span>
        </span>
        <span className="kpi-sub">
          {basis}
          <Icon name="chevron" />
        </span>
      </button>
      <div id={`${uid}-panel`} className="pop-panel" role="group" aria-label="ממה מורכב הסכום" hidden={!open}>
        <div className="pop-panel-head">
          <b aria-hidden="true">ממה מורכב הסכום</b>
          <button type="button" className="btn btn-secondary btn-sm" onClick={dismiss}>
            <Glass kind="soft" />
            סגירה
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
