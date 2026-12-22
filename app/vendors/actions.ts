"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAppUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { parseVendorList, readPercent, splitTrades } from "@/lib/vendors/parse";
import { toWaNumber } from "@/lib/whatsapp/link";

export type VendorFormValues = { name: string; phone: string; trades: string; commission: string };
export type VendorFormState =
  | { status: "idle" }
  | { status: "ok"; savedAt: number }
  | { status: "error"; message: string; values: VendorFormValues };

const MAX_NAME = 120;

function readForm(formData: FormData): VendorFormValues {
  return {
    name: String(formData.get("name") ?? "").trim(),
    phone: String(formData.get("phone") ?? "").trim(),
    trades: String(formData.get("trades") ?? ""),
    commission: String(formData.get("commission") ?? "").trim(),
  };
}

function validate(values: VendorFormValues): string | null {
  if (!values.name) return "חסר שם לספק.";
  if (values.name.length > MAX_NAME) return "השם ארוך מדי.";
  if (values.phone && !toWaNumber(values.phone)) return "מספר הטלפון לא נראה תקין. בדקו אותו ונסו שוב.";
  if (readPercent(values.commission) === undefined) return "כתבו את העמלה באחוזים, מספר בין 0 ל-100.";
  return null;
}

function row(values: VendorFormValues) {
  return {
    name: values.name,
    phone: values.phone || null,
    trades: splitTrades(values.trades),
    commission_percent: readPercent(values.commission) ?? null,
  };
}

/** "ספק חדש", from "+ חדש". A saved vendor goes back to the vendor book. RLS client: only Tal and Li can write vendors. */
export async function addVendor(_prev: VendorFormState, formData: FormData): Promise<VendorFormState> {
  await requireAppUser();
  const values = readForm(formData);
  const problem = validate(values);
  if (problem) return { status: "error", message: problem, values };

  const supabase = await createClient();
  const { error } = await supabase
    .from("vendors")
    .insert(row(values));
  if (error) return { status: "error", message: "לא הצלחנו לשמור את הספק. נסו שוב.", values };
  revalidatePath("/vendors");
  redirect("/vendors?added=1");
}

/** Edit one row. The vendor id comes from a hidden field. */
export async function updateVendor(_prev: VendorFormState, formData: FormData): Promise<VendorFormState> {
  await requireAppUser();
  const id = z.uuid().safeParse(formData.get("id"));
  const values = readForm(formData);
  if (!id.success) return { status: "error", message: "לא הצלחנו לשמור את השינויים. נסו שוב.", values };
  const problem = validate(values);
  if (problem) return { status: "error", message: problem, values };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("vendors")
    .update(row(values))
    .eq("id", id.data)
    .select("id");
  if (error || !data?.length) return { status: "error", message: "לא הצלחנו לשמור את השינויים. נסו שוב.", values };
  revalidatePath("/vendors");
  return { status: "ok", savedAt: Date.now() };
}

export type PasteListState = { status: "idle" } | { status: "ok"; count: number } | { status: "error"; message: string };

/**
 * "הדבקת רשימה": saves every pasted line that has a name. The text is parsed again here, on the
 * server, with the same parser the preview used, so the client can't send anything else.
 */
export async function addVendorList(text: string): Promise<PasteListState> {
  await requireAppUser();
  const rows = parseVendorList(String(text ?? ""))
    .filter((v) => v.name && v.name.length <= MAX_NAME)
    .map((v) => ({ name: v.name, phone: v.phone || null, trades: v.trades, commission_percent: v.commission }));
  if (rows.length === 0) return { status: "error", message: "לא מצאנו ספקים ברשימה." };

  const supabase = await createClient();
  const { error } = await supabase.from("vendors").insert(rows);
  if (error) return { status: "error", message: "לא הצלחנו לשמור את הרשימה. נסו שוב." };
  revalidatePath("/vendors");
  return { status: "ok", count: rows.length };
}
