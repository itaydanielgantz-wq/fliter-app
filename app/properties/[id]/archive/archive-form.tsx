"use client";

import { useActionState, useState } from "react";
import { Glass } from "@/components/Glass";
import { archiveApartments } from "../../archive/actions";

export type ArchiveChoice = { id: string; address: string; tenants: string[]; openFaults: number; guarantees: number };

/** What is still open in the apartment. It doesn't block: the owner takes it from here. */
function stillOpen(c: ArchiveChoice): string | null {
  const parts = [
    c.openFaults === 1 ? "תקלה פתוחה אחת" : c.openFaults ? `${c.openFaults} תקלות פתוחות` : null,
    c.guarantees === 1 ? "בטוחה אחת שלא הוחזרה או הועברה לבעלים" : c.guarantees ? `${c.guarantees} בטוחות שלא הוחזרו או הועברו לבעלים` : null,
  ].filter(Boolean);
  return parts.length ? `עוד פתוח: ${parts.join(", ")}` : null;
}

/** All the owner's apartments are marked: an owner who leaves usually takes them all. */
export function ArchiveForm({ choices }: { choices: ArchiveChoice[] }) {
  const [state, action, pending] = useActionState(archiveApartments, null);
  const [chosen, setChosen] = useState(() => new Set(choices.map((c) => c.id)));
  const toggle = (id: string, on: boolean) =>
    setChosen((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  return (
    <form action={action} className="stack">
      <ul className="stack" style={{ margin: 0, padding: 0, listStyle: "none" }}>
        {choices.map((c) => {
          const open = stillOpen(c);
          return (
            <li key={c.id} className="stack" style={{ gap: "var(--space-2)" }}>
              <div className="btn-row" style={{ alignItems: "center" }}>
                <label className="chip chip-choice">
                  <input
                    type="checkbox"
                    name="property"
                    value={c.id}
                    checked={chosen.has(c.id)}
                    onChange={(e) => toggle(c.id, e.target.checked)}
                  />
                  {c.address}
                </label>
                <span className="muted">{c.tenants.length ? `דיירים: ${c.tenants.join(", ")}` : "בלי דיירים"}</span>
              </div>
              {open ? (
                <p className="notice notice-warning" role="note" style={{ margin: 0 }}>
                  {open}.
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      {state ? (
        <p className="notice notice-error" role="alert">
          {state.message}
        </p>
      ) : null}
      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={pending || chosen.size === 0}>
          <Glass kind="action" />
          {pending ? "מעביר…" : chosen.size === 1 ? "להעביר דירה אחת לארכיון" : `להעביר ${chosen.size} דירות לארכיון`}
        </button>
      </div>
    </form>
  );
}
