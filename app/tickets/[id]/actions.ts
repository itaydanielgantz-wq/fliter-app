"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAppUser } from "@/lib/auth";
import { formatShekels } from "@/lib/tickets/format";
import { israelLocalToIso } from "@/lib/tickets/israel-time";
import { createClient } from "@/lib/supabase/server";

// Every step on the ticket page. Each one: requireAppUser, zod validation, the RLS client (only Tal and Li
// can read or write tickets), a ticket_event with by_user, and revalidatePath so the page shows it at once.

export type StepState = { status: "idle" } | { status: "ok"; at: number } | { status: "error"; message: string };

const Id = z.uuid();
const MAX_NOTE = 1000;
const MAX_MONEY = 10_000_000;

/** "450", "450.5", "1,200" → number. Empty → null. */
const Money = z
  .string()
  .transform((s) => s.replace(/[,\s₪]/g, ""))
  .refine((s) => s === "" || /^\d+(\.\d{1,2})?$/.test(s))
  .transform((s) => (s === "" ? null : Number(s)))
  .refine((n) => n === null || n <= MAX_MONEY);
const RequiredMoney = Money.refine((v): v is number => v !== null);
const Note = z.string().trim().max(MAX_NOTE);
const IsraelDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Payer = z.enum(["owner", "tenant", "fliter"]);

type Supabase = Awaited<ReturnType<typeof createClient>>;

const GENERIC_ERROR = "לא הצלחנו לשמור. נסו שוב.";

function field(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v : "";
}

async function addEvent(supabase: Supabase, ticketId: string, kind: string, text: string, userId: string) {
  const { error } = await supabase.from("ticket_events").insert({ ticket_id: ticketId, kind, text, by_user: userId });
  return !error;
}

function refresh(ticketId: string, propertyId?: string) {
  revalidatePath(`/tickets/${ticketId}`);
  revalidatePath("/tickets");
  if (propertyId) revalidatePath(`/properties/${propertyId}`);
}

async function openTicket(supabase: Supabase, ticketId: string) {
  const { data } = await supabase.from("tickets").select("id, status, property_id").eq("id", ticketId).maybeSingle();
  return data as { id: string; status: string; property_id: string } | null;
}

