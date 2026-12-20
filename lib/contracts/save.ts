import "server-only";
import type { ApprovedContract } from "@/lib/ai/schemas";
import { createClient } from "@/lib/supabase/server";

/**
 * Saves an approved contract in one transaction (the `save_approved_contract` RPC): owner, property,
 * active lease with a new tenant token, tenants, guarantees, the contract document, and marks the draft
 * approved. RLS client, so it runs as Li or Tal.
 *
 * Call it ONLY from the "אשר ושמור" Server Action, after validating the form with ApprovedContractSchema.
 * It lives outside the "use server" file on purpose, so it is not callable from the browser by itself.
 */
export async function saveApprovedContract(
  fields: ApprovedContract,
  documentPath: string,
): Promise<{ propertyId: string; leaseId: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_approved_contract", {
    p_document_path: documentPath,
    p_fields: fields,
  });
  if (error) throw new Error(`save_approved_contract failed: ${error.code ?? ""} ${error.message}`);
  const result = data as { propertyId?: string; leaseId?: string } | null;
  if (!result?.propertyId || !result.leaseId) throw new Error("save_approved_contract returned no ids");
  return { propertyId: result.propertyId, leaseId: result.leaseId };
}
