"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import { Glass } from "@/components/Glass";
import { ApartmentPicker } from "@/components/ApartmentPicker";
import { firstMissingRequired } from "@/lib/forms/required";
import type { ApartmentOption } from "@/lib/properties/apartment-options";
import { createClient } from "@/lib/supabase/browser";
import { TENANT_CATEGORIES } from "@/lib/tenant/categories";
import { MAX_DESCRIPTION_LENGTH, MAX_PHOTOS, PHOTO_EXTENSIONS, isAllowedPhotoType, validateUploads, type PhotoType } from "@/lib/tenant/limits";
import { createStaffTicket, saveTicketPhotos } from "./actions";

type State =
  | { status: "idle" }
  | { status: "busy"; message: string }
  | { status: "error"; message: string; ticketId?: string };

const FILE_MESSAGES = {
  count: `אפשר לצרף עד ${MAX_PHOTOS} תמונות.`,
  type: "אפשר לצרף רק תמונות.",
  size: "כל תמונה יכולה להיות עד 10 מגה.",
} as const;

/**
 * Tal (on the phone, 375px) or Li opens a fault for a tenant who called. The ticket is created by a server
 * action; then the photos go straight from the browser to the private bucket at tickets/<id>/<uuid>.<ext>
 * (RLS lets only Tal and Li write there) and a second action records them.
 */
export function NewTicketForm({ apartments }: { apartments: ApartmentOption[] }) {
  const router = useRouter();
  const uid = useId();
  const filesRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ status: "idle" });
  const [picked, setPicked] = useState(0);
  const busy = state.status === "busy";

  // onSubmit (not a form action): React resets a form after its action runs, and an error must keep what Tal
  // typed and picked (apartment, category, description, photos).
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const missing = firstMissingRequired(e.currentTarget);
    if (missing) {
      missing.field.focus();
      return setState({ status: "error", message: missing.message });
    }
    const formData = new FormData(e.currentTarget);
    const files = Array.from(filesRef.current?.files ?? []).filter((f) => f.size > 0);
    const check = validateUploads(files.map((f) => ({ type: f.type, size: f.size })));
    if (check !== "ok") return setState({ status: "error", message: FILE_MESSAGES[check] });

    setState({ status: "busy", message: "פותחים את התקלה…" });
    const result = await createStaffTicket({
      propertyId: String(formData.get("propertyId") ?? ""),
      category: String(formData.get("category") ?? ""),
      description: String(formData.get("description") ?? ""),
    });
    if (result.status === "error") return setState(result);
    const ticketId = result.id;

    if (files.length) {
      setState({ status: "busy", message: "מעלים את התמונות…" });
      const bucket = createClient().storage.from("private");
      const uploaded: string[] = [];
      for (const f of files) {
        const type = (isAllowedPhotoType(f.type) ? f.type.toLowerCase().replace("image/jpg", "image/jpeg") : "image/jpeg") as PhotoType;
        const path = `tickets/${ticketId}/${crypto.randomUUID()}.${PHOTO_EXTENSIONS[type] ?? "jpg"}`;
        const { error } = await bucket.upload(path, f, { contentType: type, upsert: false });
        if (error) break;
        uploaded.push(path);
      }
      const saved = uploaded.length === files.length && (await saveTicketPhotos(ticketId, uploaded));
      if (!saved) {
        if (uploaded.length) await bucket.remove(uploaded);
        return setState({ status: "error", message: "התקלה נפתחה, אבל התמונות לא עלו.", ticketId });
      }
    }
    router.push(`/tickets/${ticketId}`);
  }

  return (
    <form onSubmit={submit} className="stack" noValidate>
      <div className="field">
        <label htmlFor={`${uid}-property`}>דירה</label>
        <ApartmentPicker
          id={`${uid}-property`}
          name="propertyId"
          apartments={apartments}
          required
          data-required-message="בחרו דירה."
          disabled={busy}
        />
      </div>

      <fieldset className="field tenant-fieldset" disabled={busy}>
        <legend>מה סוג התקלה?</legend>
        <div className="chip-row">
          {TENANT_CATEGORIES.map((c) => (
            <label key={c} className="chip chip-choice">
              <input type="radio" name="category" value={c} required data-required-message="בחרו את סוג התקלה." />
              {c}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="field">
        <label htmlFor={`${uid}-description`}>מה קרה?</label>
        <textarea
          id={`${uid}-description`}
          name="description"
          className="textarea"
          rows={4}
          required
          data-required-message="כתבו בקצרה מה קרה."
          maxLength={MAX_DESCRIPTION_LENGTH}
          disabled={busy}
        />
      </div>

      <div className="field">
        <span className="label">תמונות (לא חובה, עד {MAX_PHOTOS})</span>
        <input
          ref={filesRef}
          id={`${uid}-photos`}
          className="visually-hidden file-pick-input"
          type="file"
          accept="image/*"
          multiple
          aria-label={`תמונות (לא חובה, עד ${MAX_PHOTOS})`}
          disabled={busy}
          onChange={(e) => {
            setPicked(e.target.files?.length ?? 0);
            setState({ status: "idle" });
          }}
        />
        <label htmlFor={`${uid}-photos`} className="btn btn-secondary file-pick">
          <Glass kind="soft" />
          צילום או בחירת תמונות
        </label>
        <p className="field-hint">{picked > 0 ? `נבחרו ${picked} תמונות` : "אפשר לצלם או לבחור מהגלריה."}</p>
      </div>

      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          <Glass kind="action" />
          פתיחת התקלה
        </button>
      </div>
      <p role="status" aria-live="polite" style={{ margin: 0 }}>
        {state.status === "busy" ? state.message : ""}
      </p>
      {state.status === "error" && (
        <p className="notice notice-error" role="alert">
          {state.message}
          {state.ticketId && (
            <>
              {" "}
              <Link href={`/tickets/${state.ticketId}`}>לתקלה</Link>
            </>
          )}
        </p>
      )}
    </form>
  );
}
