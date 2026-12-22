import { backupName, fileId, tokenMatches, type BackupApartment } from "@/lib/backup/contracts";
import { createAdminClient } from "@/lib/supabase/admin";

// The nightly contract backup (scripts/drive-backup) asks here which contract files exist.
// It has no user session: it sends BACKUP_TOKEN, which opens this list and nothing else. The answer is every saved
// contract and addendum with a signed link that lasts 10 minutes. Uploads that were not approved are left out.
// Read only: nothing here can change or delete anything.

export const maxDuration = 60;

const BUCKET = "private";
const FOLDER = "contracts";
const PAGE = 1000; // PostgREST's default max rows per request
const SIGNED_URL_SECONDS = 10 * 60;

type Admin = ReturnType<typeof createAdminClient>;
type Doc = { path: string; kind: "contract" | "addendum"; leases: { properties: BackupApartment } };

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function readDocuments(admin: Admin): Promise<Doc[]> {
  const docs: Doc[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("lease_documents")
      .select("id, path, kind, leases(properties(address, unit, city))")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`documents: ${error.message}`);
    docs.push(...(data as unknown as Doc[]));
    if (data.length < PAGE) return docs;
  }
}

/** Path → size of every file in the contracts folder. */
async function readSizes(admin: Admin): Promise<Map<string, number>> {
  const sizes = new Map<string, number>();
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await admin.storage
      .from(BUCKET)
      .list(FOLDER, { limit: PAGE, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(`files: ${error.message}`);
    for (const f of data) sizes.set(`${FOLDER}/${f.name}`, Number(f.metadata?.size));
    if (data.length < PAGE) return sizes;
  }
}

export async function GET(request: Request): Promise<Response> {
  if (!tokenMatches(request.headers.get("authorization"), process.env.BACKUP_TOKEN)) {
    return json({ error: "נדרשת כניסה" }, 401);
  }
  try {
    const admin = createAdminClient();
    const [docs, sizes] = await Promise.all([readDocuments(admin), readSizes(admin)]);
    const present = docs.filter((d) => sizes.has(d.path));

    const files = [];
    for (let i = 0; i < present.length; i += PAGE) {
      const batch = present.slice(i, i + PAGE);
      const { data, error } = await admin.storage
        .from(BUCKET)
        .createSignedUrls(batch.map((d) => d.path), SIGNED_URL_SECONDS);
      if (error) throw new Error(`links: ${error.message}`);
      const urls = new Map(data.map((s) => [s.path, s.signedUrl]));
      for (const d of batch) {
        const url = urls.get(d.path);
        if (!url) throw new Error("links: one is missing");
        files.push({ id: fileId(d.path), name: backupName(d.path, d.kind, d.leases.properties), size: sizes.get(d.path), url });
      }
    }
    return json({ files, missing: docs.filter((d) => !sizes.has(d.path)).map((d) => fileId(d.path)) });
  } catch (e) {
    console.error("[backup] failed:", e instanceof Error ? e.message : "unknown");
    return json({ error: "הגיבוי נכשל" }, 500);
  }
}
