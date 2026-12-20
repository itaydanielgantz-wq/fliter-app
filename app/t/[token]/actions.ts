"use server";

import { randomUUID } from "node:crypto";
import { isTenantCategory } from "@/lib/tenant/categories";
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_PHOTOS,
  PHOTO_EXTENSIONS,
  isRateLimited,
  sniffImageType,
  validateUploads,
  type PhotoType,
  type UploadCheck,
} from "@/lib/tenant/limits";
import { createAdminClient } from "@/lib/supabase/admin";
import { findLeaseByToken } from "./lease";

const BUCKET = "private";
const HOUR_MS = 60 * 60 * 1000;

export type SubmitResult =
  | { ok: true }
  | { ok: false; reason: "token" | "ended" | "rate" }
  | { ok: false; reason: "file"; file: Exclude<UploadCheck, "ok"> }
  | { ok: false; reason: "form" | "error" };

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

  const since = new Date(Date.now() - HOUR_MS).toISOString();
  const { count, error: countError } = await admin
    .from("tenant_submissions")
    .select("id", { count: "exact", head: true })
    .eq("token", token)
    .gte("at", since);
  if (countError) return { ok: false, reason: "error" };
  if (isRateLimited(count ?? 0)) return { ok: false, reason: "rate" };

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

  // Counted only once the fault is really in. A failed or refused try does not use up the hour's quota.
  await admin.from("tenant_submissions").insert({ token });
  return { ok: true };
}
