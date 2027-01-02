// Migration 0026: an owner who left. Archive and restore are for every app user; deleting for good is the admin's alone.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, todayInIsrael } from "@/lib/leases/reminders";
import { SEED_USERS } from "../fixtures/seed";
import { acquireLock, ROW_COUNTS_LOCK } from "../../e2e/helpers/lock";
import { serviceClient, signedInClient } from "./env";

const db = serviceClient();
const month = `${todayInIsrael().slice(0, 7)}-01`;
const before = `${addDays(month, -1).slice(0, 7)}-01`;
let li: SupabaseClient, admin: SupabaseClient, stranger: SupabaseClient;
let release = () => {};
const owners: string[] = [];

async function make(ownerId?: string) {
  const ins = async (table: string, row: object) => {
    const { data, error } = await db.from(table).insert(row).select("*").single();
    if (error) throw new Error(`${table}: ${error.message}`);
    return data as Record<string, string>;
  };
  const owner = ownerId ?? (await ins("owners", { name: `עוזב ${randomUUID()}` })).id;
  owners.push(owner);
  const p = (await ins("properties", { address: "ארכיון 1", city: "חולון", status: "occupied", owner_id: owner })).id;
  const active = await ins("leases", { property_id: p, rent: 5000, status: "active" });
  const old = await ins("leases", { property_id: p, rent: 4000, status: "ended" });
  const path = `contracts/${randomUUID()}.pdf`;
  await ins("lease_documents", { lease_id: active.id, path, kind: "contract" });
  const draft = await ins("contract_drafts", { path, original_name: "a.pdf", status: "approved", property_id: p, extracted: { a: 1 } });
  await ins("property_photos", { property_id: p, path: `photos/${p}.jpg`, kind: "handover" });
  const t = (await ins("tickets", { property_id: p, lease_id: active.id, category: "אחר", opened_by: "staff" })).id;
  await ins("ticket_photos", { ticket_id: t, path: `tickets/${t}.jpg` });
  await ins("reels", { property_id: p, path: `reels/${p}.mp4`, cover_path: `reels/${p}.jpg`, made_from: "x" });
  await ins("month_rents", { month: before, property_id: p, rent: 5000 });
  await ins("tenant_submissions", { token: active.token });
  return { owner, p, active, old, t, draft: draft.id, files: [path, `photos/${p}.jpg`, `tickets/${t}.jpg`, `reels/${p}.mp4`, `reels/${p}.jpg`] };
}
const status = async (id: string) => (await db.from("leases").select("status").eq("id", id).single()).data?.status;
const archivedAt = async (id: string) => (await db.from("properties").select("archived_at").eq("id", id).single()).data?.archived_at;
const rows = async (table: string, column: string, id: string) => (await db.from(table).select("*", { count: "exact", head: true }).eq(column, id)).count;
/** This month's row of one apartment: other tests add leases at the same time, so this month's total moves. */
const rentNow = async (id: string) =>
  ((await db.from("month_rents").select("rent").eq("month", month).eq("property_id", id)).data ?? []).map((r) => Number(r.rent));
const total = async (m: string) => {
  const { data, error } = await li.rpc("record_month_income");
  expect(error).toBeNull();
  return Number((data as { month: string; total: number }[]).find((r) => r.month === m)?.total ?? 0);
};

beforeAll(async () => {
  release = await acquireLock(ROW_COUNTS_LOCK);
  [li, admin, stranger] = await Promise.all(
    (["li", "itay", "stranger"] as const).map((u) => signedInClient(SEED_USERS[u].email, SEED_USERS[u].password)),
  );
}, 60_000);
afterAll(async () => {
  const { data } = await db.from("properties").select("id").in("owner_id", owners);
  const ids = (data ?? []).map((r) => r.id);
  await db.from("contract_drafts").delete().in("property_id", ids);
  await db.from("tickets").delete().in("property_id", ids);
  await db.from("leases").delete().in("property_id", ids);
  await db.from("properties").delete().in("id", ids);
  await db.from("owners").delete().in("id", owners);
  await db.from("month_rents_removed").delete().eq("month", before);
  release();
});