/** 4. "פתרתי בשיחה": closes the fault with a note. */
export async function resolveByPhone(_prev: StepState, formData: FormData): Promise<StepState> {
  const user = await requireAppUser();
  const id = Id.safeParse(field(formData, "ticketId"));
  const note = Note.min(1).safeParse(field(formData, "note"));
  if (!id.success) return { status: "error", message: GENERIC_ERROR };
  if (!note.success) return { status: "error", message: "כתבו בקצרה מה סוכם בשיחה." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tickets")
    .update({ status: "closed", closed_at: new Date().toISOString() })
    .eq("id", id.data)
    .neq("status", "closed")
    .select("property_id")
    .maybeSingle();
  if (error || !data) return { status: "error", message: "התקלה כבר סגורה או שלא נמצאה." };
  await addEvent(supabase, id.data, "resolved_by_phone", `נפתרה בשיחה: ${note.data}`, user.id);
  refresh(id.data, data.property_id as string);
  return { status: "ok", at: Date.now() };
}

/**
 * 5. The vendor's WhatsApp link was opened: the ticket gets this vendor, a new fault moves to "אצל ספק",
 * and the event names the vendor (read from the database, not from the browser).
 */
export async function logVendorMessage(ticketId: string, vendorId: string): Promise<boolean> {
  const user = await requireAppUser();
  const tid = Id.safeParse(ticketId);
  const vid = Id.safeParse(vendorId);
  if (!tid.success || !vid.success) return false;

  const supabase = await createClient();
  const [ticket, { data: vendor }] = await Promise.all([
    openTicket(supabase, tid.data),
    supabase.from("vendors").select("id, name").eq("id", vid.data).maybeSingle(),
  ]);
  if (!ticket || !vendor || ticket.status === "closed") return false;

  const update: Record<string, unknown> = { vendor_id: vendor.id };
  if (ticket.status === "new") update.status = "with_vendor";
  const { error } = await supabase.from("tickets").update(update).eq("id", tid.data);
  if (error) return false;
  await addEvent(supabase, tid.data, "vendor", `נשלחה הודעה לספק ${vendor.name as string}`, user.id);
  refresh(tid.data, ticket.property_id);
  return true;
}

/** 6. The estimated cost. Above the owner's limit the page shows a warning; nothing is blocked. */
export async function saveEstimate(_prev: StepState, formData: FormData): Promise<StepState> {
  const user = await requireAppUser();
  const id = Id.safeParse(field(formData, "ticketId"));
  const cost = RequiredMoney.safeParse(field(formData, "estimatedCost"));
  if (!id.success) return { status: "error", message: GENERIC_ERROR };
  if (!cost.success) return { status: "error", message: "כתבו סכום במספרים, למשל 800." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tickets")
    .update({ estimated_cost: cost.data })
    .eq("id", id.data)
    .neq("status", "closed")
    .select("property_id")
    .maybeSingle();
  if (error || !data) return { status: "error", message: GENERIC_ERROR };
  await addEvent(supabase, id.data, "estimate", `הערכת עלות: ${formatShekels(cost.data as number)}`, user.id);
  refresh(id.data, data.property_id as string);
  return { status: "ok", at: Date.now() };
}

/** 6. "בעל הדירה אישר": the date (Israel) and a note. */
export async function recordOwnerApproval(_prev: StepState, formData: FormData): Promise<StepState> {
  const user = await requireAppUser();
  const id = Id.safeParse(field(formData, "ticketId"));
  const date = IsraelDate.safeParse(field(formData, "approvedOn"));
  const note = Note.safeParse(field(formData, "note"));
  if (!id.success || !note.success) return { status: "error", message: GENERIC_ERROR };
  const approvedAt = date.success ? israelLocalToIso(`${date.data}T12:00`) : null;
  if (!approvedAt) return { status: "error", message: "בחרו את תאריך האישור." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tickets")
    .update({ owner_approved_at: approvedAt, owner_approval_note: note.data || null })
    .eq("id", id.data)
    .neq("status", "closed")
    .select("property_id")
    .maybeSingle();
  if (error || !data) return { status: "error", message: GENERIC_ERROR };
  await addEvent(supabase, id.data, "owner_approved", note.data ? `בעל הדירה אישר: ${note.data}` : "בעל הדירה אישר", user.id);
  refresh(id.data, data.property_id as string);
  return { status: "ok", at: Date.now() };
}

/** 7. The arrival time (a datetime-local value in Israel time). The fault moves to "נקבע מועד". */
export async function scheduleArrival(_prev: StepState, formData: FormData): Promise<StepState> {
  const user = await requireAppUser();
  const id = Id.safeParse(field(formData, "ticketId"));
  if (!id.success) return { status: "error", message: GENERIC_ERROR };
  const at = israelLocalToIso(field(formData, "arrivalAt"));
  if (!at) return { status: "error", message: "בחרו תאריך ושעה." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tickets")
    .update({ scheduled_at: at, status: "scheduled" })
    .eq("id", id.data)
    .neq("status", "closed")
    .select("property_id")
    .maybeSingle();
  if (error || !data) return { status: "error", message: GENERIC_ERROR };
  const local = field(formData, "arrivalAt");
  const [d, t] = local.split("T");
  const [y, m, day] = d.split("-");
  await addEvent(supabase, id.data, "scheduled", `נקבע מועד הגעה: ${day}.${m}.${y} ${t}`, user.id);
  refresh(id.data, data.property_id as string);
  return { status: "ok", at: Date.now() };
}

/** 8. Close: vendor cost, who pays, and the amount charged to the owner. */
export async function closeTicket(_prev: StepState, formData: FormData): Promise<StepState> {
  const user = await requireAppUser();
  const id = Id.safeParse(field(formData, "ticketId"));
  const vendorCost = RequiredMoney.safeParse(field(formData, "vendorCost"));
  const payer = Payer.safeParse(field(formData, "payer"));
  const ownerCharge = Money.safeParse(field(formData, "ownerCharge"));
  if (!id.success) return { status: "error", message: GENERIC_ERROR };
  if (!vendorCost.success) return { status: "error", message: "כתבו את עלות הספק במספרים." };
  if (!payer.success) return { status: "error", message: "בחרו מי משלם." };
  if (!ownerCharge.success) return { status: "error", message: "כתבו את החיוב לבעל הדירה במספרים." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tickets")
    .update({
      vendor_cost: vendorCost.data,
      payer: payer.data,
      owner_charge: ownerCharge.data,
      status: "closed",
      closed_at: new Date().toISOString(),
    })
    .eq("id", id.data)
    .neq("status", "closed")
    .select("property_id")
    .maybeSingle();
  if (error || !data) return { status: "error", message: "התקלה כבר סגורה או שלא נמצאה." };
  await addEvent(supabase, id.data, "closed", `נסגרה. עלות הספק ${formatShekels(vendorCost.data as number)}`, user.id);
  refresh(id.data, data.property_id as string);
  return { status: "ok", at: Date.now() };
}

const MESSAGE_EVENTS = {
  owner: { kind: "owner_message", text: "נשלחה הודעה לבעל הדירה לאישור העלות" },
  tenant: { kind: "tenant_message", text: "נשלחה הודעה לדייר על מועד ההגעה" },
  bedek: { kind: "bedek_message", text: "נשלחה הודעה לקבלן הבדק" },
} as const;
export type MessageTo = keyof typeof MESSAGE_EVENTS;

/** A WhatsApp link to the owner, the tenant or the bedek contractor was opened: log it on the timeline. */
export async function logMessage(ticketId: string, to: MessageTo): Promise<boolean> {
  const user = await requireAppUser();
  const tid = Id.safeParse(ticketId);
  const which = z.enum(["owner", "tenant", "bedek"]).safeParse(to);
  if (!tid.success || !which.success) return false;
  const supabase = await createClient();
  const ticket = await openTicket(supabase, tid.data);
  if (!ticket) return false;
  const ev = MESSAGE_EVENTS[which.data];
  const ok = await addEvent(supabase, tid.data, ev.kind, ev.text, user.id);
  refresh(tid.data);
  return ok;
}
