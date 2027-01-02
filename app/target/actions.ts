"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAppUser } from "@/lib/auth";
import { monthStart, readTargetForm, TARGET_LINES, type TargetFormValues } from "@/lib/dashboard/target";
import { readYearTarget } from "@/lib/dashboard/year-target";
import { todayInIsrael } from "@/lib/leases/reminders";
import { createClient } from "@/lib/supabase/server";

export type TargetFormState = { status: "idle" } | { status: "error"; message: string; values: TargetFormValues };

/** Saves this month's target. It also holds for the next months, until another one is set. */
export async function saveTarget(_prev: TargetFormState, formData: FormData): Promise<TargetFormState> {
  const user = await requireAppUser();
  const values = Object.fromEntries(
    TARGET_LINES.map(({ key }) => {
      const v = formData.get(key);
      return [key, typeof v === "string" ? v : ""];
    }),
  ) as TargetFormValues;
  const read = readTargetForm(values);
  if (!read.ok) return { status: "error", message: read.message, values };

  const supabase = await createClient();
  const { error } = await supabase.from("monthly_targets").upsert({
    month: monthStart(todayInIsrael()),
    ...read.fields,
    updated_at: new Date().toISOString(),
    updated_by: user.id,
  });
  if (error) return { status: "error", message: "לא הצלחנו לשמור את היעד. נסו שוב.", values };
  revalidatePath("/");
  redirect("/#home-target");
}

export type YearTargetFormState = { status: "idle" } | { status: "error"; message: string; value: string };

/** Saves this year's income target. It also holds for the next years, until another one is set. */
export async function saveYearTarget(_prev: YearTargetFormState, formData: FormData): Promise<YearTargetFormState> {
  const user = await requireAppUser();
  const typed = formData.get("yearRent");
  const value = typeof typed === "string" ? typed : "";
  const read = readYearTarget(value);
  if (!read.ok) return { status: "error", message: read.message, value };

  const supabase = await createClient();
  const { error } = await supabase.from("yearly_targets").upsert({
    year: Number(todayInIsrael().slice(0, 4)),
    rent: read.rent,
    updated_at: new Date().toISOString(),
    updated_by: user.id,
  });
  if (error) return { status: "error", message: "לא הצלחנו לשמור את היעד השנתי. נסו שוב.", value };
  revalidatePath("/");
  redirect("/#home-chart");
}
