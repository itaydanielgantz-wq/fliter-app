"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { extractContract } from "@/lib/ai/contract-extract";
import { optionalDate, optionalNumber } from "@/lib/ai/schemas";
import { requireAppUser } from "@/lib/auth";
import { CONTRACT_PATH, mediaTypeOfPath } from "@/lib/contracts/drafts";
import type { NoticePeriod } from "@/lib/leases/option-notice";
import { createClient } from "@/lib/supabase/server";

// End of contract (Task 10). Every call uses the RLS client: only Tal and Li can read or write any of this.

const BUCKET = "private";
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const Id = z.uuid();
/** The browser uploads the addendum to contracts/<uuid>.<pdf|jpg|jpeg|png|docx|doc> (CONTRACT_PATH); nothing else is accepted. */
const UPLOAD_PATH = CONTRACT_PATH;

/** The fields Li approves on a renewal. Empty = keep the current value. */
export type RenewalFields = {
  startDate: string | null;
  endDate: string | null;
  rent: number | null;
  optionMonths: number | null;
  optionNoticeDate: string | null;
};

export type ReadRenewalState =
  | { status: "ok"; fields: RenewalFields | null; notLease: boolean; noticeBefore?: NoticePeriod | null }
  | { status: "error"; message: string };

/** A path the browser just uploaded and that no document or contract draft uses yet (so it is safe to delete). */
async function isFreshUpload(supabase: Awaited<ReturnType<typeof createClient>>, path: string): Promise<boolean> {
  if (!UPLOAD_PATH.test(path)) return false;
  const [{ count: docs }, { count: drafts }] = await Promise.all([
    supabase.from("lease_documents").select("id", { count: "exact", head: true }).eq("path", path),
    supabase.from("contract_drafts").select("id", { count: "exact", head: true }).eq("path", path),
  ]);
  return (docs ?? 0) === 0 && (drafts ?? 0) === 0;
}

/**
 * "העלאה וקריאה" on a renewal: the browser already put the file in the private bucket (this avoids the
 * request size limit of a server action). Reads it with Claude and returns only the dates, rent and option.
 * Saves nothing: `fields` null means the reading failed ("לא הצלחתי לקרוא, מלאו ידנית").
 */
export async function readRenewal(propertyId: string, path: string): Promise<ReadRenewalState> {
  await requireAppUser();
  if (!Id.safeParse(propertyId).success || typeof path !== "string") {
    return { status: "error", message: "הקובץ לא נמצא. נסו להעלות שוב." };
  }
  const supabase = await createClient();
  if (!(await isFreshUpload(supabase, path))) return { status: "error", message: "הקובץ לא נמצא. נסו להעלות שוב." };

  const { data: blob, error } = await supabase.storage.from(BUCKET).download(path);
  if (error || !blob) return { status: "error", message: "הקובץ לא נמצא. נסו להעלות שוב." };
  if (blob.size > MAX_FILE_BYTES) {
    await supabase.storage.from(BUCKET).remove([path]);
    return { status: "error", message: "הקובץ גדול מ-20 מגה." };
  }
  const mediaType = mediaTypeOfPath(path)!; // UPLOAD_PATH matched above
  const extracted = await extractContract({ bytes: new Uint8Array(await blob.arrayBuffer()), mediaType });
  if (!extracted) return { status: "ok", fields: null, notLease: false };
  return {
    status: "ok",
    notLease: !extracted.isLease,
    noticeBefore: extracted.optionNoticeBefore,
    fields: {
      startDate: extracted.startDate,
      endDate: extracted.endDate,
      rent: extracted.rent,
      optionMonths: extracted.optionMonths,
      optionNoticeDate: extracted.optionNoticeDate,
    },
  };
}

const RenewalSchema = z.object({
  startDate: optionalDate,
  endDate: optionalDate,
  rent: optionalNumber({}),
  optionMonths: optionalNumber({ int: true }),
  optionNoticeDate: optionalDate,
});

export type ApproveRenewalState =
  | { status: "idle" }
  | { status: "error"; message: string; fieldErrors: Record<string, string> };

/**
 * "אשר ושמור" on a renewal: updates the active lease (dates, rent, option) and adds the file as an addendum,
 * in one transaction (renew_lease). An empty field keeps the current value. The token and the existing
 * documents stay as they are, and nothing is written to the faults.
 */
