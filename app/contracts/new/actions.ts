"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { extractContract, type ContractFile } from "@/lib/ai/contract-extract";
import { ApprovedContractSchema } from "@/lib/ai/schemas";
import { requireAppUser } from "@/lib/auth";
import { saveApprovedContract } from "@/lib/contracts/save";
import { createClient } from "@/lib/supabase/server";

const BUCKET = "private";
const MAX_FILES = 10;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const EXTENSIONS: Record<ContractFile["mediaType"], string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
};

export type UploadState = { status: "idle" } | { status: "error"; message: string };

function mediaTypeOf(file: File): ContractFile["mediaType"] | null {
  const type = file.type.toLowerCase();
  if (type === "application/pdf" || type === "image/jpeg" || type === "image/png") return type;
  if (type === "image/jpg") return "image/jpeg";
  return null;
}

/**
 * "חוזה חדש": uploads each file to the private bucket (contracts/<uuid>.<ext>), creates a contract_drafts
 * row, then reads every file with Claude on its own, so one failure doesn't stop the others.
 * Saves nothing into properties/leases: that happens only on "אשר ושמור".
 */
export async function uploadContracts(_prev: UploadState, formData: FormData): Promise<UploadState> {
  await requireAppUser();
  const files = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { status: "error", message: "בחרו לפחות קובץ אחד." };
  if (files.length > MAX_FILES) return { status: "error", message: `אפשר להעלות עד ${MAX_FILES} קבצים בכל פעם.` };
  for (const f of files) {
    if (!mediaTypeOf(f)) return { status: "error", message: `הקובץ "${f.name}" אינו PDF או תמונה (JPEG או PNG).` };
    if (f.size > MAX_FILE_BYTES) return { status: "error", message: `הקובץ "${f.name}" גדול מ-20 מגה.` };
  }

  // RLS client: the private bucket and contract_drafts are open only to Tal and Li.
  const supabase = await createClient();
  const uploaded: { id: string; file: ContractFile }[] = [];
  let failedUploads = 0;
  for (const f of files) {
    const mediaType = mediaTypeOf(f)!;
    const bytes = new Uint8Array(await f.arrayBuffer());
    const path = `contracts/${randomUUID()}.${EXTENSIONS[mediaType]}`;
    const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: mediaType });
    if (uploadError) {
      failedUploads++;
      continue;
    }
    const { data, error } = await supabase
      .from("contract_drafts")
      .insert({ path, original_name: f.name.slice(0, 200), status: "waiting" })
      .select("id")
      .single();
    if (error || !data) {
      await supabase.storage.from(BUCKET).remove([path]);
      failedUploads++;
      continue;
    }
    uploaded.push({ id: data.id as string, file: { bytes, mediaType } });
  }
  if (uploaded.length === 0) return { status: "error", message: "לא הצלחנו להעלות את הקבצים. נסו שוב." };

  // Each file on its own: extractContract never throws, and allSettled keeps the others going regardless.
  await Promise.allSettled(
    uploaded.map(async ({ id, file }) => {
      const extracted = await extractContract(file);
      await supabase
        .from("contract_drafts")
        .update(
          extracted
            ? { status: "ready", extracted, error: null }
            : { status: "failed", extracted: null, error: "extraction_failed" },
        )
        .eq("id", id);
    }),
  );

  revalidatePath("/contracts/queue");
  redirect(failedUploads > 0 ? `/contracts/queue?uploadFailed=${failedUploads}` : "/contracts/queue");
}

const DraftId = z.uuid();

export type ApproveState = { status: "idle" } | { status: "error"; message: string; fieldErrors: Record<string, string> };

/** "אשר ושמור": the only path that writes a contract into properties / leases / tenants / guarantees. */
export async function approveContract(draftId: string, values: unknown): Promise<ApproveState> {
  await requireAppUser();
  const id = DraftId.safeParse(draftId);
  if (!id.success) return { status: "error", message: "החוזה לא נמצא.", fieldErrors: {} };

  const parsed = ApprovedContractSchema.safeParse(values);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { status: "error", message: "יש שדות שצריך לתקן לפני השמירה.", fieldErrors };
  }

  const supabase = await createClient();
  const { data: draft } = await supabase
    .from("contract_drafts")
    .select("path, status")
    .eq("id", id.data)
    .maybeSingle();
  if (!draft || draft.status === "approved" || draft.status === "cancelled") {
    return { status: "error", message: "החוזה הזה כבר נשמר או בוטל.", fieldErrors: {} };
  }

  let propertyId: string;
  try {
    ({ propertyId } = await saveApprovedContract(parsed.data, draft.path as string));
  } catch (e) {
    console.error("[approveContract] save failed:", e instanceof Error ? e.message : "unknown");
    return { status: "error", message: "לא הצלחנו לשמור את החוזה. נסו שוב.", fieldErrors: {} };
  }

  revalidatePath("/contracts/queue");
  revalidatePath("/properties");
  // Straight to the new apartment's card, with a "saved" notice.
  redirect(`/properties/${propertyId}?saved=1`);
}

/** "ביטול": deletes the uploaded file and marks the draft cancelled. Nothing else was ever saved. */
export async function cancelDraft(draftId: string): Promise<void> {
  await requireAppUser();
  const id = DraftId.safeParse(draftId);
  if (!id.success) redirect("/contracts/queue");

  const supabase = await createClient();
  const { data: draft } = await supabase
    .from("contract_drafts")
    .select("path, status")
    .eq("id", id.data)
    .maybeSingle();
  if (draft && draft.status !== "approved" && draft.status !== "cancelled") {
    await supabase.storage.from(BUCKET).remove([draft.path as string]);
    await supabase.from("contract_drafts").update({ status: "cancelled" }).eq("id", id.data);
  }
  revalidatePath("/contracts/queue");
  redirect("/contracts/queue");
}
