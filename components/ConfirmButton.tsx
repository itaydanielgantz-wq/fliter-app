"use client";

import { Glass } from "./Glass";
import { useId, useRef, type ReactNode, type RefObject } from "react";

/**
 * The dialog before a step that can't be undone: it says what will happen, and nothing happens until "confirmLabel" is
 * pressed. Escape or "ביטול" closes it. Open it with `ref.current?.showModal()`.
 */
export function ConfirmDialog({
  ref,
  title,
  text,
  confirmLabel,
  onConfirm,
}: {
  ref: RefObject<HTMLDialogElement | null>;
  title: string;
  text: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
}) {
  const uid = useId();
  return (
    <dialog ref={ref} className="confirm-dialog" aria-labelledby={`${uid}-title`} aria-describedby={`${uid}-text`}>
      <h2 id={`${uid}-title`} className="card-title">
        {title}
      </h2>
      <p id={`${uid}-text`}>{text}</p>
      <div className="btn-row">
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => {
            ref.current?.close();
            onConfirm();
          }}
        >
          {confirmLabel}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => ref.current?.close()}>
          <Glass kind="soft" />
          ביטול
        </button>
      </div>
    </dialog>
  );
}

/** A button for a step that can't be undone (end a lease, delete an upload): it opens a ConfirmDialog. */
export function ConfirmButton({
  children,
  title,
  text,
  confirmLabel,
  onConfirm,
  disabled,
  className = "btn btn-danger",
  describedBy,
}: {
  children: ReactNode;
  title: string;
  text: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  disabled?: boolean;
  className?: string;
  describedBy?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => ref.current?.showModal()} disabled={disabled} aria-describedby={describedBy}>
        {children}
      </button>
      <ConfirmDialog ref={ref} title={title} text={text} confirmLabel={confirmLabel} onConfirm={onConfirm} />
    </>
  );
}
