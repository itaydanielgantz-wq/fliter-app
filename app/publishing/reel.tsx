"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Glass } from "@/components/Glass";
import { MIN_REEL_PHOTOS } from "@/lib/reel/limits";
import { createClient } from "@/lib/supabase/browser";

type Reel = { path: string; url: string | null | undefined; cover: string | null | undefined; current: boolean };

/** The apartment's reel: make it, watch it, save it to the phone. Muse gets it only while it matches the card. */
export function ReelBox({ id, name, photos, reel }: { id: string; name: string; photos: number; reel: Reel | null }) {
  const router = useRouter();
  const file = useRef<{ path: string; file: File } | null>(null);
  const [busy, setBusy] = useState<"make" | "save" | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  if (photos < MIN_REEL_PHOTOS && !reel) {
    const left = MIN_REEL_PHOTOS - photos;
    return (
      <p className="muted">
        {left === 1 ? "עוד תמונה אחת" : `עוד ${left} תמונות`} ואפשר ליצור סרטון.{" "}
        <Link href={`/properties/${id}#photos`}>הוספת תמונות</Link>
      </p>
    );
  }

  async function make() {
    setBusy("make");
    setMessage(null);
    const res = await fetch(`/api/reels/${id}`, { method: "POST" }).catch(() => null);
    const failed = res?.ok ? null : (((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? "");
    if (failed === null) router.refresh();
    else setMessage({ text: /[א-ת]/.test(failed) ? failed : "יצירת הסרטון נכשלה. נסו שוב בעוד רגע.", error: true });
    setBusy(null);
  }

  // Phone: the share sheet, with "save video". Computer: a download.
  async function save(path: string) {
    setBusy("save");
    setMessage(null);
    try {
      if (file.current?.path !== path) {
        const { data } = await createClient().storage.from("private").download(path);
        if (!data) throw new Error("download");
        file.current = { path, file: new File([data], `fliter-${id.slice(0, 8)}.mp4`, { type: "video/mp4" }) };
      }
      const f = file.current.file;
      if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [f] })) {
        await navigator.share({ files: [f] });
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(f);
        a.download = f.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      }
    } catch (e) {
      const why = e instanceof DOMException ? e.name : "";
      // A phone opens the share sheet only right after a tap; the file is here now, so the next tap opens it.
      if (why === "NotAllowedError") setMessage({ text: "הסרטון ירד. לחצו שוב על שמירת הסרטון.", error: false });
      else if (why !== "AbortError") setMessage({ text: "לא הצלחנו לשמור את הסרטון. נסו שוב.", error: true });
    }
    setBusy(null);
  }

  return (
    <div className="stack reel">
      {reel ? (
        <>
          <video src={reel.url ?? undefined} poster={reel.cover ?? undefined} controls playsInline preload="none" aria-label={`סרטון: ${name}`} />
          {reel.current ? null : (
            <p className="notice notice-warning">הפרטים או התמונות השתנו מאז שהסרטון נוצר, ולכן Muse לא מקבל אותו. צרו אותו מחדש.</p>
          )}
        </>
      ) : null}
      <div className="btn-row">
        {reel?.current ? (
          <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => save(reel.path)}>
            <Glass kind="action" />
            שמירת הסרטון
          </button>
        ) : null}
        {photos >= MIN_REEL_PHOTOS ? (
          <button type="button" className={`btn ${reel?.current ? "btn-secondary" : "btn-primary"}`} disabled={busy !== null} onClick={make}>
            <Glass key={reel?.current ? "soft" : "action"} kind={reel?.current ? "soft" : "action"} />
            {reel ? "יצירת הסרטון מחדש" : "יצירת סרטון מהתמונות"}
          </button>
        ) : null}
      </div>
      {busy === "make" ? (
        <p className="muted" role="status">
          מכין את הסרטון. זה לוקח בערך דקה, וצריך להשאיר את הדף פתוח.
        </p>
      ) : null}
      {message ? (
        <p className={message.error ? "notice notice-error" : "muted"} role={message.error ? "alert" : "status"}>
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
