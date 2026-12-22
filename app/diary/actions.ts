"use server";

import { revalidatePath } from "next/cache";
import { requireAppUser } from "@/lib/auth";
import { readEntry, type EntryInput } from "@/lib/diary/entries";
import { todayInIsrael } from "@/lib/leases/reminders";
import { createClient } from "@/lib/supabase/server";

/** "הוספה" in "לטפל היום". Returns what is wrong, or null when it was saved. Both Tal and Li see every entry. */
export async function addEntry(input: EntryInput): Promise<string | null> {
  const user = await requireAppUser();
  const read = readEntry(input, todayInIsrael());
  if (!read.ok) return read.message;
  const supabase = await createClient();
  const { error } = await supabase.from("reminders").insert({ ...read.entry, created_by: user.id });
  if (error) return "לא הצלחנו לשמור. נסו שוב.";
  revalidatePath("/");
  return null;
}
