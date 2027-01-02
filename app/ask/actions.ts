"use server";

import { z } from "zod";
import { askContract, type ContractAnswer, type ContractDoc } from "@/lib/ai/contract-qa";
import { askSavedData } from "@/lib/ai/saved-data-qa";
import { requireAppUser } from "@/lib/auth";
import { isPhotoPdf } from "@/lib/contracts/photo-pdf";
import { israeliDate, savedFacts, type FactsLease, type FactsProperty } from "@/lib/contracts/saved-facts";
import { readWordText } from "@/lib/contracts/word";
import { todayInIsrael } from "@/lib/leases/reminders";
import { PROPERTY_DETAILS_COLUMNS } from "@/lib/properties/details";
import { createClient } from "@/lib/supabase/server";

const Input = z.object({ propertyId: z.uuid(), question: z.string().trim().min(2).max(500) });
const DOC_TITLES = { contract: "חוזה", addendum: "נספח" } as const;

type DocRow = { id: string; kind: keyof typeof DOC_TITLES; path: string; uploaded_at: string };

/** A lease document that can only be opened, not searched (a photo of the contract). */
export type ContractFile = { docId: string; title: string };

export type AskState =
  | { status: "fromData"; answer: string; facts: string[] }
  | { status: "answered"; result: ContractAnswer }
  | { status: "unreadable"; files: ContractFile[] }
  | { status: "noContract" }
  | { status: "invalid"; message: string };

/**
 * A question about one apartment's contract. First over what is saved in the database; when the answer is there, the
 * contract is not opened at all (Itay, 1.1.2027). Only when it is not there, the PDFs and Word files of the active
 * lease are loaded from the private bucket and Claude looks for it in them.
 * RLS client as the signed-in user (only Tal and Li can read leases and the bucket).
 * Photos of contracts (JPEG/PNG, or a PDF made here from photos) are skipped: a photo can't be cited. A lease that has only photos
 * returns `unreadable` with links to them, not "not in the contract" (that would be misleading). With no file at all
 * it returns `noContract`, for the same reason.
 */
export async function askAboutContract(propertyId: string, question: string): Promise<AskState> {
  await requireAppUser();
  const input = Input.safeParse({ propertyId, question });
  if (!input.success) return { status: "invalid", message: "כתבו שאלה ובחרו דירה." };

  const supabase = await createClient();
  const { data: leases, error } = await supabase
    .from("leases")
    .select(
      `id, start_date, end_date, rent, option_months, option_notice_date, option_terms, lease_tenants(name, phone), guarantees(kind, amount, notes, returned), lease_documents(id, kind, path, uploaded_at), properties(address, city, unit, bedek_start, bedek_end, bedek_contractor_name, bedek_contractor_phone, approval_limit, management_fee, ${PROPERTY_DETAILS_COLUMNS}, owners(name, phone))`,
    )
    .eq("property_id", input.data.propertyId)
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) return { status: "answered", result: null }; // not read, which is not "no contract"
  const lease = leases?.[0] as unknown as (FactsLease & { properties: FactsProperty; lease_documents: DocRow[] }) | undefined;
  if (!lease) return { status: "noContract" };

  const saved = await askSavedData(savedFacts(lease.properties, lease), input.data.question, israeliDate(todayInIsrael()));
  if (!saved) return { status: "answered", result: null }; // could not ask, so we don't know whether the contract is needed
  if ("answer" in saved) return { status: "fromData", ...saved };

  const all = (lease.lease_documents ?? [])
    .slice()
    .sort((a, b) => a.uploaded_at.localeCompare(b.uploaded_at) || a.id.localeCompare(b.id));
  const rows = all.filter((d) => /\.(pdf|docx|doc)$/i.test(d.path));
  const photosOnly: AskState = {
    status: "unreadable",
    files: all.map((d, i) => ({ docId: d.id, title: `${DOC_TITLES[d.kind] ?? "מסמך"} ${i + 1}` })),
  };
  if (all.length === 0) return { status: "noContract" };
  if (rows.length === 0) return photosOnly;

  const docs: ContractDoc[] = [];
  let photos = 0;
  for (const [i, row] of rows.entries()) {
    const { data: blob } = await supabase.storage.from("private").download(row.path);
    if (!blob) continue; // a missing file must not block answers from the other documents
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const about = { docId: row.id, title: `${DOC_TITLES[row.kind] ?? "מסמך"} ${i + 1}` };
    if (row.path.toLowerCase().endsWith(".pdf")) {
      if (isPhotoPdf(bytes)) photos++;
      else docs.push({ ...about, bytes });
    } else {
      const text = await readWordText(bytes);
      if (text) docs.push({ ...about, text });
    }
  }
  if (docs.length === 0 && photos > 0) return photosOnly;
  // Documents exist but none could be read: that is a failure, not "not in the contract".
  if (docs.length === 0) return { status: "answered", result: null };

  return { status: "answered", result: await askContract(docs, input.data.question) };
}
