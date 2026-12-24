"use server";

import { z } from "zod";
import { askContract, type ContractAnswer, type ContractDoc } from "@/lib/ai/contract-qa";
import { requireAppUser } from "@/lib/auth";
import { readWordText } from "@/lib/contracts/word";
import { createClient } from "@/lib/supabase/server";

const Input = z.object({ propertyId: z.uuid(), question: z.string().trim().min(2).max(500) });
const DOC_TITLES = { contract: "חוזה", addendum: "נספח" } as const;

/** A lease document that can only be opened, not searched (a photo of the contract). */
export type ContractFile = { docId: string; title: string };

export type AskState =
  | { status: "answered"; result: ContractAnswer }
  | { status: "unreadable"; files: ContractFile[] }
  | { status: "noContract" }
  | { status: "invalid"; message: string };

/**
 * Contract Q&A for one apartment: loads the PDFs and Word files of its active lease from the private bucket and asks Claude.
 * RLS client as the signed-in user (only Tal and Li can read leases and the bucket).
 * Photos of contracts (JPEG/PNG) are skipped: a photo can't be cited. A lease that has only photos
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
    .select("id, lease_documents(id, kind, path, uploaded_at)")
    .eq("property_id", input.data.propertyId)
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) return { status: "answered", result: null }; // not read, which is not "no contract"
  const lease = leases?.[0];
  if (!lease) return { status: "noContract" };

  const all = ((lease.lease_documents ?? []) as { id: string; kind: keyof typeof DOC_TITLES; path: string; uploaded_at: string }[])
    .slice()
    .sort((a, b) => a.uploaded_at.localeCompare(b.uploaded_at) || a.id.localeCompare(b.id));
  const rows = all.filter((d) => /\.(pdf|docx|doc)$/i.test(d.path));
  if (rows.length === 0) {
    if (all.length === 0) return { status: "noContract" };
    return {
      status: "unreadable",
      files: all.map((d, i) => ({ docId: d.id, title: `${DOC_TITLES[d.kind] ?? "מסמך"} ${i + 1}` })),
    };
  }

  const docs: ContractDoc[] = [];
  for (const [i, row] of rows.entries()) {
    const { data: blob } = await supabase.storage.from("private").download(row.path);
    if (!blob) continue; // a missing file must not block answers from the other documents
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const about = { docId: row.id, title: `${DOC_TITLES[row.kind] ?? "מסמך"} ${i + 1}` };
    if (row.path.toLowerCase().endsWith(".pdf")) {
      docs.push({ ...about, bytes });
    } else {
      const text = await readWordText(bytes);
      if (text) docs.push({ ...about, text });
    }
  }
  // Documents exist but none could be read: that is a failure, not "not in the contract".
  if (docs.length === 0) return { status: "answered", result: null };

  return { status: "answered", result: await askContract(docs, input.data.question) };
}
