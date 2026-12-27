"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAppUser } from "@/lib/auth";
import { APARTMENT_FORM_FIELDS, readApartmentForm, type ApartmentFormValues } from "@/lib/properties/form";
import { scheduleIfReady } from "@/lib/listings/server";
import { apartmentForEdit } from "@/lib/properties/form-server";
import { createClient } from "@/lib/supabase/server";
import { restageApartment } from "@/lib/tickets/stage-server";

export type ApartmentFormState = { status: "idle" } | { status: "error"; message: string; values: ApartmentFormValues };

const Id = z.uuid();

function readValues(formData: FormData): ApartmentFormValues {
  return Object.fromEntries(
    APARTMENT_FORM_FIELDS.map((k) => {
      const v = formData.get(k);
      return [k, typeof v === "string" ? v : ""];
    }),
  ) as ApartmentFormValues;
}

/**
 * Saves the apartment form (a new apartment when `propertyId` is empty), then opens its card.
 * `loaded` is what the form showed when it was opened: when the apartment changed since (Tal updated the rent from
 * his phone while Li had the form open), nothing is saved, so an old number never overwrites a new one.
 */
export async function saveApartment(_prev: ApartmentFormState, formData: FormData): Promise<ApartmentFormState> {
  await requireAppUser();
  const values = readValues(formData);
  const fail = (message: string): ApartmentFormState => ({ status: "error", message, values });

  const rawId = formData.get("propertyId");
  const id = rawId ? Id.safeParse(rawId) : null;
  if (id && !id.success) return fail("הדירה לא נמצאה.");
  const read = readApartmentForm(values);
  if (!read.ok) return fail(read.message);

  const supabase = await createClient();
  if (id) {
    const current = await apartmentForEdit(supabase, id.data);
    if (!current) return fail("הדירה לא נמצאה.");
    if (JSON.stringify(current.values) !== formData.get("loaded")) {
      return fail("פרטי הדירה השתנו מאז שפתחתם את הטופס, ולכן לא שמרנו. רעננו את הדף ועדכנו שוב.");
    }
  }
  const { data, error } = await supabase.rpc("save_apartment", { p_property_id: id ? id.data : null, p_fields: read.fields });
  if (error || typeof data !== "string") return fail("לא הצלחנו לשמור את הדירה. נסו שוב.");
  if (id) await restageApartment(supabase, data);

  await scheduleIfReady(supabase, data);
  revalidatePath("/", "layout"); // the address, the rent and the limit show on many screens
  redirect(`/properties/${data}?updated=${id ? "1" : "new"}`);
}
