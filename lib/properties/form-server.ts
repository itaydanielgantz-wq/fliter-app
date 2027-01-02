import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ApartmentFormValues, GuaranteeRow } from "./form";

export type OwnerOption = { id: string; name: string; phone: string | null };

export async function ownerOptions(supabase: SupabaseClient): Promise<OwnerOption[]> {
  const { data } = await supabase.from("owners").select("id, name, phone").order("name");
  return (data ?? []) as OwnerOption[];
}

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export type ApartmentForEdit = { values: ApartmentFormValues; rented: boolean };

/** An apartment as the form shows it. Null when there is no such apartment. */
export async function apartmentForEdit(supabase: SupabaseClient, id: string): Promise<ApartmentForEdit | null> {
  const [{ data: p }, { data: leases }] = await Promise.all([
    supabase
      .from("properties")
      .select(
        "address, city, unit, owner_id, approval_limit, management_fee, management_percent, asking_price, bedek_start, bedek_end, bedek_contractor_name, bedek_contractor_phone, vacant_since",
      )
      .eq("id", id)
      .is("archived_at", null)
      .maybeSingle(),
    supabase
      .from("leases")
      .select("rent, guarantees(id, kind, amount, notes)")
      .eq("property_id", id)
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .limit(1),
  ]);
  if (!p) return null;
  const lease = leases?.[0] ?? null;
  // Always in the same order: the form compares this text with what it showed when it opened.
  const guarantees: GuaranteeRow[] = (lease?.guarantees ?? [])
    .map((g) => ({ id: g.id as string, kind: text(g.kind), amount: text(g.amount), notes: text(g.notes) }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return {
    rented: lease !== null,
    values: {
      address: text(p.address),
      city: text(p.city),
      unit: text(p.unit),
      ownerId: text(p.owner_id),
      ownerName: "",
      ownerPhone: "",
      approvalLimit: text(p.approval_limit),
      managementFee: text(p.management_fee),
      managementPercent: text(p.management_percent),
      rent: text(lease ? lease.rent : p.asking_price),
      bedekStart: text(p.bedek_start),
      bedekEnd: text(p.bedek_end),
      bedekContractorName: text(p.bedek_contractor_name),
      bedekContractorPhone: text(p.bedek_contractor_phone),
      vacantSince: lease ? "" : text(p.vacant_since),
      guarantees: lease ? JSON.stringify(guarantees) : "",
    },
  };
}
