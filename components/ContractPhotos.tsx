"use client";

import { useId, useState } from "react";
import { toPhotoPage, type PhotoPage } from "@/lib/contracts/photo-pdf";
import { Glass } from "./Glass";

export type ContractPhoto = PhotoPage & { id: string; url: string };

/** A lease is rarely longer, and the file has to stay under the upload limit. */
const MAX_PAGES = 30;

/** Without `capture` (no picker forces the camera), Chrome on Android 14 and up offers only the gallery for "image/*".
 *  A second, made-up type brings its camera choice back. A file that is not a photo is refused in toPhotoPage. */
const CAMERA_ACCEPT = "image/*,android/allowCamera";

/** "חוזה מצולם": photograph a contract page after page, or pick its photos. They make one contract, in this order. */
export function ContractPhotos({
  pages,
  onChange,
  disabled,
}: {
  pages: ContractPhoto[];
  onChange: (pages: ContractPhoto[]) => void;
  disabled: boolean;
}) {
  const id = useId();
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const off = disabled || adding;

  async function add(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const files = Array.from(input.files ?? []);
    input.value = ""; // the next photo may have the same name
    if (files.length === 0) return;
    setError(null);
    setAdding(true);
    const added: ContractPhoto[] = [];
    let bad = 0;
    // One at a time: a phone has little memory for several full-size photos at once.
    for (const file of files.slice(0, MAX_PAGES - pages.length)) {
      try {
        added.push({ ...(await toPhotoPage(file)), id: crypto.randomUUID(), url: URL.createObjectURL(file) });
      } catch {
        bad++;
      }
    }
    if (bad) setError(bad === 1 ? "תמונה אחת לא נפתחה ולא נוספה. צלמו אותה שוב." : `${bad} תמונות לא נפתחו ולא נוספו. צלמו אותן שוב.`);
    else if (pages.length + files.length > MAX_PAGES) setError(`אפשר עד ${MAX_PAGES} עמודים בחוזה מצולם.`);
    setAdding(false);
    if (added.length) onChange([...pages, ...added]);
  }

  function remove(page: ContractPhoto) {
    URL.revokeObjectURL(page.url);
    onChange(pages.filter((p) => p.id !== page.id));
  }

  return (
    <div className="field" role="group" aria-labelledby={`${id}-title`} aria-describedby={`${id}-hint`}>
      <span id={`${id}-title`} className="label">
        חוזה מצולם
      </span>
      <div className="btn-row">
        <span>
          <input
            id={`${id}-camera`}
            type="file"
            accept={CAMERA_ACCEPT}
            className="visually-hidden file-pick-input"
            disabled={off}
            onChange={add}
          />
          <label htmlFor={`${id}-camera`} className="btn btn-secondary file-pick">
            <Glass kind="soft" />
            {pages.length ? "צילום העמוד הבא" : "צילום עמוד"}
          </label>
        </span>
        <span>
          <input
            id={`${id}-gallery`}
            type="file"
            accept="image/*"
            multiple
            className="visually-hidden file-pick-input"
            disabled={off}
            onChange={add}
          />
          <label htmlFor={`${id}-gallery`} className="btn btn-secondary file-pick">
            <Glass kind="soft" />
            בחירת תמונות של העמודים
          </label>
        </span>
      </div>
      <p id={`${id}-hint`} className="field-hint">
        מצלמים עמוד אחרי עמוד, לפי הסדר. כל העמודים נשמרים כחוזה אחד.
      </p>
      <p role="status" className={adding ? "field-hint" : "visually-hidden"}>
        {adding ? "מוסיף את העמודים…" : pages.length ? `צולמו ${pages.length} עמודים` : ""}
      </p>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {pages.length > 0 && (
        <ol className="photo-grid contract-pages" aria-label="עמודי החוזה">
          {pages.map((p, i) => (
            <li key={p.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a photo still on this device */}
              <img src={p.url} alt={`עמוד ${i + 1}`} />
              <span>עמוד {i + 1}</span>
              <button type="button" className="btn btn-danger" disabled={off} onClick={() => remove(p)} aria-label={`הסרת עמוד ${i + 1}`}>
                הסרה
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
