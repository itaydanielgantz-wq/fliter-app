import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_APPROVAL_LIMIT } from "@/lib/properties/form";
import { toMoney } from "./format";
import { openStage } from "./stage";

const COLUMNS =
  "id, property_id, status, estimated_cost, owner_approved_at, vendor_id, scheduled_at, properties(approval_limit)";

type Limit = { approval_limit: number | string };
export type OpenTicket = {
  id: string;
  property_id: string;
  status: string;
  estimated_cost: number | string | null;
  owner_approved_at: string | null;
  vendor_id: string | null;
  scheduled_at: string | null;
  properties: Limit | Limit[] | null;
};
type Patch = Partial<Pick<OpenTicket, "estimated_cost" | "owner_approved_at" | "vendor_id" | "scheduled_at">> & {
  owner_approval_note?: string | null;
};

export function approvalLimitOf(t: OpenTicket): number {
  const property = Array.isArray(t.properties) ? t.properties[0] : t.properties;
  return toMoney(property?.approval_limit) ?? DEFAULT_APPROVAL_LIMIT;
}

function stageOf(t: OpenTicket) {
  return openStage({
    estimatedCost: toMoney(t.estimated_cost),
    limit: approvalLimitOf(t),
    approved: t.owner_approved_at !== null,
    vendorId: t.vendor_id,
    scheduledAt: t.scheduled_at,
  });
}

export async function readOpenTicket(supabase: SupabaseClient, id: string): Promise<OpenTicket | null> {
  const { data } = await supabase.from("tickets").select(COLUMNS).eq("id", id).neq("status", "closed").maybeSingle();
  return data as unknown as OpenTicket | null;
}

/** Saves a step on an open fault together with the stage it leads to. False when it was closed meanwhile. */
export async function saveStep(supabase: SupabaseClient, ticket: OpenTicket, patch: Patch): Promise<boolean> {
  const { data, error } = await supabase
    .from("tickets")
    .update({ ...patch, status: stageOf({ ...ticket, ...patch }) })
    .eq("id", ticket.id)
    .neq("status", "closed")
    .select("id");
  return !error && Boolean(data?.length);
}

/** The apartment's approval limit changed: its open faults may now need the owner, or not need him any more. */
export async function restageApartment(supabase: SupabaseClient, propertyId: string): Promise<void> {
  const { data } = await supabase.from("tickets").select(COLUMNS).eq("property_id", propertyId).neq("status", "closed");
  for (const t of (data ?? []) as unknown as OpenTicket[]) {
    if (stageOf(t) !== t.status) await saveStep(supabase, t, {});
  }
}
