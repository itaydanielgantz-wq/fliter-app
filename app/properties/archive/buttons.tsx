"use client";

import { useState, useTransition } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Glass } from "@/components/Glass";
import { deleteApartment, restoreApartment } from "./actions";

function Failed({ message }: { message: string | null }) {
  return message ? (
    <span className="field-error" role="alert">
      {message}
    </span>
  ) : null;
}

export function RestoreButton({ propertyId, small }: { propertyId: string; small?: boolean }) {
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button
        type="button"
        className={`btn btn-primary${small ? " btn-sm" : ""}`}
        disabled={pending}
        // On success the action opens the apartment's card.
        onClick={() => start(async () => setMessage((await restoreApartment(propertyId))?.message ?? null))}
      >
        <Glass kind="action" />
        {pending ? "מחזיר…" : "החזרה לניהול"}
      </button>
      <Failed message={message} />
    </>
  );
}

export function DeleteButton({ propertyId, address }: { propertyId: string; address: string }) {
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <ConfirmButton
        className="btn btn-danger btn-sm"
        title={`למחוק לצמיתות את ${address}?`}
        text="הדירה, השוכרים, החוזים, התקלות, התמונות וכל הקבצים יימחקו, וגם בעל הדירה אם אין לו דירות אחרות במערכת. סכומי ההכנסה של החודשים שעברו יישמרו בלי פרטים. אי אפשר לשחזר."
        confirmLabel="כן, למחוק לצמיתות"
        disabled={pending}
        onConfirm={() => start(async () => setMessage((await deleteApartment(propertyId))?.message ?? null))}
      >
        {pending ? "מוחק…" : "מחיקה לצמיתות"}
      </ConfirmButton>
      <Failed message={message} />
    </>
  );
}
