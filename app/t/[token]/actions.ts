"use server";

import { randomUUID } from "node:crypto";
import { isTenantCategory } from "@/lib/tenant/categories";
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_PHONE_TRIES_PER_HOUR,
  MAX_PHOTOS,
  MAX_SUBMISSIONS_PER_HOUR,
  PHOTO_EXTENSIONS,
  sniffImageType,
  validateUploads,
  type PhotoType,
  type UploadCheck,
} from "@/lib/tenant/limits";
import { createAdminClient } from "@/lib/supabase/admin";
import { isVerified, verifyPhone } from "./access";
import { findLeaseByToken, type TenantLease } from "./lease";

const BUCKET = "private";

export type SubmitResult =
  | { ok: true }
  | { ok: false; reason: "token" | "ended" | "phone" | "rate" }
  | { ok: false; reason: "file"; file: Exclude<UploadCheck, "ok"> }
  | { ok: false; reason: "form" | "error" };

export type PhoneState = { problem: "mismatch" | "rate" | "ended" | "error" | null; phone: string };

/**
 * "כניסה" on the tenant link's first screen: the typed phone must be a tenant's of this lease.
 * A wrong number, a tenant with no number and a number of another apartment all get the same answer.
 */
export async function checkTenantPhone(token: string, _prev: PhoneState, formData: FormData): Promise<PhoneState> {
  const phone = String(formData.get("phone") ?? "").slice(0, 30);
  const admin = createAdminClient();
  const lease = await findLeaseByToken(admin, String(token));
  if (!lease || lease.status !== "active") return { problem: "ended", phone };

  // Wrong tries are counted per link, apart from the submissions, by the same locked counter.
  const { data: tryId, error } = await admin.rpc("claim_tenant_submission", {
    p_token: `phone:${String(token)}`,
    p_limit: MAX_PHONE_TRIES_PER_HOUR,
  });
  if (error) return { problem: "error", phone };
  if (typeof tryId !== "string") return { problem: "rate", phone };

  if (!(await verifyPhone(admin, lease, String(token), phone))) return { problem: "mismatch", phone };
  await admin.from("tenant_submissions").delete().eq("id", tryId);
  return { problem: null, phone: "" };
}

/**
 * "שליחה" on the tenant link. The tenant is anonymous, so this uses the service role (RLS can't scope a
 * session-less visitor) and scopes everything itself: the lease is looked up by the token first, and the
 * ticket's property and lease come from that lease, never from the form.
 */
export async function submitTenantTicket(token: string, formData: FormData): Promise<SubmitResult> {
  const admin = createAdminClient();

  const lease = await findLeaseByToken(admin, String(token));
  if (!lease) return { ok: false, reason: "token" };
  if (lease.status !== "active") return { ok: false, reason: "ended" };
  // The page hides the form until the phone matches; this is the real check.
  if (!(await isVerified(admin, lease, String(token)))) return { ok: false, reason: "phone" };

  // Count and claim one of the hour's submissions in one locked step (no race between two quick submits).
  const { data: claimId, error: claimError } = await admin.rpc("claim_tenant_submission", {
    p_token: String(token),
    p_limit: MAX_SUBMISSIONS_PER_HOUR,
  });
  if (claimError) return { ok: false, reason: "error" };
  if (typeof claimId !== "string") return { ok: false, reason: "rate" };

  // Only a fault that is really in counts: any refusal or failure below gives the claim back.
  const result = await createTicket(admin, lease, formData);
  if (!result.ok) await admin.from("tenant_submissions").delete().eq("id", claimId);
  return result;
}

async function createTicket(
  admin: ReturnType<typeof createAdminClient>,
  lease: TenantLease,
  formData: FormData,
): Promise<SubmitResult> {

  const category = formData.get("category");
  const description = String(formData.get("description") ?? "").trim();
  if (!isTenantCategory(category) || !description || description.length > MAX_DESCRIPTION_LENGTH) {
    return { ok: false, reason: "form" };
  }

  // Files: the type comes from the bytes themselves, not from what the browser says.
  const files = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  // Count first, so a pile of files is refused before any is read.
  if (files.length > MAX_PHOTOS) {
    return { ok: false, reason: "file", file: "count" };
  }
  const photos: { bytes: Uint8Array; type: PhotoType | null }[] = [];
  for (const f of files) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    photos.push({ bytes, type: sniffImageType(bytes) });
  }
  const check = validateUploads(photos.map((p) => ({ type: p.type ?? "", size: p.bytes.byteLength })));
  if (check !== "ok") return { ok: false, reason: "file", file: check };

  const { data: ticket, error: ticketError } = await admin
    .from("tickets")
    .insert({
      property_id: lease.propertyId,
      lease_id: lease.id,
      category,
      description,
      status: "new",
      opened_by: "tenant",
    })
    .select("id")
    .single();
  if (ticketError || !ticket) return { ok: false, reason: "error" };
  const ticketId = ticket.id as string;

  const uploaded: string[] = [];
  const rollback = async () => {
    if (uploaded.length) await admin.storage.from(BUCKET).remove(uploaded);
    await admin.from("tickets").delete().eq("id", ticketId); // photos and events cascade
  };

  for (const p of photos) {
    const type = p.type!;
    const path = `tickets/${ticketId}/${randomUUID()}.${PHOTO_EXTENSIONS[type]}`;
    const { error } = await admin.storage.from(BUCKET).upload(path, p.bytes, { contentType: type, upsert: false });
    if (error) {
      await rollback();
      return { ok: false, reason: "error" };
    }
    uploaded.push(path);
  }

  const results = await Promise.all([
    uploaded.length
      ? admin.from("ticket_photos").insert(uploaded.map((path) => ({ ticket_id: ticketId, path })))
      : Promise.resolve({ error: null }),
    admin.from("ticket_events").insert({ ticket_id: ticketId, kind: "opened", text: "נפתחה על ידי הדייר", by_user: null }),
  ]);
  if (results.some((r) => r.error)) {
    await rollback();
    return { ok: false, reason: "error" };
  }

  return { ok: true };
}
