"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAppUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { TENANT_CATEGORIES } from "@/lib/tenant/categories";
import { MAX_DESCRIPTION_LENGTH, MAX_PHOTOS } from "@/lib/tenant/limits";

const NewTicket = z.object({
  propertyId: z.uuid(),
  category: z.enum(TENANT_CATEGORIES),
  description: z.string().trim().min(1).max(MAX_DESCRIPTION_LENGTH),
});

export type CreateTicketState = { status: "ok"; id: string } | { status: "error"; message: string };

/**
 * Tal or Li opens a fault for a tenant who called. RLS client: only app users can write tickets.
 * The lease is the apartment's active lease (looked up here, not taken from the form).
 */
export async function createStaffTicket(input: { propertyId: string; category: string; description: string }): Promise<CreateTicketState> {
  const user = await requireAppUser();
  const parsed = NewTicket.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]?.path[0];
    if (issue === "propertyId") return { status: "error", message: "בחרו דירה." };
    if (issue === "category") return { status: "error", message: "בחרו את סוג התקלה." };
    return { status: "error", message: "כתבו בקצרה מה קרה." };
  }
  const { propertyId, category, description } = parsed.data;

  const supabase = await createClient();
  const { data: lease } = await supabase
    .from("leases")
    .select("id")
    .eq("property_id", propertyId)
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!lease) return { status: "error", message: "לדירה הזו אין חוזה פעיל." };

  const { data: ticket, error } = await supabase
    .from("tickets")
    .insert({ property_id: propertyId, lease_id: lease.id, category, description, status: "new", opened_by: "staff" })
    .select("id")
    .single();
  if (error || !ticket) return { status: "error", message: "לא הצלחנו לפתוח את התקלה. נסו שוב." };
  const id = ticket.id as string;

  const { error: eventError } = await supabase
    .from("ticket_events")
    .insert({ ticket_id: id, kind: "opened", text: "נפתחה בשיחה עם הדייר", by_user: user.id });
  if (eventError) {
    await supabase.from("tickets").delete().eq("id", id);
    return { status: "error", message: "לא הצלחנו לפתוח את התקלה. נסו שוב." };
  }
  revalidatePath("/tickets");
  revalidatePath(`/properties/${propertyId}`);
  return { status: "ok", id };
}

/** Records photos the browser already uploaded to the private bucket at tickets/<ticketId>/<uuid>.<ext>. */
export async function saveTicketPhotos(ticketId: string, paths: string[]): Promise<boolean> {
  await requireAppUser();
  const id = z.uuid().safeParse(ticketId);
  if (!id.success || !Array.isArray(paths) || paths.length === 0 || paths.length > MAX_PHOTOS) return false;
  const re = new RegExp(`^tickets/${id.data}/[0-9a-f-]{36}\\.(jpg|png|webp|heic|heif)$`);
  if (!paths.every((p) => typeof p === "string" && re.test(p))) return false;

  const supabase = await createClient();
  const { error } = await supabase.from("ticket_photos").insert(paths.map((path) => ({ ticket_id: id.data, path })));
  if (error) return false;
  revalidatePath(`/tickets/${id.data}`);
  return true;
}
