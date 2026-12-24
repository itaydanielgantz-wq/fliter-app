import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apartmentOptions } from "@/lib/properties/apartment-options";
import { APARTMENT_LABEL_COLUMNS, toApartmentRow, type LabelColumns } from "@/lib/properties/apartment-options-server";
import type { ContractApartment } from "./apartment";

type Row = Omit<LabelColumns, "leases"> & {
  leases: { status: string; end_date: string | null; lease_tenants: { name: string }[]; lease_documents: { kind: string }[] }[];
};

/** Every apartment, for the "לאיזו דירה?" picker. Returns null when the list could not be loaded. */
export async function contractApartments(supabase: SupabaseClient): Promise<ContractApartment[] | null> {
  const { data, error } = await supabase
    .from("properties")
    .select(`${APARTMENT_LABEL_COLUMNS}, leases(status, end_date, lease_tenants(name), lease_documents(kind))`)
    .eq("leases.status", "active");
  if (error) return null;
  const byId = new Map(((data ?? []) as unknown as Row[]).map((p) => [p.id, p]));
  const rows = [...byId.values()].map(toApartmentRow);
  const ownerOf = new Map(rows.map((r) => [r.id, r.ownerName]));
  return apartmentOptions(rows).map((option) => {
    const p = byId.get(option.id)!;
    const lease = p.leases[0] ?? null;
    return {
      ...option,
      address: p.address,
      unit: p.unit,
      city: p.city,
      ownerName: ownerOf.get(p.id) ?? null,
      hasContract: p.leases.some((l) => l.lease_documents.some((d) => d.kind === "contract")),
      lease: lease ? { endDate: lease.end_date, tenants: lease.lease_tenants.map((t) => t.name) } : null,
    };
  });
}
