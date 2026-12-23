import { execSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NOT_MOVED, TABLES, USER_COLUMNS } from "@/lib/transfer/tables";
import { ROW_COUNTS_LOCK, withLock } from "../../e2e/helpers/lock";
import { serviceClient } from "./env";

// A new table (or a new column with a user's id) must be added to lib/transfer/tables.ts, or the move would skip it.
describe("lib/transfer/tables", () => {
  it("lists every table of the public schema", async () => {
    const { url, serviceRoleKey } = (await import("./env")).localSupabaseEnv();
    const res = await fetch(`${url}/rest/v1/`, { headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` } });
    const api = (await res.json()) as { definitions: Record<string, { properties: Record<string, unknown> }> };
    expect(Object.keys(api.definitions).sort()).toEqual([...TABLES, ...NOT_MOVED].sort());
    const userColumns = Object.entries(api.definitions).flatMap(([t, d]) =>
      Object.keys(d.properties).filter((c) => /_by$|by_user$|user_id$/.test(c)).map((c) => `${t}.${c}`),
    );
    const known = [...Object.entries(USER_COLUMNS).map(([t, c]) => `${t}.${c}`), "app_users.user_id"];
    // opened_by is a word (tenant / staff), not an id.
    expect(userColumns.filter((c) => c !== "tickets.opened_by").sort()).toEqual(known.sort());
  });

  it("refuses to load into a database that already has data", async () => {
    // Other tests add an apartment for a moment: the lock keeps them out while the rows are counted.
    await withLock(ROW_COUNTS_LOCK, async () => {
      const before = await serviceClient().from("properties").select("id", { count: "exact", head: true });
      expect(before.count).toBeGreaterThan(0);
      // An empty dump is enough: the refusal comes before anything in it is used. No copy of the database is made.
      const dir = mkdtempSync(path.join(tmpdir(), "transfer-"));
      try {
        writeFileSync(path.join(dir, "data.json"), JSON.stringify({ users: [], tables: {}, files: [] }));
        expect(() => execSync(`npx tsx scripts/move-data.ts import ${dir}`, { stdio: "pipe" })).toThrow(/not empty/);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
      const after = await serviceClient().from("properties").select("id", { count: "exact", head: true });
      expect(after.count).toBe(before.count);
    });
  }, 60_000);
});
