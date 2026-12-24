"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { TENANT_CATEGORIES } from "@/lib/tenant/categories";
import { MAX_DESCRIPTION_LENGTH, fitsInOneRequest, validateUploads } from "@/lib/tenant/limits";
import { submitTenantTicket, type SubmitResult } from "./actions";
import { FILE_MESSAGES, PHOTOS_TOO_BIG_TOGETHER, SENT, SUBMIT_MESSAGES } from "./messages";

// Phone photos are big. The browser shrinks each one (longest side 1600px, JPEG quality 0.8) before sending,
// so five photos stay well under the Server Action body limit (4 MB in next.config.ts, under Vercel's ~4.5 MB).
// If they are still too big together, it shrinks them harder (1200px, 0.7), and if even that is too much
// (e.g. HEIC photos Chrome can't decode, sent as they are) it asks for fewer photos instead of failing.
// The server checks every file again.
const MAX_SIDE = 1600;
const JPEG_QUALITY = 0.8;
const SMALLER = { maxSide: 1200, quality: 0.7 };

/** The file's type; some browsers leave HEIC photos with an empty type, so fall back to the extension. */
function typeOf(file: File): string {
  if (file.type) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "heic") return "image/heic";
  if (ext === "heif") return "image/heif";
  return "";
}

async function shrink(file: File, { maxSide, quality } = { maxSide: MAX_SIDE, quality: JPEG_QUALITY }): Promise<File> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file; // can't decode here (e.g. HEIC in Chrome): send the original
  }
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#fff"; // a transparent PNG would otherwise turn black as JPEG
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob || (blob.size >= file.size && typeOf(file) === "image/jpeg")) return file;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "photo"}.jpg`, { type: "image/jpeg" });
  } catch {
    return file;
  } finally {
    bitmap.close();
  }
}

/** Count and type are known as soon as photos are picked; size is checked after shrinking. */
function quickCheck(files: File[]): string | null {
  const check = validateUploads(files.map((f) => ({ type: typeOf(f), size: 0 })));
  return check === "ok" ? null : FILE_MESSAGES[check];
}

function messageFor(result: Exclude<SubmitResult, { ok: true }>): string {
  return result.reason === "file" ? FILE_MESSAGES[result.file] : SUBMIT_MESSAGES[result.reason];
}

export function TenantTicketForm({ token }: { token: string }) {
  const router = useRouter();
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  function onPhotos(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    setFiles(picked);
    setSent(false);
    setError(quickCheck(picked));
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setSent(false);
    const form = e.currentTarget;
    const data = new FormData(form);
    const category = data.get("category");
    const description = String(data.get("description") ?? "").trim();
    if (!category || !description) return setError(SUBMIT_MESSAGES.form);
    const early = quickCheck(files);
    if (early) return setError(early);

    setBusy(true);
    setError(null);
    try {
      let photos = await Promise.all(files.map((f) => shrink(f)));
      if (!fitsInOneRequest(photos.map((p) => p.size))) photos = await Promise.all(files.map((f) => shrink(f, SMALLER)));
      if (!fitsInOneRequest(photos.map((p) => p.size))) return setError(PHOTOS_TOO_BIG_TOGETHER);
      const check = validateUploads(photos.map((f) => ({ type: typeOf(f), size: f.size })));
      if (check !== "ok") return setError(FILE_MESSAGES[check]);

      const body = new FormData();
      body.set("category", String(category));
      body.set("description", description);
      for (const p of photos) body.append("photos", p);
      const result = await submitTenantTicket(token, body);
      if (!result.ok) return setError(messageFor(result));

      formRef.current?.reset();
      setFiles([]);
      setSent(true);
      router.refresh();
    } catch {
      setError(SUBMIT_MESSAGES.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={formRef} className="stack" onSubmit={onSubmit} noValidate>
      <fieldset className="field tenant-fieldset">
        <legend>מה סוג התקלה?</legend>
        <div className="chip-row">
          {TENANT_CATEGORIES.map((c) => (
            <label key={c} className="chip chip-choice">
              <input type="radio" name="category" value={c} />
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
          maxLength={MAX_DESCRIPTION_LENGTH}
        />
        <p className="field-hint">כתבו במילים פשוטות איפה ומה. עד {MAX_DESCRIPTION_LENGTH} תווים.</p>
      </div>

      <div className="field">
        <span className="label">תמונות (עד 5)</span>
        {/* The native file input shows the browser's own words; a Hebrew button-label stands in for it. */}
        <input
          id={`${uid}-photos`}
          type="file"
          accept="image/*"
          multiple
          className="visually-hidden file-pick-input"
          aria-label="תמונות (עד 5)"
          onChange={onPhotos}
        />
        <label htmlFor={`${uid}-photos`} className="btn btn-secondary file-pick">
          צילום או בחירת תמונות
        </label>
        <p className="field-hint">
          {files.length > 0 ? `נבחרו ${files.length} תמונות` : "אפשר לצלם או לבחור מהגלריה. לא חובה."}
        </p>
      </div>

      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}

      {/* Next to the button: the tenant has just pressed it, so this is the part of the page on the screen. */}
      <p role="status" className={sent ? "notice" : "visually-hidden"}>
        {sent ? SENT : ""}
      </p>

      <button type="submit" className="btn btn-primary tenant-submit" disabled={busy}>
        {busy ? "שולחים…" : "שליחה"}
      </button>
    </form>
  );
}
