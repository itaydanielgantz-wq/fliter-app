import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ContractApartment } from "./apartment";

type Row = {
  id: string;
  address: string;
  unit: string | null;
  city: string;
  owners: { name: string } | { name: string }[] | null;
  leases: { status: string; end_date: string | null; lease_tenants: { name: string }[]; lease_documents: { kind: string }[] }[];
};

/** Every apartment, for the "לאיזו דירה?" picker. Returns null when the list could not be loaded. */
export async function contractApartments(supabase: SupabaseClient): Promise<ContractApartment[] | null> {
  const { data, error } = await supabase
    .from("properties")
    .select("id, address, unit, city, owners(name), leases(status, end_date, lease_tenants(name), lease_documents(kind))")
    .eq("leases.status", "active")
    .order("address")
    .order("unit");
  if (error) return null;
  return ((data ?? []) as unknown as Row[]).map((p) => {
    const lease = p.leases[0] ?? null;
    const owner = Array.isArray(p.owners) ? p.owners[0] : p.owners;
    return {
      id: p.id,
      address: p.address,
      unit: p.unit,
      city: p.city,
      ownerName: owner?.name ?? null,
      hasContract: p.leases.some((l) => l.lease_documents.some((d) => d.kind === "contract")),
      lease: lease ? { endDate: lease.end_date, tenants: lease.lease_tenants.map((t) => t.name) } : null,
    };
  });
}
