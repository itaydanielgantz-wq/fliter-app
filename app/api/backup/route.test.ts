import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  created: 0,
  docs: [] as unknown[],
  objects: [] as { name: string; metadata: { size: number } }[],
  docsError: null as { message: string } | null,
  signed: [] as { paths: string[]; seconds: number }[],
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => {
    db.created++;
    return {
      from: () => ({
        select: () => ({
          order: () => ({
            range: async (from: number, to: number) => ({ data: db.docsError ? null : db.docs.slice(from, to + 1), error: db.docsError }),
          }),
        }),
      }),
      storage: {
        from: () => ({
          list: async (_folder: string, o: { limit: number; offset: number }) => ({
            data: db.objects.slice(o.offset, o.offset + o.limit),
            error: null,
          }),
          createSignedUrls: async (paths: string[], seconds: number) => {
            db.signed.push({ paths, seconds });
            return { data: paths.map((path) => ({ path, signedUrl: `https://files.test/${path}`, error: null })), error: null };
          },
        }),
      },
    };
  },
}));

const { GET } = await import("./route");

const TOKEN = "k".repeat(43);
const call = (token?: string) =>
  GET(new Request("http://localhost/api/backup", { headers: token ? { Authorization: `Bearer ${token}` } : {} }));
const doc = (file: string) => ({
  id: file,
  path: `contracts/${file}`,
  kind: "contract",
  leases: { properties: { address: "הדר 37", unit: null, city: "רמת גן" } },
});

beforeEach(() => {
  vi.stubEnv("BACKUP_TOKEN", TOKEN);
  Object.assign(db, { created: 0, docs: [doc("a.pdf"), doc("b.docx")], docsError: null, signed: [] });
  db.objects = [
    { name: "a.pdf", metadata: { size: 10 } },
    { name: "b.docx", metadata: { size: 20 } },
    { name: "not-approved.pdf", metadata: { size: 30 } },
  ];
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/backup", () => {
  it("answers 401 without the right token, before touching the database", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("x".repeat(43))).status).toBe(401);
    vi.stubEnv("BACKUP_TOKEN", "");
    expect((await call(TOKEN)).status).toBe(401);
    expect(db.created).toBe(0);
  });

  it("lists the saved contracts with links that last 10 minutes, and no unapproved upload", async () => {
    const res = await call(TOKEN);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      files: [
        { id: "a.pdf", name: "הדר 37, רמת גן - חוזה - a.pdf", size: 10, url: "https://files.test/contracts/a.pdf" },
        { id: "b.docx", name: "הדר 37, רמת גן - חוזה - b.docx", size: 20, url: "https://files.test/contracts/b.docx" },
      ],
      missing: [],
    });
    expect(db.signed.every((s) => s.seconds === 600)).toBe(true);
  });

  it("reports a saved contract whose file is gone from the server", async () => {
    db.objects.shift();
    const body = await (await call(TOKEN)).json();
    expect(body.missing).toEqual(["a.pdf"]);
    expect(body.files.map((f: { id: string }) => f.id)).toEqual(["b.docx"]);
  });

  it("reads past the first 1000 documents", async () => {
    const names = Array.from({ length: 1001 }, (_, i) => `${i}.pdf`);
    db.docs = names.map(doc);
    db.objects = names.map((name) => ({ name, metadata: { size: 1 } }));
    expect((await (await call(TOKEN)).json()).files).toHaveLength(1001);
  });

  it("answers 500 when the database fails, never a partial list", async () => {
    db.docsError = { message: "down" };
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await call(TOKEN);
    expect(res.status).toBe(500);
    expect(await res.json()).not.toHaveProperty("files");
  });
});
