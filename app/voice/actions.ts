"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createStaffTicket } from "@/app/tickets/new/actions";
import { readCommand } from "@/lib/ai/voice-command";
import type { VoiceCommand } from "@/lib/ai/schemas";
import { requireAppUser } from "@/lib/auth";
import { todayInIsrael } from "@/lib/leases/reminders";
import { scheduleIfReady } from "@/lib/listings/server";
import { apartmentOptions, type ApartmentOption } from "@/lib/properties/apartment-options";
import { APARTMENT_LABEL_COLUMNS, toApartmentRow, type LabelColumns } from "@/lib/properties/apartment-options-server";
import { APARTMENT_FORM_FIELDS, readApartmentForm, type ApartmentFormValues } from "@/lib/properties/form";
import { createClient } from "@/lib/supabase/server";
import { toMoney } from "@/lib/tickets/format";
import { readNewPrice, readReminder } from "@/lib/voice/save";

const MAX_COMMAND = 300;

/** An apartment to pick from: `rent` is the active lease's rent, or the asking price when there is no lease. */
export type VoiceApartment = ApartmentOption & { rent: number | null; rented: boolean };
export type Understood = { command: Exclude<VoiceCommand["action"], "unknown">; fields: VoiceCommand; apartments: VoiceApartment[] };
export type UnderstandResult = ({ status: "ok" } & Understood) | { status: "error"; message: string };
export type SaveResult = { status: "ok"; message: string; href: string } | { status: "error"; message: string };

const error = (message: string) => ({ status: "error", message }) as const;

async function voiceApartments(supabase: SupabaseClient): Promise<VoiceApartment[]> {
  const { data } = await supabase
    .from("properties")
    .select(`${APARTMENT_LABEL_COLUMNS}, asking_price, leases(rent, created_at, lease_tenants(name))`)
    .eq("leases.status", "active")
    .is("archived_at", null)
    .order("created_at", { referencedTable: "leases", ascending: false });
  type Row = LabelColumns & { asking_price: number | null; leases: { rent: number | null }[] };
  const byId = new Map(((data ?? []) as unknown as Row[]).map((p) => [p.id, p]));
  return apartmentOptions([...byId.values()].map(toApartmentRow)).map((option) => {
    const p = byId.get(option.id)!;
    return { ...option, rent: toMoney(p.leases[0] ? p.leases[0].rent : p.asking_price), rented: p.leases.length > 0 };
  });
}

/** Reads one sentence and answers with a suggestion for the confirm screen. Saves nothing. */
export async function understandCommand(raw: string): Promise<UnderstandResult> {
  await requireAppUser();
  const text = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, MAX_COMMAND) : "";
  if (!text) return error("לא שמענו כלום. נסו שוב, או כתבו במקום.");
  const apartments = await voiceApartments(await createClient());
  const today = todayInIsrael();
  const weekday = new Intl.DateTimeFormat("he-IL", { weekday: "long", timeZone: "UTC" }).format(new Date(`${today}T12:00:00Z`));
  // The model gets addresses only, never the tenants' names.
  const command = await readCommand({ text, today: `${today} (${weekday})`, apartments: apartments.map(({ id, place }) => ({ id, label: place })) });
  if (!command) return error("לא הצלחנו להבין כרגע. נסו שוב בעוד רגע.");
  if (command.action === "unknown") return error("לא הבנו מה לעשות. אפשר להגיד למשל: המחיר בביאליק 103 עלה ל-5,500.");
  return { status: "ok", command: command.action, fields: command, apartments };
}

/** `from` is the price the confirm screen showed: when it changed since, nothing is saved. */
export async function savePrice(input: { propertyId: string; price: string; from: number | null }): Promise<SaveResult> {
  await requireAppUser();
  const read = readNewPrice(input);
  if (!read.ok) return error(read.message);
  const supabase = await createClient();
  const { data: lease } = await supabase
    .from("leases")
    .select("id")
    .eq("property_id", read.propertyId)
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const column = lease ? "rent" : "asking_price";
  const update = supabase
    .from(lease ? "leases" : "properties")
    .update({ [column]: read.price })
    .eq("id", lease ? lease.id : read.propertyId);
  const { data, error: failed } = await (input.from === null ? update.is(column, null) : update.eq(column, input.from)).select("id");
  if (failed) return error("לא הצלחנו לשמור את המחיר. נסו שוב.");
  if (!data?.length) return error("המחיר של הדירה השתנה בינתיים, ולכן לא שמרנו. בדקו את כרטיס הדירה ונסו שוב.");
  if (!lease) await scheduleIfReady(supabase, read.propertyId);
  revalidatePath("/", "layout");
  return { status: "ok", message: "המחיר החדש נשמר.", href: `/properties/${read.propertyId}` };
}

export async function saveFault(input: { propertyId: string; category: string; description: string }): Promise<SaveResult> {
  const result = await createStaffTicket(input);
  if (result.status === "error") return result;
  revalidatePath("/", "layout");
  return { status: "ok", message: "התקלה נפתחה.", href: `/tickets/${result.id}` };
}

export async function saveNewApartment(input: { address: string; city: string; unit: string; rent: string }): Promise<SaveResult> {
  await requireAppUser();
  const empty = Object.fromEntries(APARTMENT_FORM_FIELDS.map((k) => [k, ""])) as ApartmentFormValues;
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  const read = readApartmentForm({ ...empty, address: text(input.address), city: text(input.city), unit: text(input.unit), rent: text(input.rent) });
  if (!read.ok) return error(read.message);
  const { address, city, unit } = read.fields;

  const supabase = await createClient();
  const same = supabase.from("properties").select("id, archived_at").eq("address", address).eq("city", city);
  const { data: existing } = await (unit ? same.eq("unit", unit) : same.is("unit", null)).limit(1);
  if (existing?.[0]?.archived_at) return error("הדירה הזו נמצאת בארכיון. אפשר להחזיר אותה משם: דירות, ואז ארכיון.");
  if (existing?.length) return error("הדירה הזו כבר קיימת במערכת.");
  const { data, error: failed } = await supabase.rpc("save_apartment", { p_property_id: null, p_fields: read.fields });
  if (failed || typeof data !== "string") return error("לא הצלחנו לשמור את הדירה. נסו שוב.");
  revalidatePath("/", "layout");
  return { status: "ok", message: "הדירה נוספה.", href: `/properties/${data}` };
}

export async function saveReminder(input: { text: string; dueDate: string; propertyId: string }): Promise<SaveResult> {
  const user = await requireAppUser();
  const read = readReminder(input, todayInIsrael());
  if (!read.ok) return error(read.message);
  const supabase = await createClient();
  const { error: failed } = await supabase
    .from("reminders")
    .insert({ text: read.text, due_date: read.dueDate, property_id: read.propertyId, created_by: user.id });
  if (failed) return error("לא הצלחנו לשמור את התזכורת. נסו שוב.");
  revalidatePath("/");
  return { status: "ok", message: "התזכורת נשמרה.", href: "/#home-todo" };
}

/** "בוצע" on the dashboard. */
export async function finishReminder(formData: FormData): Promise<void> {
  await requireAppUser();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  const supabase = await createClient();
  await supabase.from("reminders").update({ done_at: new Date().toISOString() }).eq("id", id.data).is("done_at", null);
  revalidatePath("/");
}
