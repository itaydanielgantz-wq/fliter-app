"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { Glass } from "@/components/Glass";
import { PHOTO_KIND_LABELS, type PhotoKind } from "@/lib/properties/status";
import { createClient } from "@/lib/supabase/browser";
import { savePropertyPhotos } from "./actions";


const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_FILES = 30;

const EXT_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

type State =
  | { status: "idle" }
  | { status: "uploading"; done: number; total: number }
  | { status: "ok"; count: number }
  | { status: "error"; message: string };

/**
 * Tal's photo upload (works at 375px): take photos with the phone camera or choose them, then upload.
 * The files go straight from the browser to the private bucket (RLS lets only Tal and Li write there),
 * at photos/<propertyId>/<uuid>.<ext>; then a server action records them in property_photos.
 * Pass `kind` to fix the kind (the end-of-contract checklist uses "moveout"); otherwise Tal picks it.
 */
export function PropertyPhotoUpload({ propertyId, kind: fixedKind }: { propertyId: string; kind?: PhotoKind }) {
  const router = useRouter();
  const uid = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<PhotoKind>(fixedKind ?? "handover");
  const [state, setState] = useState<State>({ status: "idle" });
  const [picked, setPicked] = useState(0);
  const busy = state.status === "uploading";

  async function upload() {
    const files = Array.from(inputRef.current?.files ?? []);
    if (files.length === 0) return setState({ status: "error", message: "לא נבחרו תמונות." });
    if (files.length > MAX_FILES) return setState({ status: "error", message: `אפשר להעלות עד ${MAX_FILES} תמונות בכל פעם.` });
    for (const f of files) {
      if (!f.type.startsWith("image/")) return setState({ status: "error", message: `הקובץ "${f.name}" אינו תמונה.` });
      // The private bucket takes only these photo types (migration 0003).
      if (!EXT_BY_TYPE[f.type]) return setState({ status: "error", message: `הקובץ "${f.name}" הוא סוג תמונה שאי אפשר לשמור.` });
      if (f.size > MAX_FILE_BYTES) return setState({ status: "error", message: `התמונה "${f.name}" גדולה מ-20 מגה.` });
    }

    const supabase = createClient();
    const bucket = supabase.storage.from("private");
    const uploaded: string[] = [];
    setState({ status: "uploading", done: 0, total: files.length });
    for (const f of files) {
      const ext = EXT_BY_TYPE[f.type] ?? "jpg";
      const path = `photos/${propertyId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await bucket.upload(path, f, { contentType: f.type || "image/jpeg", upsert: false });
      if (error) {
        if (uploaded.length) await bucket.remove(uploaded);
        return setState({ status: "error", message: "ההעלאה נכשלה. בדקו את החיבור ונסו שוב." });
      }
      uploaded.push(path);
      setState({ status: "uploading", done: uploaded.length, total: files.length });
    }

    const result = await savePropertyPhotos(propertyId, fixedKind ?? kind, uploaded);
    if (result.status === "error") {
      await bucket.remove(uploaded);
      return setState(result);
    }
    if (inputRef.current) inputRef.current.value = "";
    setPicked(0);
    setState({ status: "ok", count: result.count });
    router.refresh();
  }

  return (
    <div className="stack">
      {!fixedKind && (
        <div className="field">
          <label htmlFor={`${uid}-kind`}>סוג התמונות</label>
          <select
            id={`${uid}-kind`}
            className="select"
            value={kind}
            disabled={busy}
            onChange={(e) => setKind(e.target.value as PhotoKind)}
          >
            <option value="handover">{PHOTO_KIND_LABELS.handover}</option>
            <option value="moveout">{PHOTO_KIND_LABELS.moveout}</option>
            <option value="listing">{PHOTO_KIND_LABELS.listing}</option>
          </select>
        </div>
      )}
      <div className="field">
        {/* The native file input shows the browser's own English words; a Hebrew label-button stands in for it.
            No `capture`: the phone then offers both the camera and choosing several photos from the gallery. */}
        <input
          ref={inputRef}
          id={`${uid}-files`}
          className="visually-hidden file-pick-input"
          type="file"
          accept="image/*"
          multiple
          aria-label="צילום או בחירת תמונות"
          disabled={busy}
          onChange={(e) => {
            setPicked(e.target.files?.length ?? 0);
            setState({ status: "idle" });
          }}
        />
        <label htmlFor={`${uid}-files`} className="btn btn-secondary file-pick">
          <Glass kind="soft" />
          צילום או בחירת תמונות
        </label>
        <p className="field-hint">{picked > 0 ? `נבחרו ${picked} תמונות` : "אפשר לצלם עכשיו או לבחור כמה תמונות מהגלריה."}</p>
      </div>
      <div className="btn-row">
        <button type="button" className="btn btn-primary" onClick={upload} disabled={busy}>
          <Glass kind="action" />
          העלאת התמונות
        </button>
      </div>
      <p role="status" aria-live="polite">
        {state.status === "uploading" && `מעלה ${state.done} מתוך ${state.total}…`}
        {state.status === "ok" && `התמונות נשמרו (${state.count}).`}
      </p>
      {state.status === "error" && (
        <p className="notice notice-error" role="alert">
          {state.message}
        </p>
      )}
    </div>
  );
}
