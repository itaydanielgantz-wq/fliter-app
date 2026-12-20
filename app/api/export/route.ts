import { zipSync, strToU8, type Zippable } from "fflate";
import { EXPORT_TABLES, toCsv } from "@/lib/export/tables";
import { hebrewErrorPage, wantsHtml } from "@/lib/http/hebrew-page";
import { createClient } from "@/lib/supabase/server";

// "ייצוא כל הנתונים": a zip with one CSV per table (Hebrew headers) and every file in the private bucket
// under files/<path>. Only Tal and Li. Anyone else: a browser navigation (Accept: text/html) is sent to /login
// (or /no-access when signed in as someone else); a fetch or download manager gets 401 with a Hebrew JSON error.
// Everything is read with the RLS client as the signed-in user, never the service role.
//
// Stage A size (100+ apartments): the zip is built in memory. That is fine for tens of MB of contracts and
// photos; if the bucket grows past a few hundred MB this should stream (fflate's async Zip) instead.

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

  const zip: Zippable = {};
  try {
    for (const table of EXPORT_TABLES) {
      const rows = await readAll(supabase, table.name, table.columns.map(([c]) => c));
      zip[`${table.name}.csv`] = strToU8(toCsv(table, rows));
    }

    const paths = await listFiles(supabase);
    for (let i = 0; i < paths.length; i += DOWNLOADS_AT_ONCE) {
      await Promise.all(
        paths.slice(i, i + DOWNLOADS_AT_ONCE).map(async (path) => {
          const { data, error } = await supabase.storage.from(BUCKET).download(path);
          if (error || !data) throw new Error(`export download failed: ${path}`);
          // Photos and PDFs are already compressed: store them as they are.
          zip[`files/${path}`] = [new Uint8Array(await data.arrayBuffer()), { level: 0 }];
        }),
      );
    }
  } catch (e) {
    console.error("[export] failed:", e instanceof Error ? e.message : "unknown");
    return hebrewErrorPage("הייצוא נכשל. נסו שוב.", 500);
  }

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
  const body = zipSync(zip, { level: 6 });
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="fliter-export-${today}.zip"`,
      "Content-Length": String(body.byteLength),
      "Cache-Control": "no-store",
    },
  });
}
