import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

// Tokens are generated as 32 hex chars (seed tokens are readable slugs). Anything else is not worth a query.
const TOKEN_SHAPE = /^[A-Za-z0-9-]{8,128}$/;

export type TenantLease = {
  id: string;
  propertyId: string;
  status: "active" | "ended";
  address: string;
  city: string;
  unit: string | null;
};

/**
 * The lease behind a tenant link, or null for an unknown token. Selects only what the page needs:
 * no tenant names or ID numbers, no owner, no contract, nothing from any other lease.
 * `admin` is the service-role client: the tenant has no session, so this server code is the only gate.
 */
export async function findLeaseByToken(admin: SupabaseClient, token: string): Promise<TenantLease | null> {
  if (!TOKEN_SHAPE.test(token)) return null;
  const { data, error } = await admin
    .from("leases")
    .select("id, property_id, status, properties(address, city, unit)")
    .eq("token", token)
    .maybeSingle();
  if (error || !data) return null;
  const p = (Array.isArray(data.properties) ? data.properties[0] : data.properties) as
    | { address: string; city: string; unit: string | null }
    | null
    | undefined;
  if (!p) return null;
  return {
    id: data.id as string,
    propertyId: data.property_id as string,
    status: data.status === "active" ? "active" : "ended",
    address: p.address,
    city: p.city,
    unit: p.unit,
  };
}
