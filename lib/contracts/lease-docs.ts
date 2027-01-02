import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ContractDoc } from "@/lib/ai/contract-qa";
import { isPhotoPdf } from "./photo-pdf";
import { readWordText } from "./word";

const DOC_TITLES = { contract: "חוזה", addendum: "נספח" } as const;

export type DocRow = { id: string; kind: keyof typeof DOC_TITLES; path: string; uploaded_at: string };

/** A lease document that can only be opened, not searched (a photo of the contract). */
export type ContractFile = { docId: string; title: string };

/** `photos`: there are files, all of them photos. `failed`: there are files, and none could be read. */
export type LeaseDocs = { docs: ContractDoc[] } | { photos: ContractFile[] } | "none" | "failed";

/** Opens the lease's files: the PDFs and Word files that can be searched and cited. */
export async function openLeaseDocs(supabase: SupabaseClient, found: DocRow[] | null): Promise<LeaseDocs> {
  const all = (found ?? []).slice().sort((a, b) => a.uploaded_at.localeCompare(b.uploaded_at) || a.id.localeCompare(b.id));
  const rows = all.filter((d) => /\.(pdf|docx|doc)$/i.test(d.path));
  const photosOnly: LeaseDocs = { photos: all.map((d, i) => ({ docId: d.id, title: `${DOC_TITLES[d.kind] ?? "מסמך"} ${i + 1}` })) };
  if (all.length === 0) return "none";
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
  return docs.length === 0 ? "failed" : { docs };
}