describe("archive_properties / restore_property", () => {
  it("closes the active lease, keeps the earlier one and past income, stops this month's, and comes back whole", async () => {
    const a = await make();
    const pastBefore = await total(before);
    await total(month);
    expect(await rentNow(a.p)).toEqual([5000]);
    await db.from("listings").insert({ property_id: a.p, publish_on: month, publish_at: "10:00" });
    expect((await li.rpc("archive_properties", { p_ids: [a.p] })).error).toBeNull();
    expect(await archivedAt(a.p)).not.toBeNull();
    expect([await status(a.active.id), await status(a.old.id)]).toEqual(["archived", "ended"]);
    expect(await rows("listings", "property_id", a.p)).toBe(0);
    expect(await rows("reminders", "property_id", a.p)).toBe(0); // no photo task: nobody is looking for a tenant
    expect(await total(before)).toBe(pastBefore);
    expect(await rentNow(a.p)).toEqual([]);

    // Nothing new starts on it while it is archived.
    expect((await li.from("leases").insert({ property_id: a.p, rent: 1, status: "active" })).error).not.toBeNull();
    expect((await li.from("tickets").insert({ property_id: a.p, category: "אחר", opened_by: "staff" })).error).not.toBeNull();
    expect((await li.rpc("archive_properties", { p_ids: [a.p] })).error).not.toBeNull();

    expect((await li.rpc("restore_property", { p_id: a.p })).error).toBeNull();
    expect(await archivedAt(a.p)).toBeNull();
    expect([await status(a.active.id), await status(a.old.id)]).toEqual(["active", "ended"]);
    await total(month);
    expect(await rentNow(a.p)).toEqual([5000]);
  });

  it("archives all the chosen apartments or none, and only for app users", async () => {
    const a = await make();
    expect((await li.rpc("archive_properties", { p_ids: [a.p, randomUUID()] })).error).not.toBeNull();
    expect(await archivedAt(a.p)).toBeNull();
    expect((await stranger.rpc("archive_properties", { p_ids: [a.p] })).error).not.toBeNull();
    expect((await stranger.rpc("restore_property", { p_id: a.p })).error).not.toBeNull();
  });
});

describe("delete_archived_property", () => {
  it("is refused to Tal and Li, to strangers, and for an apartment that is not in the archive", async () => {
    const a = await make();
    expect((await admin.rpc("delete_archived_property", { p_id: a.p })).error).not.toBeNull();
    await li.rpc("archive_properties", { p_ids: [a.p] });
    for (const c of [li, stranger]) expect((await c.rpc("delete_archived_property", { p_id: a.p })).error).not.toBeNull();
    expect((await li.from("properties").delete().eq("id", a.p)).error).not.toBeNull();
    expect((await li.from("leases").delete().eq("id", a.active.id)).error).not.toBeNull();
    expect((await li.from("app_users").update({ role: "admin" }).eq("user_id", SEED_USERS.li.id)).error).not.toBeNull();
    expect(await archivedAt(a.p)).not.toBeNull();
  });

  it("removes everything of the apartment, keeps past totals, and removes the owner with the last one", async () => {
    const a = await make();
    const b = await make(a.owner);
    const past = await total(before);
    await li.rpc("archive_properties", { p_ids: [a.p, b.p] });
    const files = await admin.rpc("archived_property_files", { p_id: a.p });
    expect([...(files.data as string[])].sort()).toEqual([...a.files].sort());

    expect((await admin.rpc("delete_archived_property", { p_id: a.p })).error).toBeNull();
    for (const [t, c, id] of [
      ["properties", "id", a.p], ["leases", "property_id", a.p], ["tickets", "property_id", a.p],
      ["lease_documents", "lease_id", a.active.id], ["contract_drafts", "id", a.draft],
      ["property_photos", "property_id", a.p], ["reels", "property_id", a.p], ["month_rents", "property_id", a.p],
      ["tenant_submissions", "token", a.active.token],
    ]) expect([t, await rows(t, c, id)]).toEqual([t, 0]);
    expect(await total(before)).toBe(past);
    expect(await rows("owners", "id", a.owner)).toBe(1);
    expect(await rows("properties", "id", b.p)).toBe(1);

    expect((await admin.rpc("delete_archived_property", { p_id: b.p })).error).toBeNull();
    expect(await rows("owners", "id", a.owner)).toBe(0);
    expect(await total(before)).toBe(past);
  });
});
