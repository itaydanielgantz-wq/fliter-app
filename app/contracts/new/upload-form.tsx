"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Glass } from "@/components/Glass";
import { LeaveGuard } from "@/components/LeaveGuard";
import { ApartmentSelect } from "@/components/ApartmentSelect";
import { ContractPhotos, type ContractPhoto } from "@/components/ContractPhotos";
import { NEW_APARTMENT, guessApartment, type ContractApartment } from "@/lib/contracts/apartment";
import {
  CONTRACT_ACCEPT,
  CONTRACT_CONCURRENCY,
  MAX_CONTRACTS_PER_UPLOAD,
  checkContractFile,
  contentTypeOf,
  contractExtension,
  runPool,
} from "@/lib/contracts/drafts";
import { photosToPdf } from "@/lib/contracts/photo-pdf";
import { createClient } from "@/lib/supabase/browser";
import type { DraftItem } from "@/lib/contracts/drafts-server";
import { createDrafts } from "./actions";

type Phase = "ready" | "uploading" | "uploaded" | "failed";
/** `apartment`: "" until picked. `guessed`: filled in from the file name, so Li is asked to check it. */
/** `pages`: a contract photographed page by page; its `file` is made from them when it is uploaded. */
type Row = {
  file: File;
  pages?: ContractPhoto[];
  error: string | null;
  phase: Phase;
  apartment: string;
  guessed: boolean;
  apartmentError: string | null;
};
type Stage = "idle" | "uploading" | "saving" | "reading" | "done";

const PHOTO_CONTRACT = "חוזה מצולם.pdf";

const PHASE_LABELS: Record<Phase, string> = {
  ready: "מוכן להעלאה",
  uploading: "מעלה…",
  uploaded: "הועלה",
  failed: "ההעלאה נכשלה",
};

/**
 * Each picked file gets a "לאיזו דירה?" picker (guessed from the file name when it names one apartment), and
 * nothing is uploaded until every file has its own apartment. Then "העלאה וקריאה":
 * 1. each file goes straight from the browser to the private bucket (contracts/<uuid>.<ext>; RLS lets only Tal
 *    and Li write there), so no contract passes through a request body of ours (Vercel caps those at ~4.5 MB);
 * 2. createDrafts adds one "waiting" draft per uploaded file;
 * 3. the drafts are read one per request, a few at a time ("קורא את החוזים… (X מתוך N)"), then the queue opens.
 * If the tab is closed half way, the queue offers "קרא עכשיו" for what was not read yet.
 */
