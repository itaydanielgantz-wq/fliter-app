"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ApprovedContractSchema } from "@/lib/ai/schemas";
import { requireAppUser } from "@/lib/auth";
import { NEW_APARTMENT } from "@/lib/contracts/apartment";
import { createDraftRows, readDraft, type CreateDraftsResult, type DraftItem, type ReadDraftResult } from "@/lib/contracts/drafts-server";
import { saveApprovedContract, type SaveRefusal } from "@/lib/contracts/save";
import { createClient } from "@/lib/supabase/server";

const BUCKET = "private";
const DraftId = z.uuid();
const Apartment = z.union([z.literal(NEW_APARTMENT), z.uuid()]);

/**
 * "העלאה וקריאה", step 2: the browser has already uploaded every file straight to the private bucket
 * (contracts/<uuid>.<ext>, RLS lets only Tal and Li write there), so no file passes through this request.
 * Creates one "waiting" contract_drafts row per file; the reading happens one draft per request after this.
 * Saves nothing into properties/leases: that happens only on "אשר ושמור".
 */
export async function createDrafts(items: DraftItem[]): Promise<CreateDraftsResult> {
  await requireAppUser();
  // RLS client: the private bucket and contract_drafts are open only to Tal and Li.
  const result = await createDraftRows(await createClient(), items);
  revalidatePath("/contracts/queue");
  return result;
}

/**
 * Reads ONE draft with Claude (waiting or failed → reading → ready / failed). Used by "נסו לקרוא שוב" and
 * "קרא עכשיו" on the queue. A draft that is being read, ready, approved or cancelled is left as it is.
 * The upload page reads many drafts in parallel through POST /api/contracts/drafts/<id>/read instead, because
 * the browser runs Server Actions one at a time.
 */
export async function extractDraft(draftId: string): Promise<ReadDraftResult> {
  await requireAppUser();
  const id = DraftId.safeParse(draftId);
  if (!id.success) return "skipped";
  const result = await readDraft(await createClient(), id.data);
  revalidatePath("/contracts/queue");
  return result;
}


export type ApproveState = { status: "idle" } | { status: "error"; message: string; fieldErrors: Record<string, string> };

const REFUSAL_MESSAGES: Record<SaveRefusal, string> = {
  has_contract: "לדירה הזו כבר יש חוזה פעיל. סיימו או חדשו אותו בכרטיס הדירה, ואז שמרו את החדש.",
  later_contract: "החוזה הזה מתחיל אחרי שהחוזה הרשום בדירה מסתיים. סיימו או חדשו את הקיים בכרטיס הדירה, ואז שמרו את החדש.",
  no_contract: "לדירה הזו כבר אין חוזה פעיל, ולכן אין למה לצרף נספח. רעננו את הדף ושמרו את הקובץ כחוזה.",
  bad_dates: "תאריך סיום יוצא לפני תאריך ההתחלה שרשום בדירה. בדקו את תאריכי השכירות ואת תקופת הבדק.",
};

/**
 * "אשר ושמור": the only path that writes a contract into properties / leases / tenants / guarantees.
 * `apartment` is the apartment's id or NEW_APARTMENT; without one nothing is saved.
 * `addendum`: the form Li approved was the addendum's (the apartment has a contract, and this updates it).
 */
export async function approveContract(draftId: string, apartment: string, values: unknown, addendum = false): Promise<ApproveState> {
  await requireAppUser();
  const id = DraftId.safeParse(draftId);
  if (!id.success) return { status: "error", message: "החוזה לא נמצא.", fieldErrors: {} };

  const chosen = Apartment.safeParse(apartment);
  if (!chosen.success) {
    return { status: "error", message: "בחרו לאיזו דירה החוזה שייך.", fieldErrors: { apartment: "בחרו דירה" } };
  }
  const existingId = chosen.data === NEW_APARTMENT ? null : chosen.data;
  if (addendum && !existingId) return { status: "error", message: REFUSAL_MESSAGES.no_contract, fieldErrors: {} };
  const supabase = await createClient();
  let input = values;
  if (existingId) {
    // The address comes from the apartment's card, never from the form.
    const { data: property } = await supabase.from("properties").select("address, city, unit").eq("id", existingId).maybeSingle();
    if (!property) return { status: "error", message: "הדירה לא נמצאה. בחרו דירה אחרת.", fieldErrors: { apartment: "הדירה לא נמצאה" } };
    input = { ...(values as object), address: property.address || "-", city: property.city || "-", unit: property.unit ?? "" };
  }

  const parsed = ApprovedContractSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { status: "error", message: "יש שדות שצריך לתקן לפני השמירה.", fieldErrors };
  }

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
    const saved = await saveApprovedContract(parsed.data, draft.path as string, existingId, addendum === true);
    if ("refused" in saved) return { status: "error", message: REFUSAL_MESSAGES[saved.refused], fieldErrors: {} };
    propertyId = saved.propertyId;
  } catch (e) {
    console.error("[approveContract] save failed:", e instanceof Error ? e.message : "unknown");
    return { status: "error", message: "לא הצלחנו לשמור את החוזה. נסו שוב.", fieldErrors: {} };
  }

  revalidatePath("/contracts/queue");
  revalidatePath("/properties");
  revalidatePath("/");
  // Straight to the apartment's card, with a "saved" notice.
  redirect(`/properties/${propertyId}?saved=${addendum === true ? "addendum" : "1"}`);
}

/** Deletes the uploaded file and marks the draft cancelled. Nothing else was ever saved. The caller moves on by itself. */
export async function discardDraft(draftId: string): Promise<void> {
  await requireAppUser();
  const id = DraftId.safeParse(draftId);
  if (!id.success) return;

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
}

/** "ביטול". */
export async function cancelDraft(draftId: string): Promise<void> {
  await discardDraft(draftId);
  revalidatePath("/contracts/queue");
  redirect("/contracts/queue");
}
