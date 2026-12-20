"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  CONTRACT_CONCURRENCY,
  MAX_CONTRACTS_PER_UPLOAD,
  checkContractFile,
  contentTypeOf,
  contractExtension,
  runPool,
} from "@/lib/contracts/drafts";
import { createClient } from "@/lib/supabase/browser";
import { createDrafts } from "./actions";

type Phase = "ready" | "uploading" | "uploaded" | "failed";
type Row = { file: File; error: string | null; phase: Phase };
type Stage = "idle" | "uploading" | "saving" | "reading" | "done";

const PHASE_LABELS: Record<Phase, string> = {
  ready: "מוכן להעלאה",
  uploading: "מעלה…",
  uploaded: "הועלה",
  failed: "ההעלאה נכשלה",
};

/**
 * "העלאה וקריאה":
 * 1. each file goes straight from the browser to the private bucket (contracts/<uuid>.<ext>; RLS lets only Tal
 *    and Li write there), so no contract passes through a request body of ours (Vercel caps those at ~4.5 MB);
 * 2. createDrafts adds one "waiting" draft per uploaded file;
 * 3. the drafts are read one per request, a few at a time ("קורא את החוזים… (X מתוך N)"), then the queue opens.
 * If the tab is closed half way, the queue offers "קרא עכשיו" for what was not read yet.
 */
export function UploadForm() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [stage, setStage] = useState<Stage>("idle");
  const [error, setError] = useState<string | null>(null);
  const [read, setRead] = useState({ done: 0, total: 0 });
  const busy = stage !== "idle";

  // Files not yet uploaded would be lost: ask before leaving while uploading.
  useEffect(() => {
    if (stage !== "uploading") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [stage]);

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    setError(files.length > MAX_CONTRACTS_PER_UPLOAD ? `אפשר להעלות עד ${MAX_CONTRACTS_PER_UPLOAD} קבצים בכל פעם.` : null);
    setRows(files.map((file) => ({ file, error: checkContractFile(file), phase: "ready" })));
  }

  const setPhase = (i: number, phase: Phase) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, phase } : r)));

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (rows.length === 0) return setError("בחרו לפחות קובץ אחד.");
    if (rows.length > MAX_CONTRACTS_PER_UPLOAD) return setError(`אפשר להעלות עד ${MAX_CONTRACTS_PER_UPLOAD} קבצים בכל פעם.`);
    const valid = rows.map((r, i) => ({ ...r, i })).filter((r) => !r.error);
    if (valid.length === 0) return setError("אף אחד מהקבצים אינו PDF או תמונה עד 20 מגה.");
    setError(null);

    // 1. Straight to storage.
    setStage("uploading");
    const storage = createClient().storage.from("private");
    const uploaded: { path: string; originalName: string }[] = [];
    await runPool(valid, CONTRACT_CONCURRENCY, async ({ file, i }) => {
      setPhase(i, "uploading");
      const ext = contractExtension(file.type)!;
      const path = `contracts/${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await storage
        .upload(path, file, { contentType: contentTypeOf(ext), upsert: false })
        .catch(() => ({ error: new Error("network") }));
      if (uploadError) return setPhase(i, "failed");
      uploaded.push({ path, originalName: file.name });
      setPhase(i, "uploaded");
    });
    let notUploaded = rows.length - uploaded.length;
    if (uploaded.length === 0) {
      setStage("idle");
      return setError("ההעלאה נכשלה. בדקו את החיבור ונסו שוב.");
    }

    // 2. One "waiting" draft per uploaded file.
    setStage("saving");
    let ids: string[] = [];
    try {
      const result = await createDrafts(uploaded);
      if (!result.ok) throw new Error("createDrafts");
      ids = result.ids.filter((id): id is string => id !== null);
      notUploaded += uploaded.length - ids.length;
    } catch {
      setStage("idle");
      return setError("לא הצלחנו לשמור את הקבצים לבדיקה. נסו שוב.");
    }
    if (ids.length === 0) {
      setStage("idle");
      return setError("לא הצלחנו לשמור את הקבצים לבדיקה. נסו שוב.");
    }

    // 3. Read them, a few at a time, one contract per request. A failure leaves the draft for the queue.
    setStage("reading");
    setRead({ done: 0, total: ids.length });
    await runPool(ids, CONTRACT_CONCURRENCY, async (id) => {
      try {
        await fetch(`/api/contracts/drafts/${id}/read`, { method: "POST" });
      } finally {
        setRead((r) => ({ ...r, done: r.done + 1 }));
      }
    });

    setStage("done");
    router.push(notUploaded > 0 ? `/contracts/queue?uploadFailed=${notUploaded}` : "/contracts/queue");
  }

  const hasBadFiles = rows.some((r) => r.error);
  return (
    <section className="card" aria-labelledby="upload-title">
      <h2 id="upload-title" className="card-title">
        העלאת חוזים
      </h2>
      <form onSubmit={onSubmit} aria-labelledby="upload-title" noValidate>
        <div className="field">
          <span className="label">קובצי חוזה</span>
          {/* The native file input shows the browser's own English words; a Hebrew label-button stands in for it. */}
          <input
            id="contract-files"
            name="files"
            type="file"
            className="visually-hidden file-pick-input"
            accept="application/pdf,image/jpeg,image/png"
            multiple
            aria-label="קובצי חוזה"
            disabled={busy}
            aria-describedby="contract-files-hint"
            onChange={onPick}
          />
          <label htmlFor="contract-files" className="btn btn-secondary file-pick">
            בחירת קבצים
          </label>
          <p id="contract-files-hint" className="field-hint">
            {rows.length > 0 ? `נבחרו ${rows.length} קבצים. ` : ""}
            <bdi dir="ltr">PDF, JPEG</bdi> או <bdi dir="ltr">PNG</bdi>, עד 20 מגה לקובץ. אפשר לבחור הרבה קבצים יחד.
          </p>
        </div>

        {rows.length > 0 && (
          <ul className="stack" aria-label="הקבצים שנבחרו" style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {rows.map((r, i) => (
              <li key={i} data-file={r.file.name}>
                <span>{r.file.name}</span>
                {" · "}
                {r.error ? (
                  <span className="field-error">{r.error} הקובץ לא יועלה.</span>
                ) : (
                  <span className={r.phase === "failed" ? "field-error" : "muted"}>{PHASE_LABELS[r.phase]}</span>
                )}
              </li>
            ))}
          </ul>
        )}

        {hasBadFiles && !error && (
          <p className="notice notice-warning" role="alert">
            חלק מהקבצים לא יועלו. השאר יועלו וייקראו.
          </p>
        )}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <p className="notice" role="status" aria-live="polite" hidden={stage === "idle"}>
          {stage === "uploading" && "מעלה את הקבצים…"}
          {stage === "saving" && "שומר את הקבצים לבדיקה…"}
          {(stage === "reading" || stage === "done") && `קורא את החוזים… (${read.done} מתוך ${read.total})`}
        </p>
        <div className="btn-row">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "עובד על זה…" : "העלאה וקריאה"}
          </button>
        </div>
      </form>
    </section>
  );
}
