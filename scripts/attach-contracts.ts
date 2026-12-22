// Attaches the client's contract files to the apartments already imported from the sheet.
//
//   npm run attach:contracts -- <folder> [--dry-run] [--allow-remote]
//
// Each file is matched by its NAME to one apartment, by address and tenant (lib/import/contracts.ts). A matched
// file is uploaded as-is to the private bucket (contracts/<uuid>.<ext>, opened only through 10-minute signed URLs)
// and listed on that apartment's active lease as a contract or an addendum. Files are never read: no AI reading,
// no fields filled, so nothing inside a contract (ID numbers included) reaches a database column.
//
// - Keep the folder in data/private/ (gitignored): the files are real contracts.
// - Unmatched files are listed with the reason and left alone. Nothing is guessed.
// - data/private/contracts-attached.json remembers what was attached, so a second run skips those files.
// - Writes go to local Supabase unless SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY say otherwise; a non-local URL
//   needs --allow-remote (only after Itay's yes).
import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { matchContractFile, type Apartment, type ContractMatch } from "../lib/import/contracts";

const BUCKET = "private";
const MAX_BYTES = 20 * 1024 * 1024; // the bucket's file size limit (migration 0003)
const CONTENT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
};
const MANIFEST = path.join("data", "private", "contracts-attached.json");

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const folder = args.find((a) => !a.startsWith("--"));
if (!folder) {
  console.error("usage: npm run attach:contracts -- <folder> [--dry-run] [--allow-remote]");
  process.exit(2);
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

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return listFiles(full);
    return name.startsWith(".") ? [] : [full];
  });
}

async function main() {
  const { url, key } = supabaseEnv();
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1", "::1"].includes(host) && !flags.has("--allow-remote")) {
    throw new Error(`refusing to use ${host}: not local. Pass --allow-remote only after Itay said yes.`);
  }
  const db = createClient(url, key, { auth: { persistSession: false } });

  const { data: rows, error } = await db
    .from("properties")
    .select("id, address, city, unit, leases(id, status, lease_tenants(name))");
  if (error) throw error;
  const apartments: Apartment[] = (rows ?? []).map((p) => {
    const active = ((p.leases ?? []) as { id: string; status: string; lease_tenants: { name: string }[] }[]).find(
      (l) => l.status === "active",
    );
    return {
      propertyId: p.id as string,
      address: p.address as string,
      city: p.city as string,
      unit: (p.unit as string | null) ?? null,
      leaseId: active?.id ?? null,
      tenants: (active?.lease_tenants ?? []).map((t) => t.name),
    };
  });
  const label = (id: string) => {
    const a = apartments.find((x) => x.propertyId === id);
    if (!a) return id;
    const who = a.tenants[0] ? ` (${a.tenants[0]})` : "";
    return `${a.address}${a.unit ? `, דירה ${a.unit}` : ""}, ${a.city}${who}`;
  };

  const attached: Record<string, string> = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8")) : {};
  const done: string[] = [];
  const skipped: string[] = [];
  const unmatched: ContractMatch[] = [];

  for (const full of listFiles(folder!).sort()) {
    const file = path.basename(full);
    if (attached[file]) {
      skipped.push(`${file}: כבר צורף`);
      continue;
    }
    const result = matchContractFile(file, apartments);
    const ext = result.parsed.ext;
    if (!CONTENT_TYPES[ext]) {
      unmatched.push({ ...result, match: null, reason: `סוג קובץ לא נתמך (.${ext})` });
      continue;
    }
    if (!result.match) {
      unmatched.push(result);
      continue;
    }
    const size = statSync(full).size;
    if (size > MAX_BYTES) {
      unmatched.push({ ...result, match: null, reason: `הקובץ ${(size / 1024 / 1024).toFixed(0)}MB, מעל 20MB: צריך לכווץ (מתאים ל${label(result.match.propertyId)})` });
      continue;
    }
    const kindLabel = result.match.kind === "addendum" ? "נספח" : "חוזה";
    const by = result.match.by === "address_only" ? " (לפי כתובת ודירה, אין שם שוכר בקובץ)" : "";
    if (flags.has("--dry-run")) {
      done.push(`${file} → ${label(result.match.propertyId)}: ${kindLabel}${by}`);
      continue;
    }
    const storagePath = `contracts/${randomUUID()}.${ext}`;
    const { error: upError } = await db.storage
      .from(BUCKET)
      .upload(storagePath, readFileSync(full), { contentType: CONTENT_TYPES[ext], upsert: false });
    if (upError) throw new Error(`${file}: ${upError.message}`);
    const { error: docError } = await db
      .from("lease_documents")
      .insert({ lease_id: result.match.leaseId, path: storagePath, kind: result.match.kind });
    if (docError) {
      await db.storage.from(BUCKET).remove([storagePath]);
      throw new Error(`${file}: ${docError.message}`);
    }
    attached[file] = storagePath;
    mkdirSync(path.dirname(MANIFEST), { recursive: true });
    writeFileSync(MANIFEST, JSON.stringify(attached, null, 2));
    done.push(`${file} → ${label(result.match.propertyId)}: ${kindLabel}${by}`);
  }

  console.log(`${flags.has("--dry-run") ? "יצורפו" : "צורפו"}: ${done.length}`);
  for (const d of done) console.log(`  ${d}`);
  if (skipped.length) console.log(`דולגו: ${skipped.length}`);
  console.log(`לא צורפו: ${unmatched.length}`);
  for (const u of unmatched) console.log(`  ${u.file}: ${u.reason}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
