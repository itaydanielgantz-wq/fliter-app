"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAppUser } from "@/lib/auth";
import { scheduleIfReady } from "@/lib/listings/server";
import { createClient } from "@/lib/supabase/server";
import { phoneKey } from "@/lib/tenant/phone";
import { toWaNumber } from "@/lib/whatsapp/link";

const Id = z.uuid();
const PhotoKind = z.enum(["handover", "moveout", "listing"]);
const MAX_PHOTOS_PER_UPLOAD = 30;

export type RegenerateState = { status: "ok"; token: string } | { status: "error"; message: string };

/**
 * "צור קישור חדש": gives the active lease a new unguessable tenant token. The old link stops working at once.
 * RLS client: only Tal and Li can update leases.
 */
export async function regenerateTenantToken(leaseId: string): Promise<RegenerateState> {
  await requireAppUser();
  const id = Id.safeParse(leaseId);
  if (!id.success) return { status: "error", message: "החוזה לא נמצא." };

  const token = randomBytes(24).toString("hex"); // same shape as save_approved_contract's tokens
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leases")
    .update({ token, token_created_at: new Date().toISOString() })
    .eq("id", id.data)
    .eq("status", "active")
    .select("property_id")
    .maybeSingle();
  if (error || !data) return { status: "error", message: "לא הצלחנו ליצור קישור חדש. נסו שוב." };
  revalidatePath(`/properties/${data.property_id as string}`);
  return { status: "ok", token };
}

export type PhoneState = { message: string | null; phone: string };

/** "שמירת הטלפון" for a tenant without a usable number. The tenant link opens only with a tenant's phone. */
export async function saveTenantPhone(tenantId: string, _prev: PhoneState, formData: FormData): Promise<PhoneState> {
  await requireAppUser();
  const phone = String(formData.get("phone") ?? "").trim();
  const id = Id.safeParse(tenantId);
  if (!id.success) return { message: "הדייר לא נמצא.", phone };
  if (!phoneKey(phone)) return { message: "מספר הטלפון לא נראה תקין. בדקו אותו ונסו שוב.", phone };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lease_tenants")
    .update({ phone })
    .eq("id", id.data)
    .select("id")
    .maybeSingle();
  if (error || !data) return { message: "לא הצלחנו לשמור את הטלפון. נסו שוב.", phone };
  revalidatePath("/properties/[id]", "page");
  return { message: null, phone };
}

/** "שמירת הטלפון" for an owner without a usable number. It holds for all of that owner's apartments. */
export async function saveOwnerPhone(ownerId: string, _prev: PhoneState, formData: FormData): Promise<PhoneState> {
  await requireAppUser();
  const phone = String(formData.get("phone") ?? "").trim();
  const id = z.guid().safeParse(ownerId);
  if (!id.success) return { message: "בעל הדירה לא נמצא.", phone };
  if (!toWaNumber(phone)) return { message: "מספר הטלפון לא נראה תקין. בדקו אותו ונסו שוב.", phone };
  const supabase = await createClient();
  const { data, error } = await supabase.from("owners").update({ phone }).eq("id", id.data).select("id").maybeSingle();
  if (error || !data) return { message: "לא הצלחנו לשמור את הטלפון. נסו שוב.", phone };
  revalidatePath("/properties", "layout");
  revalidatePath("/");
  return { message: null, phone };
}

export type SavePhotosState = { status: "ok"; count: number } | { status: "error"; message: string };

/**
 * Records photos that the browser already uploaded to the private bucket at photos/<propertyId>/<uuid>.<ext>.
 * Only paths under this property's folder are accepted.
 */
export async function savePropertyPhotos(propertyId: string, kind: string, paths: string[]): Promise<SavePhotosState> {
  await requireAppUser();
  const pid = Id.safeParse(propertyId);
  const k = PhotoKind.safeParse(kind);
  if (!pid.success || !k.success || !Array.isArray(paths) || paths.length === 0 || paths.length > MAX_PHOTOS_PER_UPLOAD) {
    return { status: "error", message: "לא הצלחנו לשמור את התמונות. נסו שוב." };
  }
  const pathRe = new RegExp(`^photos/${pid.data}/[0-9a-f-]{36}\\.(jpg|png|webp|heic|heif)$`);
  if (!paths.every((p) => typeof p === "string" && pathRe.test(p))) {
    return { status: "error", message: "לא הצלחנו לשמור את התמונות. נסו שוב." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("property_photos")
    .insert(paths.map((path) => ({ property_id: pid.data, path, kind: k.data })));
  if (error) return { status: "error", message: "לא הצלחנו לשמור את התמונות. נסו שוב." };
  if (k.data === "listing") {
    await scheduleIfReady(supabase, pid.data);
    revalidatePath("/publishing");
    revalidatePath("/"); // the photo task is done
  }
  revalidatePath(`/properties/${pid.data}`);
  return { status: "ok", count: paths.length };
}
