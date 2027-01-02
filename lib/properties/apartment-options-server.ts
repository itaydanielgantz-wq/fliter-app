import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apartmentOptions, type ApartmentOption, type ApartmentRow } from "./apartment-options";

/** The columns the labels need. The caller adds `.eq("leases.status", "active")`. */
export const APARTMENT_LABEL_COLUMNS = "id, address, city, unit, floor, rooms, size_sqm, owners(name)";

export type LabelColumns = {
  id: string;
  address: string;
  city: string;
  unit: string | null;
  floor: string | null;
  rooms: number | string | null;
  size_sqm: number | string | null;
  owners: { name: string } | { name: string }[] | null;
  leases: { lease_tenants: { name: string }[] }[];
};

export function toApartmentRow(p: LabelColumns): ApartmentRow {
  const owner = Array.isArray(p.owners) ? p.owners[0] : p.owners;
  return {
    id: p.id,
    address: p.address,
    city: p.city,
    unit: p.unit,
    floor: p.floor,
    rooms: p.rooms,
    sizeSqm: p.size_sqm,
    ownerName: owner?.name ?? null,
    tenants: p.leases.flatMap((l) => l.lease_tenants.map((t) => t.name)),
  };
}

/** The apartments for a picker. Labels are made over all of them, so one apartment reads the same on every screen. */
export async function loadApartmentOptions(supabase: SupabaseClient, only?: { status: "occupied" }): Promise<ApartmentOption[]> {
  const { data } = await supabase
    .from("properties")
    .select(`${APARTMENT_LABEL_COLUMNS}, status, leases(lease_tenants(name))`)
    .eq("leases.status", "active")
    .is("archived_at", null);
  const rows = (data ?? []) as unknown as (LabelColumns & { status: string })[];
  const shown = new Set(rows.filter((p) => !only || p.status === only.status).map((p) => p.id));
  return apartmentOptions(rows.map(toApartmentRow)).filter((o) => shown.has(o.id));
}
