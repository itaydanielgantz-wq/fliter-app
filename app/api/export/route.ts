import { strToU8, Zip, ZipDeflate, ZipPassThrough } from "fflate";
import { EXPORT_TABLES, toCsv } from "@/lib/export/tables";
import { hebrewErrorPage, wantsHtml } from "@/lib/http/hebrew-page";
import { createClient } from "@/lib/supabase/server";

// "ייצוא כל הנתונים": a zip with one CSV per table (Hebrew headers) and every file in the private bucket
// under files/<path>. Only Tal and Li. Anyone else: a browser navigation (Accept: text/html) is sent to /login
// (or /no-access when signed in as someone else); a fetch or download manager gets 401 with a Hebrew JSON error.
// Everything is read with the RLS client as the signed-in user, never the service role.
//
// The zip is streamed, file by file: Vercel refuses a response over 4.5 MB that is sent in one piece, and the
// contracts are far more than that. Only a few files are in memory at any moment.

export const maxDuration = 300;

const BUCKET = "private";
const PAGE = 1000; // PostgREST's default max rows per request
const DOWNLOADS_AT_ONCE = 4;

type Client = Awaited<ReturnType<typeof createClient>>;

function unauthorized(request: Request, signedIn: boolean): Response {
  if (wantsHtml(request)) {
    return Response.redirect(new URL(signedIn ? "/no-access" : "/login", request.url), 307);
  }
  return new Response(JSON.stringify({ error: "נדרשת כניסה" }), {
    status: 401,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function readAll(supabase: Client, table: string, columns: string[]): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select(columns.join(", "))
      .order(columns[0])
      .order(columns[1]) // month_rents has a row for each apartment in the same month
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`export ${table}: ${error.code ?? error.message}`);
    rows.push(...((data ?? []) as unknown as Record<string, unknown>[]));
    if (!data || data.length < PAGE) return rows;
  }
}

/** Every object path in the bucket (folders listed recursively). */
async function listFiles(supabase: Client, prefix = ""): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase.storage
      .from(BUCKET)
      .list(prefix, { limit: PAGE, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(`export list ${prefix || "/"}: ${error.message}`);
    for (const entry of data ?? []) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id === null) out.push(...(await listFiles(supabase, path))); // a folder
      else if (entry.name !== ".emptyFolderPlaceholder") out.push(path);
    }
    if (!data || data.length < PAGE) return out;
  }
}

export async function GET(request: Request): Promise<Response> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return unauthorized(request, false);
  const { data: isAppUser } = await supabase.rpc("is_app_user");
  if (isAppUser !== true) return unauthorized(request, true);

  // Tables and the list of files are read before the answer starts, so a failure here still gets an error page.
  const tables: [name: string, csv: Uint8Array][] = [];
  let paths: string[];
  try {
    for (const table of EXPORT_TABLES) {
      const rows = await readAll(supabase, table.name, table.columns.map(([c]) => c));
      tables.push([`${table.name}.csv`, strToU8(toCsv(table, rows))]);
    }
    paths = await listFiles(supabase);
  } catch (e) {
    console.error("[export] failed:", e instanceof Error ? e.message : "unknown");
    return hebrewErrorPage("הייצוא נכשל. נסו שוב.", 500);
  }

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
  return new Response(zipStream(supabase, tables, paths), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="fliter-export-${today}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}

async function download(supabase: Client, path: string): Promise<Uint8Array> {
  const { data, error } = await supabase.storage.from(BUCKET).download(path);
  if (error || !data) throw new Error(`export download failed: ${path}`);
  return new Uint8Array(await data.arrayBuffer());
}

/**
 * The zip as a stream: the tables, then the files, a few at a time and only as fast as the browser takes them.
 * A file that can't be read breaks the download off, so a partial zip never looks like a complete one.
 */
function zipStream(supabase: Client, tables: [string, Uint8Array][], paths: string[]): ReadableStream<Uint8Array> {
  let next = 0;
  let zip: Zip;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      zip = new Zip((error, chunk, final) => {
        if (error) return controller.error(error);
        controller.enqueue(chunk);
        if (final) controller.close();
      });
      for (const [name, csv] of tables) {
        const entry = new ZipDeflate(name, { level: 6 });
        zip.add(entry);
        entry.push(csv, true);
      }
    },
    async pull() {
      if (next >= paths.length) return zip.end();
      const batch = paths.slice(next, next + DOWNLOADS_AT_ONCE);
      next += batch.length;
      try {
        const files = await Promise.all(batch.map((path) => download(supabase, path)));
        files.forEach((bytes, i) => {
          // Photos and PDFs are already compressed: store them as they are.
          const entry = new ZipPassThrough(`files/${batch[i]}`);
          zip.add(entry);
          entry.push(bytes, true);
        });
      } catch (e) {
        console.error("[export] failed:", e instanceof Error ? e.message : "unknown");
        throw e;
      }
    },
    cancel() {
      zip.terminate();
    },
  });
}
