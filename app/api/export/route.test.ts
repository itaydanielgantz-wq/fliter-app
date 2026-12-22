// The data export (Task 11), against local Supabase (`npx supabase start`; seed from `npx supabase db reset`).
// Calls the route handler directly. `next/headers` cookies() is replaced by an in-memory jar holding the
// auth cookies @supabase/ssr writes when a seed user signs in, the same way e2e/helpers/auth.ts does.
import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { strFromU8, unzipSync } from "fflate";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EXPORT_TABLES } from "@/lib/export/tables";
import { localSupabaseEnv, serviceClient } from "@/tests/db/env";
import { PRIVATE_BUCKET, SEED_PROPERTIES, SEED_USERS } from "@/tests/fixtures/seed";

const jar = vi.hoisted(() => new Map<string, string>());

vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: () => undefined,
  }),
}));

const env = localSupabaseEnv();
process.env.NEXT_PUBLIC_SUPABASE_URL = env.url;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = env.anonKey;

const { GET } = await import("./route");

async function signIn(who: "tal" | "stranger") {
  const user = SEED_USERS[who];
  const supabase = createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies) => {
        for (const { name, value } of cookies) {
          if (value) jar.set(name, value);
          else jar.delete(name);
        }
      },
    },
  });
  const { error } = await supabase.auth.signInWithPassword({ email: user.email, password: user.password });
  if (error) throw new Error(`sign-in as ${who} failed: ${error.message}`);
}


// A file in the private bucket, so the zip must carry it under files/<path>.
const filePath = `contracts/export-test-${randomUUID()}.pdf`;
const fileBody = "%PDF-1.4\n% export test\n%%EOF\n";

beforeAll(async () => {
  const { error } = await serviceClient()
    .storage.from(PRIVATE_BUCKET)
    .upload(filePath, new TextEncoder().encode(fileBody), { contentType: "application/pdf" });
  if (error) throw new Error(error.message);
});

afterAll(async () => {
  await serviceClient().storage.from(PRIVATE_BUCKET).remove([filePath]);
});

beforeEach(() => jar.clear());

const URL_ = "http://localhost:3100/api/export";
/** A fetch or download manager: no HTML in Accept. */
const fetchRequest = () => new Request(URL_, { headers: { Accept: "*/*" } });
/** A normal browser navigation (Li clicks the link while signed out). */
const pageRequest = () => new Request(URL_, { headers: { Accept: "text/html,application/xhtml+xml,*/*;q=0.8" } });

describe("GET /api/export", () => {
  it("returns 401 with a Hebrew JSON error to a fetch that is not signed in", async () => {
    const res = await GET(fetchRequest());
    expect(res.status).toBe(401);
    expect(res.headers.get("content-type")).not.toMatch(/zip/);
    await expect(res.json()).resolves.toEqual({ error: "נדרשת כניסה" });
  });

  it("sends a signed-out browser navigation to /login", async () => {
    const res = await GET(pageRequest());
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/login");
  });

  it("returns 401 to a signed-in user who is not Tal or Li", async () => {
    await signIn("stranger");
    const res = await GET(fetchRequest());
    expect(res.status).toBe(401);
  });

  it("sends a signed-in browser navigation by someone who is not Tal or Li to /no-access", async () => {
    await signIn("stranger");
    const res = await GET(pageRequest());
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/no-access");
  });

  it("gives Tal a zip with a CSV per table (Hebrew headers, BOM) and the private files", async () => {
    await signIn("tal");
    const res = await GET(pageRequest());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/zip");
    expect(res.headers.get("content-disposition")).toMatch(/attachment; filename="fliter-export-\d{4}-\d{2}-\d{2}\.zip"/);

    const zip = unzipSync(new Uint8Array(await res.arrayBuffer()));
    for (const table of ["properties", "leases", "lease_tenants", "guarantees", "tickets", "vendors", "owners"]) {
      expect(Object.keys(zip)).toContain(`${table}.csv`);
    }

    const csv = zip["properties.csv"];
    expect([...csv.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // UTF-8 BOM so Excel shows Hebrew
    const text = strFromU8(csv.slice(3));
    const [header, ...rows] = text.split("\r\n").filter(Boolean);
    expect(header.split(",")).toEqual(expect.arrayContaining(["מזהה", "כתובת", "עיר", "דירה", "סטטוס"]));
    expect(header).not.toMatch(/address|city/);
    expect(rows.some((r) => r.includes(SEED_PROPERTIES.bialik.id) && r.includes(SEED_PROPERTIES.bialik.address))).toBe(true);

    expect(strFromU8(zip[`files/${filePath}`])).toBe(fileBody);
  });

  it("sends the zip in pieces, without a fixed length (Vercel refuses more than 4.5 MB in one piece)", async () => {
    await signIn("tal");
    const res = await GET(fetchRequest());
    expect(res.headers.get("content-length")).toBeNull();
    let chunks = 0;
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) if (chunk.length) chunks++;
    expect(chunks).toBeGreaterThan(EXPORT_TABLES.length);
  });
});
