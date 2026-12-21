"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAppUser } from "@/lib/auth";
import { isRenewalChoice } from "@/lib/leases/renewal";
import { createClient } from "@/lib/supabase/server";

const Id = z.uuid();

function refresh(propertyId: string) {
  revalidatePath(`/properties/${propertyId}`);
  revalidatePath("/");
}

/**
 * The renewal message was opened in WhatsApp: mark the lease "asked", but only if nobody recorded an answer
 * yet (an "asked" never overwrites "renewing", "not renewing" or "signed"). Nothing is sent from the app.
 */
export async function markRenewalAsked(leaseId: string): Promise<void> {
  await requireAppUser();
  const id = Id.safeParse(leaseId);
  if (!id.success) return;
  const supabase = await createClient();
  const { data } = await supabase
    .from("leases")
    .update({ renewal_status: "asked", renewal_status_at: new Date().toISOString() })
    .eq("id", id.data)
    .eq("status", "active")
    .is("renewal_status", null)
    .select("property_id")
    .maybeSingle();
  if (data) refresh(data.property_id as string);
}

/** "איפה החידוש עומד?": Li's answer (renewing / not renewing / signed). RLS client: only Tal and Li. */
export async function setRenewalStatus(formData: FormData): Promise<void> {
  await requireAppUser();
  const id = Id.safeParse(formData.get("lease_id"));
  const status = formData.get("status");
  if (!id.success || !isRenewalChoice(status)) return;
  const supabase = await createClient();
  const { data } = await supabase
    .from("leases")
    .update({ renewal_status: status, renewal_status_at: new Date().toISOString() })
    .eq("id", id.data)
    .eq("status", "active")
    .select("property_id")
    .maybeSingle();
  if (data) refresh(data.property_id as string);
}
