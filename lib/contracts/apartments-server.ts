import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apartmentOptions } from "@/lib/properties/apartment-options";
import { APARTMENT_LABEL_COLUMNS, toApartmentRow, type LabelColumns } from "@/lib/properties/apartment-options-server";
import type { ContractApartment } from "./apartment";

type Row = Omit<LabelColumns, "leases"> & {
  bedek_start: string | null;
  bedek_end: string | null;
  bedek_contractor_name: string | null;
  bedek_contractor_phone: string | null;
  leases: {
    status: string;
    start_date: string | null;
    end_date: string | null;
    rent: number | string | null;
    option_months: number | null;
    option_notice_date: string | null;
    lease_tenants: { name: string }[];
    lease_documents: { kind: string }[];
  }[];
};

/** Every apartment, for the "לאיזו דירה?" picker. Returns null when the list could not be loaded. */
export async function contractApartments(supabase: SupabaseClient): Promise<ContractApartment[] | null> {
  const { data, error } = await supabase
    .from("properties")
    .select(
      `${APARTMENT_LABEL_COLUMNS}, bedek_start, bedek_end, bedek_contractor_name, bedek_contractor_phone, leases(status, start_date, end_date, rent, option_months, option_notice_date, lease_tenants(name), lease_documents(kind))`,
    )
    .eq("leases.status", "active")
    .is("archived_at", null);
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
      lease: lease
        ? {
            startDate: lease.start_date,
            endDate: lease.end_date,
            rent: lease.rent === null ? null : Number(lease.rent),
            optionMonths: lease.option_months,
            optionNoticeDate: lease.option_notice_date,
            tenants: lease.lease_tenants.map((t) => t.name),
          }
        : null,
      bedek: { start: p.bedek_start, end: p.bedek_end, contractorName: p.bedek_contractor_name, contractorPhone: p.bedek_contractor_phone },
    };
  });
}