export function UploadForm({ apartments, picked }: { apartments: ContractApartment[]; picked: string | null }) {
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
    const picks = files.map((file): Row => {
      const guess = guessApartment(file.name.replace(/\.[^.]+$/, ""), apartments)?.id ?? "";
      const fromCard = files.length === 1 && picked ? picked : "";
      return {
        file,
        error: checkContractFile(file),
        phase: "ready",
        apartment: fromCard || guess,
        guessed: !fromCard && guess !== "",
        apartmentError: null,
      };
    });
    setRows((rs) => [...picks, ...rs.filter((r) => r.pages)]);
  }

  /** The photographed pages are one more row, until the last page is removed. */
  function onPages(pages: ContractPhoto[]) {
    setError(null);
    setRows((rs) => {
      const files = rs.filter((r) => !r.pages);
      if (pages.length === 0) return files;
      const before = rs.find((r) => r.pages);
      const empty = {
        file: new File([], PHOTO_CONTRACT),
        error: null,
        apartment: picked ?? "",
        guessed: false,
        apartmentError: null,
      };
      return [...files, { ...(before ?? empty), pages, phase: "ready" }];
    });
  }

  const setApartment = (i: number, apartment: string) =>
    setRows((rs) =>
      rs.map((r, j) => (j === i ? { ...r, apartment, guessed: false } : r)).map((r) => ({ ...r, apartmentError: null })),
    );

  /** Every file needs an apartment, and an apartment takes one contract. Addenda can be several. */
  function apartmentErrors(): (string | null)[] {
    const good = rows.filter((r) => !r.error);
    return rows.map((r) => {
      if (r.error) return null;
      if (!r.apartment) return "בחרו לאיזו דירה החוזה שייך.";
      const hasContract = apartments.find((a) => a.id === r.apartment)?.hasContract;
      if (r.apartment !== NEW_APARTMENT && !hasContract && good.filter((o) => o.apartment === r.apartment).length > 1) {
        return "הדירה הזו נבחרה ליותר מקובץ אחד. לכל דירה חוזה אחד.";
      }
      return null;
    });
  }

  const setPhase = (i: number, phase: Phase) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, phase } : r)));

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (rows.length === 0) return setError("בחרו קובץ או צלמו חוזה.");
    if (rows.length > MAX_CONTRACTS_PER_UPLOAD) return setError(`אפשר להעלות עד ${MAX_CONTRACTS_PER_UPLOAD} קבצים בכל פעם.`);
    const valid = rows.map((r, i) => ({ ...r, i })).filter((r) => !r.error);
    if (valid.length === 0) return setError("אף אחד מהקבצים אינו PDF, Word או תמונה עד 20 מגה.");
    const errors = apartmentErrors();
    const firstBad = errors.findIndex(Boolean);
    if (firstBad !== -1) {
      setRows((rs) => rs.map((r, i) => ({ ...r, apartmentError: errors[i] })));
      setError("לכל חוזה צריך לבחור דירה אחת. תקנו את השורות המסומנות.");
      document.getElementById(`contract-apartment-${firstBad}`)?.focus();
      return;
    }
    setError(null);

    // 1. Straight to storage.
    setStage("uploading");
    const storage = createClient().storage.from("private");
    const uploaded: DraftItem[] = [];
    let tooBig = false;
    await runPool(valid, CONTRACT_CONCURRENCY, async ({ file: picked, pages, apartment, i }) => {
      setPhase(i, "uploading");
      const file = pages ? new File([photosToPdf(pages)], PHOTO_CONTRACT, { type: "application/pdf" }) : picked;
      if (pages && checkContractFile(file)) {
        tooBig = true;
        return setPhase(i, "failed");
      }
      const ext = contractExtension(file)!;
      const path = `contracts/${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await storage
        .upload(path, file, { contentType: contentTypeOf(ext), upsert: false })
        .catch(() => ({ error: new Error("network") }));
      if (uploadError) return setPhase(i, "failed");
      uploaded.push({ path, originalName: file.name, apartment });
      setPhase(i, "uploaded");
    });
    let notUploaded = rows.length - uploaded.length;
    if (uploaded.length === 0) {
      setStage("idle");
      return setError(
        tooBig ? "החוזה המצולם גדול מ-20 מגה. הסירו עמודים שלא צריך ונסו שוב." : "ההעלאה נכשלה. בדקו את החיבור ונסו שוב.",
      );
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

  const fileCount = rows.filter((r) => !r.pages).length;
  const hasBadFiles = rows.some((r) => r.error);
  const fromCard = apartments.find((a) => a.id === picked);
  return (
    <section className="card" aria-labelledby="upload-title">
      <Glass />
      <h2 id="upload-title" className="card-title">
        {fromCard ? `${fromCard.hasContract ? "נספח" : "חוזה"} לדירה: ${fromCard.label}` : "העלאת חוזים"}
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
            accept={CONTRACT_ACCEPT}
            multiple
            aria-label="קובצי חוזה"
            disabled={busy}
            aria-describedby="contract-files-hint"
            onChange={onPick}
          />
          <label htmlFor="contract-files" className="btn btn-secondary file-pick">
            <Glass kind="soft" />
            בחירת קבצים
          </label>
          <p id="contract-files-hint" className="field-hint">
            {fileCount > 0 ? `נבחרו ${fileCount} קבצים. ` : ""}
            <bdi dir="ltr">PDF, Word, JPEG</bdi> או <bdi dir="ltr">PNG</bdi>, עד 20 מגה לקובץ. כל קובץ הוא חוזה נפרד.
          </p>
        </div>
        <ContractPhotos pages={rows.find((r) => r.pages)?.pages ?? []} onChange={onPages} disabled={busy} />

        {rows.length > 0 && (
          <ul className="upload-list" aria-label="הקבצים שנבחרו">
            {rows.map((r, i) => {
              const id = `contract-apartment-${i}`;
              const chosen = apartments.find((a) => a.id === r.apartment);
              const hint = [
                r.guessed ? "זוהתה לפי שם הקובץ, בדקו שזו הדירה הנכונה." : "",
                chosen?.hasContract
                  ? "לדירה הזו כבר יש חוזה. הקובץ יצורף כנספח ויעדכן אותו."
                  : chosen?.lease
                    ? "החוזה ישלים את השכירות שכבר רשומה בדירה."
                    : "",
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <li key={i} data-file={r.file.name}>
                  <div className="upload-file">
                    <bdi>{r.pages ? "חוזה מצולם" : r.file.name}</bdi>
                    {r.pages && <span className="muted">{r.pages.length === 1 ? "עמוד אחד" : `${r.pages.length} עמודים`}</span>}
                    {r.error ? (
                      <span className="field-error">{r.error} הקובץ לא יועלה.</span>
                    ) : (
                      <span className={r.phase === "failed" ? "field-error" : "muted"}>{PHASE_LABELS[r.phase]}</span>
                    )}
                  </div>
                  {!r.error && (
                    <div className="field upload-apartment">
                      <label htmlFor={id}>לאיזו דירה?</label>
                      <ApartmentSelect
                        id={id}
                        aria-label={`לאיזו דירה? ${r.file.name}`}
                        apartments={apartments}
                        value={r.apartment}
                        onChange={(v) => setApartment(i, v)}
                        disabled={busy}
                        aria-invalid={r.apartmentError ? true : undefined}
                        aria-describedby={r.apartmentError || hint ? `${id}-hint` : undefined}
                      />
                      {(r.apartmentError || hint) && (
                        <p id={`${id}-hint`} className={r.apartmentError ? "field-error" : "field-hint"}>
                          {r.apartmentError ?? hint}
                        </p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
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
            <Glass kind="action" />
            {busy ? "עובד על זה…" : "העלאה וקריאה"}
          </button>
        </div>
      </form>
      <LeaveGuard
        active={stage === "idle" && rows.length > 0}
        title="לבטל את החוזה הזה?"
        text="הקבצים והצילומים שבחרתם עוד לא הועלו, והם לא יישמרו."
        confirmLabel="כן, לבטל ולצאת"
      />
    </section>
  );
}