export async function approveRenewal(
  propertyId: string,
  leaseId: string,
  path: string,
  values: unknown,
): Promise<ApproveRenewalState> {
  await requireAppUser();
  const pid = Id.safeParse(propertyId);
  const lid = Id.safeParse(leaseId);
  if (!pid.success || !lid.success || typeof path !== "string" || !UPLOAD_PATH.test(path)) {
    return { status: "error", message: "החוזה לא נמצא.", fieldErrors: {} };
  }
  const parsed = RenewalSchema.safeParse(values);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { status: "error", message: "יש שדות שצריך לתקן לפני השמירה.", fieldErrors };
  }

  const supabase = await createClient();
  const { data: current } = await supabase
    .from("leases")
    .select("start_date, end_date, rent, option_months, option_notice_date")
    .eq("id", lid.data)
    .eq("property_id", pid.data)
    .eq("status", "active")
    .maybeSingle();
  if (!current) return { status: "error", message: "אין חוזה פעיל לדירה הזו.", fieldErrors: {} };

  const f = parsed.data;
  const next = {
    p_start_date: f.startDate ?? (current.start_date as string | null),
    p_end_date: f.endDate ?? (current.end_date as string | null),
    p_rent: f.rent ?? (current.rent as number | null),
    p_option_months: f.optionMonths ?? (current.option_months as number | null),
    p_option_notice_date: f.optionNoticeDate ?? (current.option_notice_date as string | null),
  };
  if (next.p_start_date && next.p_end_date && next.p_start_date > next.p_end_date) {
    return {
      status: "error",
      message: "יש שדות שצריך לתקן לפני השמירה.",
      fieldErrors: { endDate: "תאריך הסיום לפני תאריך ההתחלה" },
    };
  }

  const { error } = await supabase.rpc("renew_lease", { p_lease_id: lid.data, p_document_path: path, ...next });
  if (error) {
    console.error("[approveRenewal] renew_lease failed:", error.code ?? "unknown");
    return { status: "error", message: "לא הצלחנו לשמור. נסו שוב.", fieldErrors: {} };
  }
  revalidatePath(`/properties/${pid.data}`);
  revalidatePath("/properties");
  revalidatePath("/");
  redirect(`/properties/${pid.data}?renewed=1`);
}

/** "ביטול" on a renewal: deletes the uploaded file. Nothing else was saved. Never deletes a file in use. */
export async function cancelRenewal(path: string): Promise<void> {
  await requireAppUser();
  if (typeof path !== "string") return;
  const supabase = await createClient();
  if (await isFreshUpload(supabase, path)) await supabase.storage.from(BUCKET).remove([path]);
}

export type ToggleState = { status: "ok" } | { status: "error"; message: string };

/** "הוחזרה" on one guarantee of the active lease. */
export async function setGuaranteeReturned(guaranteeId: string, returned: boolean): Promise<ToggleState> {
  await requireAppUser();
  const gid = Id.safeParse(guaranteeId);
  if (!gid.success || typeof returned !== "boolean") return { status: "error", message: "לא הצלחנו לעדכן. נסו שוב." };
  const supabase = await createClient();
  const { data: row } = await supabase
    .from("guarantees")
    .select("id, leases!inner(property_id, status)")
    .eq("id", gid.data)
    .eq("leases.status", "active")
    .maybeSingle();
  if (!row) return { status: "error", message: "הבטוחה לא נמצאה." };
  const { error } = await supabase.from("guarantees").update({ returned }).eq("id", gid.data);
  if (error) return { status: "error", message: "לא הצלחנו לעדכן. נסו שוב." };
  const lease = (Array.isArray(row.leases) ? row.leases[0] : row.leases) as { property_id: string } | undefined;
  if (lease) revalidatePath(`/properties/${lease.property_id}`);
  return { status: "ok" };
}

export type EndLeaseState = { status: "idle" } | { status: "error"; message: string };

/**
 * "סיים חוזה": only with "תשלומים נסגרו" checked and every guarantee returned (end_lease checks the guarantees
 * again in the database). Sets the lease to ended, so its tenant link stops working, and the apartment to vacant.
 */
export async function endLease(propertyId: string, leaseId: string, paymentsClosed: boolean): Promise<EndLeaseState> {
  await requireAppUser();
  const pid = Id.safeParse(propertyId);
  const lid = Id.safeParse(leaseId);
  if (!pid.success || !lid.success) return { status: "error", message: "החוזה לא נמצא." };
  if (paymentsClosed !== true) return { status: "error", message: "סמנו קודם שהתשלומים נסגרו." };

  const supabase = await createClient();
  const { data: lease } = await supabase
    .from("leases")
    .select("id, guarantees(returned)")
    .eq("id", lid.data)
    .eq("property_id", pid.data)
    .eq("status", "active")
    .maybeSingle();
  if (!lease) return { status: "error", message: "אין חוזה פעיל לדירה הזו." };
  if (((lease.guarantees ?? []) as { returned: boolean }[]).some((g) => !g.returned)) {
    return { status: "error", message: "יש בטוחות שעוד לא הוחזרו." };
  }
  const { error } = await supabase.rpc("end_lease", { p_lease_id: lid.data });
  if (error) {
    console.error("[endLease] end_lease failed:", error.code ?? "unknown");
    return { status: "error", message: "לא הצלחנו לסיים את החוזה. נסו שוב." };
  }
  revalidatePath(`/properties/${pid.data}`);
  revalidatePath("/properties");
  revalidatePath("/");
  redirect(`/properties/${pid.data}?ended=1`);
}
