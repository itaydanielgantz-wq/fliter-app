"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { triageFault } from "@/lib/ai/fault-triage";
import { TriageSchema, URGENCY_LABELS } from "@/lib/ai/schemas";
import { requireAppUser } from "@/lib/auth";
import { inBedek, todayInIsrael } from "@/lib/leases/reminders";
import { createClient } from "@/lib/supabase/server";

// AI fault triage. "הצעת מיון" asks Claude and stores the suggestion only; "אישור המיון" saves the category and
// urgency. RLS client: only Tal and Li read or write tickets. Nothing is sent to anyone.

export type TriageState = { status: "idle" } | { status: "ok"; at: number } | { status: "error"; message: string };

const Id = z.uuid();

function ticketId(formData: FormData) {
  return Id.safeParse(formData.get("ticketId"));
}

export async function suggestTriage(_prev: TriageState, formData: FormData): Promise<TriageState> {
  await requireAppUser();
  const id = ticketId(formData);
  if (!id.success) return { status: "error", message: "התקלה לא נמצאה." };
  const supabase = await createClient();
  const [{ data: ticket }, { data: vendors }] = await Promise.all([
    supabase
      .from("tickets")
      .select("id, category, description, status, properties(bedek_start, bedek_end)")
      .eq("id", id.data)
      .maybeSingle(),
    supabase.from("vendors").select("id, name, trades").order("name"),
  ]);
  if (!ticket || ticket.status === "closed") return { status: "error", message: "התקלה סגורה או שלא נמצאה." };

  const p = (Array.isArray(ticket.properties) ? ticket.properties[0] : ticket.properties) as
    | { bedek_start: string | null; bedek_end: string | null }
    | null;
  const triage = await triageFault({
    inBedek: p ? inBedek(p, todayInIsrael()) : false,
    category: ticket.category as string,
    description: (ticket.description as string | null) ?? "",
    vendors: (vendors ?? []) as { id: string; name: string; trades: string[] }[],
  });
  if (!triage) return { status: "error", message: "לא הצלחנו להציע מיון כרגע. אפשר להמשיך ידנית." };

  const { error } = await supabase.from("tickets").update({ triage, triage_confirmed_at: null }).eq("id", id.data);
  if (error) return { status: "error", message: "לא הצלחנו לשמור את ההצעה. נסו שוב." };
  revalidatePath(`/tickets/${id.data}`);
  return { status: "ok", at: Date.now() };
}

export async function confirmTriage(_prev: TriageState, formData: FormData): Promise<TriageState> {
  const user = await requireAppUser();
  const id = ticketId(formData);
  if (!id.success) return { status: "error", message: "התקלה לא נמצאה." };
  const supabase = await createClient();
  const { data: ticket } = await supabase.from("tickets").select("triage, status").eq("id", id.data).maybeSingle();
  const triage = TriageSchema.safeParse(ticket?.triage);
  if (!ticket || ticket.status === "closed" || !triage.success) {
    return { status: "error", message: "אין הצעת מיון לאשר." };
  }
  const { error } = await supabase
    .from("tickets")
    .update({ category: triage.data.category, urgency: triage.data.urgency, triage_confirmed_at: new Date().toISOString() })
    .eq("id", id.data);
  if (error) return { status: "error", message: "לא הצלחנו לשמור. נסו שוב." };
  await supabase.from("ticket_events").insert({
    ticket_id: id.data,
    kind: "triage",
    text: `מיון אושר: ${triage.data.category}, ${URGENCY_LABELS[triage.data.urgency]}`,
    by_user: user.id,
  });
  revalidatePath(`/tickets/${id.data}`);
  revalidatePath("/tickets");
  revalidatePath("/");
  return { status: "ok", at: Date.now() };
}
