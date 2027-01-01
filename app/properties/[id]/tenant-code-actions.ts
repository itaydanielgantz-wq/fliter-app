"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAppUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { phoneKey } from "@/lib/tenant/phone";

/**
 * "איפוס קוד": forgets the tenant's code. Whoever is inside with it is out at once, and the next entry with that phone
 * chooses a new one. RLS client: only app users can delete a code, and nobody can read it.
 */
export async function resetTenantCode(tenantId: string): Promise<{ ok: boolean }> {
  await requireAppUser();
  const id = z.guid().safeParse(tenantId);
  if (!id.success) return { ok: false };
  const supabase = await createClient();
  const { data: tenant } = await supabase.from("lease_tenants").select("lease_id, phone").eq("id", id.data).maybeSingle();
  const key = phoneKey(tenant?.phone as string | null | undefined);
  if (!tenant || !key) return { ok: false };
  const { error } = await supabase.from("tenant_codes").delete().eq("lease_id", tenant.lease_id).eq("phone_key", key);
  if (error) return { ok: false };
  revalidatePath("/properties/[id]", "page");
  return { ok: true };
}
