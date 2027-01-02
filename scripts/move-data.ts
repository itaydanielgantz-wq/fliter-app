// Moves all the data (apartments, leases, tenants, contract files…) from one database to an empty one.
//
//   npm run data:move -- export <new folder>                    reads only
//   npm run data:move -- import <folder> [--allow-remote]       writes; the target must have no data yet
//
// - The folder holds real people's data and contracts: keep it in data/private/ (gitignored) and delete it after.
// - import checks the row counts and every file's size. On any failure it removes what it put in, and only that.
// - Ids and tenant links stay the same. Users don't move: create them first with `npm run user:set`.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { TABLES, translateUsers, type AppUserRow, type Row, type Table } from "../lib/transfer/tables";
import { serviceClient } from "./lib/service";

const BUCKET = "private";
const PAGE = 500;
type FileEntry = { path: string; type: string; size: number };
type Dump = { users: AppUserRow[]; tables: Record<Table, Row[]>; files: FileEntry[] };

const args = process.argv.slice(2);
const [command, dir] = args.filter((a) => !a.startsWith("--"));

/** The primary key: id, except for the monthly and the posting tables. Reading in its order keeps the pages stable. */
const KEYS: Partial<Record<Table, string[]>> = { monthly_targets: ["month"], yearly_targets: ["year"], month_rents: ["month", "property_id"], listings: ["property_id"], promotion_approvals: ["post_key"], reels: ["property_id"] };
const keyOf = (table: Table) => KEYS[table] ?? ["id"];

async function readAll(client: SupabaseClient, table: Table): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    let query = client.from(table).select("*");
    for (const key of keyOf(table)) query = query.order(key);
    const { data, error } = await query.range(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...(data as Row[]));
    if (data.length < PAGE) return rows;
  }
}

async function listFiles(client: SupabaseClient, folder = ""): Promise<FileEntry[]> {
  const files: FileEntry[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await client.storage.from(BUCKET).list(folder, { limit: PAGE, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(`files: ${error.message}`);
    for (const item of data) {
      const full = folder ? `${folder}/${item.name}` : item.name;
      if (item.id === null) files.push(...(await listFiles(client, full)));
      else files.push({ path: full, type: String(item.metadata?.mimetype), size: Number(item.metadata?.size) });
    }
    if (data.length < PAGE) return files;
  }
}

async function appUsers(client: SupabaseClient): Promise<AppUserRow[]> {
  const { data, error } = await client.from("app_users").select("user_id, role");
  if (error) throw new Error(`app_users: ${error.message}`);
  return data as AppUserRow[];
}

function report(tables: Record<string, Row[]>, files: FileEntry[]) {
  for (const t of TABLES) console.log(`${t}: ${tables[t].length}`);
  console.log(`files: ${files.length} (${(files.reduce((n, f) => n + f.size, 0) / 1e6).toFixed(1)} MB)`);
}

async function exportData(client: SupabaseClient) {
  if (existsSync(dir)) throw new Error(`${dir} already exists`);
  const files = await listFiles(client);
  const tables = {} as Record<Table, Row[]>;
  for (const t of TABLES) tables[t] = await readAll(client, t);
  mkdirSync(path.join(dir, "files"), { recursive: true });
  for (const [i, f] of files.entries()) {
    const { data, error } = await client.storage.from(BUCKET).download(f.path);
    if (error) throw new Error(`file ${i + 1}: ${error.message}`);
    const bytes = Buffer.from(await data.arrayBuffer());
    if (bytes.byteLength !== f.size) throw new Error(`file ${i + 1}: ${bytes.byteLength} bytes instead of ${f.size}`);
    writeFileSync(path.join(dir, "files", String(i)), bytes);
  }
  writeFileSync(path.join(dir, "data.json"), JSON.stringify({ users: await appUsers(client), tables, files } satisfies Dump));
  report(tables, files);
}

async function importData(client: SupabaseClient) {
  const dump = JSON.parse(readFileSync(path.join(dir, "data.json"), "utf8")) as Dump;
  for (const t of TABLES) {
    const { count, error } = await client.from(t).select("*", { count: "exact", head: true });
    if (error) throw new Error(`${t}: ${error.message}`);
    if (count) throw new Error(`the target is not empty: ${t} has ${count} rows. Nothing was written.`);
  }
  if ((await listFiles(client)).length) throw new Error("the target is not empty: it has files. Nothing was written.");
  const target = await appUsers(client);
  const tables = Object.fromEntries(TABLES.map((t) => [t, translateUsers(t, dump.tables[t], dump.users, target)])) as Dump["tables"];

  const uploaded: string[] = [];
  const written: { table: Table; keys: unknown[] }[] = [];
  try {
    // Each path and key is noted before it is sent: a write can succeed with its answer lost on the way. The target
    // was empty, so removing something that never arrived is harmless.
    for (const [i, f] of dump.files.entries()) {
      uploaded.push(f.path);
      const { error } = await client.storage
        .from(BUCKET)
        .upload(f.path, readFileSync(path.join(dir, "files", String(i))), { contentType: f.type, upsert: false });
      if (error) throw new Error(`file ${i + 1}: ${error.message}`);
    }
    for (const t of TABLES) {
      for (let i = 0; i < tables[t].length; i += PAGE) {
        const rows = tables[t].slice(i, i + PAGE);
        written.push({ table: t, keys: rows.map((r) => r[keyOf(t)[0]]) });
        const { error } = await client.from(t).insert(rows);
        if (error) throw new Error(`${t}: ${error.message}`);
      }
    }
    const sizes = new Map((await listFiles(client)).map((f) => [f.path, f.size]));
    for (const [i, f] of dump.files.entries()) if (sizes.get(f.path) !== f.size) throw new Error(`file ${i + 1} arrived with another size`);
    for (const t of TABLES) {
      const arrived = (await readAll(client, t)).length;
      if (arrived !== tables[t].length) throw new Error(`${t}: ${arrived} rows arrived instead of ${tables[t].length}`);
    }
  } catch (e) {
    let clean = true;
    for (const { table, keys } of written.reverse()) {
      for (let i = 0; i < keys.length; i += 100) {
        const { error } = await client.from(table).delete().in(keyOf(table)[0], keys.slice(i, i + 100));
        if (error) clean = false;
      }
    }
    for (let i = 0; i < uploaded.length; i += 100) {
      const { error } = await client.storage.from(BUCKET).remove(uploaded.slice(i, i + 100));
      if (error) clean = false;
    }
    console.error(clean ? "Failed. What was written has been removed." : "Failed, and some of what was written is still in the target.");
    throw e;
  }
  report(tables, dump.files);
  console.log("All rows and files arrived.");
}

async function main() {
  if (!dir || (command !== "export" && command !== "import")) {
    throw new Error("usage: npm run data:move -- export <new folder> | import <folder> [--allow-remote]");
  }
  const { client, url } = serviceClient(args.includes("--allow-remote"));
  console.log(`${command}: ${new URL(url).host}`);
  await (command === "export" ? exportData(client) : importData(client));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
