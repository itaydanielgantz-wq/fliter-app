// POST /api/contracts/drafts/<id>/read: reads ONE contract draft (Task 5 fix), against local Supabase
// (`npx supabase start`; seed from `npx supabase db reset`). The AI is the AI_MOCK=1 client.
// `next/headers` cookies() is replaced by an in-memory jar holding the auth cookies of a seed user.
import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MOCK_CONTRACT_FIELDS, MOCK_FAIL_MARKER } from "@/lib/ai/mock-data";
import { localSupabaseEnv, serviceClient } from "@/tests/db/env";
import { PRIVATE_BUCKET, SEED_USERS } from "@/tests/fixtures/seed";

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
process.env.AI_MOCK = "1";

const { POST } = await import("./route");
const { STALE_READING_MS } = await import("@/lib/contracts/drafts-server");

async function signIn(who: "li" | "stranger") {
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

const service = serviceClient();
const RUN = randomUUID().slice(0, 8);
const created: string[] = [];

/** A draft whose file is really in the bucket. */
async function makeDraft(status: string, body = "%PDF-1.4\n% read test\n%%EOF\n", extra: Record<string, unknown> = {}) {
  const path = `contracts/${randomUUID()}.pdf`;
  const { error: upErr } = await service.storage
    .from(PRIVATE_BUCKET)
    .upload(path, new TextEncoder().encode(body), { contentType: "application/pdf" });
  if (upErr) throw new Error(upErr.message);
  created.push(path);
  const { data, error } = await service
    .from("contract_drafts")
    .insert({ path, original_name: `read-test-${RUN}.pdf`, status, ...extra })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

async function draft(id: string) {
  const { data } = await service.from("contract_drafts").select("status, extracted, error, read_started_at").eq("id", id).single();
  return data!;
}

const call = (id: string, headers: Record<string, string> = {}) =>
  POST(new Request(`http://localhost:3100/api/contracts/drafts/${id}/read`, { method: "POST", headers }), {
    params: Promise.resolve({ id }),
  });

beforeAll(() => vi.spyOn(console, "error").mockImplementation(() => undefined));

afterAll(async () => {
  await service.from("contract_drafts").delete().in("path", created);
  await service.storage.from(PRIVATE_BUCKET).remove(created);
});

beforeEach(() => jar.clear());

describe("POST /api/contracts/drafts/<id>/read", () => {
  it("returns 401 to a visitor and to a signed-in user who is not Tal or Li, and reads nothing", async () => {
    const id = await makeDraft("waiting");
    expect((await call(id)).status).toBe(401);
    await signIn("stranger");
    expect((await call(id)).status).toBe(401);
    expect((await draft(id)).status).toBe("waiting");
  });

  it("refuses a POST from another site", async () => {
    await signIn("li");
    const id = await makeDraft("waiting");
    const res = await call(id, { origin: "https://evil.example" });
    expect(res.status).toBe(403);
    expect((await draft(id)).status).toBe("waiting");
  });

  it("reads a waiting draft: ready with the extracted fields", async () => {
    await signIn("li");
    const id = await makeDraft("waiting");
    const res = await call(id, { origin: "http://localhost:3100" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ result: "ready" });
    const d = await draft(id);
    expect(d).toMatchObject({ status: "ready", error: null, read_started_at: null });
    expect(d.extracted).toEqual(MOCK_CONTRACT_FIELDS);
  });

  it("a file the AI can't read → failed; reading it again runs again and stays failed", async () => {
    await signIn("li");
    const id = await makeDraft("waiting", `%PDF-1.4\n% ${MOCK_FAIL_MARKER}\n%%EOF\n`);
    expect(await (await call(id)).json()).toEqual({ result: "failed" });
    expect(await draft(id)).toMatchObject({ status: "failed", extracted: null, error: "extraction_failed" });
    expect(await (await call(id)).json()).toEqual({ result: "failed" });
    expect((await draft(id)).status).toBe("failed");
  });

  it("never re-reads a draft that is ready, approved, cancelled or being read", async () => {
    await signIn("li");
    const keep = { isLease: true, note: "do not overwrite" };
    for (const status of ["ready", "approved", "cancelled"]) {
      const id = await makeDraft(status, undefined, { extracted: keep });
      expect(await (await call(id)).json(), status).toEqual({ result: "skipped" });
      expect(await draft(id), status).toMatchObject({ status, extracted: keep });
    }
    const reading = await makeDraft("reading", undefined, { read_started_at: new Date().toISOString() });
    expect(await (await call(reading)).json()).toEqual({ result: "skipped" });
    expect((await draft(reading)).status).toBe("reading");
  });

  it("a draft stuck in reading (older than the stale limit) can be read again", async () => {
    await signIn("li");
    const id = await makeDraft("reading", undefined, {
      read_started_at: new Date(Date.now() - STALE_READING_MS - 60_000).toISOString(),
    });
    expect(await (await call(id)).json()).toEqual({ result: "ready" });
    expect((await draft(id)).status).toBe("ready");
    const noTime = await makeDraft("reading");
    expect(await (await call(noTime)).json()).toEqual({ result: "ready" });
  });

  it("two reads of the same draft at once: exactly one runs", async () => {
    await signIn("li");
    const id = await makeDraft("waiting");
    const results = await Promise.all([call(id), call(id), call(id)].map(async (r) => (await (await r).json()).result));
    expect(results.filter((r) => r === "ready")).toHaveLength(1);
    expect(results.filter((r) => r === "skipped")).toHaveLength(2);
    expect((await draft(id)).status).toBe("ready");
  });

  it("a draft whose file is gone → failed (file_missing)", async () => {
    await signIn("li");
    const id = await makeDraft("waiting");
    const { data } = await service.from("contract_drafts").select("path").eq("id", id).single();
    await service.storage.from(PRIVATE_BUCKET).remove([data!.path as string]);
    expect(await (await call(id)).json()).toEqual({ result: "failed" });
    expect(await draft(id)).toMatchObject({ status: "failed", error: "file_missing" });
  });

  it("an id that is not a uuid → 404", async () => {
    await signIn("li");
    expect((await call("not-a-uuid")).status).toBe(404);
  });
});
