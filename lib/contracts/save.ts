import "server-only";
import type { ApprovedContract } from "@/lib/ai/schemas";
import { createClient } from "@/lib/supabase/server";

/** Why the database refused: the apartment has a contract already, or its current lease ends before this one starts. */
export type SaveRefusal = "has_contract" | "later_contract";
const REFUSALS: Record<string, SaveRefusal> = { FL001: "has_contract", FL002: "later_contract" };

/**
 * Saves an approved contract in one transaction (the `save_approved_contract` RPC): owner, property,
 * active lease with a new tenant token, tenants, guarantees, the contract document, and marks the draft
 * approved. `propertyId` is the apartment Li picked, or null to create a new one. RLS client, so it runs as Li or Tal.
 *
 * Call it ONLY from the "אשר ושמור" Server Action, after validating the form with ApprovedContractSchema.
 * It lives outside the "use server" file on purpose, so it is not callable from the browser by itself.
 */
export async function saveApprovedContract(
  fields: ApprovedContract,
  documentPath: string,
  propertyId: string | null,
): Promise<{ propertyId: string; leaseId: string } | { refused: SaveRefusal }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_approved_contract", {
    p_document_path: documentPath,
    p_fields: fields,
    p_property_id: propertyId,
  });
  if (error?.code && REFUSALS[error.code]) return { refused: REFUSALS[error.code] };
  if (error) throw new Error(`save_approved_contract failed: ${error.code ?? ""} ${error.message}`);
  const result = data as { propertyId?: string; leaseId?: string } | null;
  if (!result?.propertyId || !result.leaseId) throw new Error("save_approved_contract returned no ids");
  return { propertyId: result.propertyId, leaseId: result.leaseId };
}
