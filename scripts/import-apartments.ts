// Imports the client's apartments sheet into Supabase: owners, properties, leases and tenants.
//
//   npm run import:apartments -- <sheet.csv|sheet.json> [--dry-run] [--append] [--allow-remote]
//
// The sheet holds real people's names and phones. Keep it OUT of the repo (data/private/ is gitignored).
// ID numbers are never imported (see lib/import/apartments.ts).
//
// - <sheet.csv>: Google Sheets → File → Download → CSV. <sheet.json>: the Sheets API "values" array.
// - --dry-run: only prints what would be saved and the warnings. Nothing is written.
// - Writes go to SUPABASE_URL with SUPABASE_SERVICE_ROLE_KEY, or to local Supabase (`npx supabase status -o env`).
//   A non-local URL is refused unless --allow-remote is passed. Ask Itay before loading a hosted database.
// - Refuses to write when properties already exist, unless --append.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { buildImportPlan, type ImportPlan } from "../lib/import/apartments";
import { parseCsv } from "../lib/import/csv";

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const file = args.find((a) => !a.startsWith("--"));
if (!file) {
  console.error("usage: npm run import:apartments -- <sheet.csv|sheet.json> [--dry-run] [--append] [--allow-remote]");
  process.exit(2);
}

const text = readFileSync(file, "utf8");
const rows: string[][] = file.endsWith(".json") ? JSON.parse(text) : parseCsv(text);
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
const plan = buildImportPlan(rows, today);

printReport(plan);
if (flags.has("--dry-run")) process.exit(0);

function printReport(p: ImportPlan) {
  const leases = p.properties.filter((x) => x.lease);
  const tenants = leases.reduce((n, x) => n + (x.lease?.tenants.length ?? 0), 0);
  console.log(`בעלי דירות: ${p.owners.length}`);
  console.log(`דירות: ${p.properties.length} (מושכרות ${leases.length}, פנויות ${p.properties.length - leases.length})`);
  console.log(`חוזים: ${leases.length}, שוכרים: ${tenants}`);
  console.log(`לא יובאו: ${p.skipped.length}`);
  for (const s of p.skipped) console.log(`  [${s.sheetRow}] ${s.reason}`);
  console.log(`אזהרות: ${p.warnings.length}`);
  for (const w of [...p.warnings].sort((a, b) => Number(a.sheetRow) - Number(b.sheetRow))) {
    console.log(`  [${w.sheetRow}] ${w.message}`);
  }
}

function supabaseEnv(): { url: string; key: string } {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) return { url: SUPABASE_URL, key: SUPABASE_SERVICE_ROLE_KEY };
  const out = execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const vars = Object.fromEntries(
    out.split("\n").flatMap((l) => {
      const m = l.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
      return m ? [[m[1], m[2]]] : [];
    }),
  );
  return { url: vars.API_URL, key: vars.SERVICE_ROLE_KEY };
}

async function main() {
  const { url, key } = supabaseEnv();
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1", "::1"].includes(host) && !flags.has("--allow-remote")) {
    throw new Error(`refusing to write to ${host}: not local. Pass --allow-remote only after Itay said yes.`);
  }
  const db = createClient(url, key, { auth: { persistSession: false } });

  const { count, error: countError } = await db.from("properties").select("id", { count: "exact", head: true });
  if (countError) throw countError;
  if ((count ?? 0) > 0 && !flags.has("--append")) {
    throw new Error(`${count} properties already exist. Pass --append to add to them.`);
  }

  const ownerIds = new Map<string, string>();
  if (plan.owners.length) {
    const { data, error } = await db
      .from("owners")
      .insert(plan.owners.map((o) => ({ name: o.name, phone: o.phone, notes: o.notes })))
      .select("id");
    if (error) throw error;
    plan.owners.forEach((o, i) => ownerIds.set(o.key, data[i].id));
  }

  for (const p of plan.properties) {
    const { data: prop, error } = await db
      .from("properties")
      .insert({
        address: p.address,
        city: p.city,
        unit: p.unit,
        status: p.status,
        owner_id: p.ownerKey ? ownerIds.get(p.ownerKey) : null,
        ...p.details,
      })
      .select("id")
      .single();
    if (error) throw new Error(`row ${p.sheetRow}: ${error.message}`);
    if (!p.lease) continue;

    const { tenants, ...lease } = p.lease;
    const { data: l, error: leaseError } = await db
      .from("leases")
      .insert({ ...lease, property_id: prop.id, status: "active" })
      .select("id")
      .single();
    if (leaseError) throw new Error(`row ${p.sheetRow}: ${leaseError.message}`);
    if (tenants.length) {
      // id_number is never set.
      const { error: tenantError } = await db
        .from("lease_tenants")
        .insert(tenants.map((t) => ({ lease_id: l.id, name: t.name, phone: t.phone })));
      if (tenantError) throw new Error(`row ${p.sheetRow}: ${tenantError.message}`);
    }
  }
  console.log(`נשמר ב-${host}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
