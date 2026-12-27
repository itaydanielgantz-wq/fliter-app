// Migrations 0018 and 0020: a vacated apartment gives Tal a photo task, and a rented one leaves the posting queue.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, todayInIsrael } from "@/lib/leases/reminders";
import { SEED_USERS } from "../fixtures/seed";
import { acquireLock, ROW_COUNTS_LOCK } from "../../e2e/helpers/lock";
import { anonClient, serviceClient, signedInClient } from "./env";

const db = serviceClient();
let id = "";
let release = () => {};
beforeAll(async () => {
  release = await acquireLock(ROW_COUNTS_LOCK);
  const { data } = await db.from("properties").insert({ address: "פרסום 1", city: "חולון", status: "occupied" }).select("id").single();
  id = data!.id;
}, 60_000);
afterAll(async () => {
  await db.from("properties").delete().eq("id", id);
  release();
});

describe("listings (0018)", () => {
  it("a vacated apartment gives Tal one task to photograph it today, or on Sunday when it is Saturday", async () => {
    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    expect((await li.from("properties").update({ status: "vacant" }).eq("id", id)).error).toBeNull();
    const { data } = await db.from("reminders").select("text, assignee, kind, due_date, done_at").eq("property_id", id);
    expect(data).toHaveLength(1);
    expect(data![0]).toMatchObject({ assignee: "tal", kind: "task", done_at: null });
    expect(data![0].text).toContain("לצלם");
    const today = todayInIsrael();
    const saturday = new Date(`${today}T00:00:00Z`).getUTCDay() === 6;
    expect(data![0].due_date).toBe(saturday ? addDays(today, 1) : today);
  });

  it("listing photos close the task; other photos don't", async () => {
    const open = async () => (await db.from("reminders").select("id").eq("property_id", id).is("done_at", null)).data!.length;
    await db.from("property_photos").insert({ property_id: id, path: `photos/${id}/a.jpg`, kind: "moveout" });
    expect(await open()).toBe(1);
    await db.from("property_photos").insert({ property_id: id, path: `photos/${id}/b.jpg`, kind: "listing" });
    expect(await open()).toBe(0);
  });

  it("a rented apartment leaves the queue", async () => {
    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    expect((await li.from("listings").insert({ property_id: id, publish_on: "2027-01-03", publish_at: "10:00" })).error).toBeNull();
    await li.from("properties").update({ status: "occupied" }).eq("id", id);
    expect((await db.from("listings").select("property_id").eq("property_id", id)).data).toEqual([]);
  });

  it("only the app's users read the queue, the approvals and the link", async () => {
    const stranger = await signedInClient(SEED_USERS.stranger.email, SEED_USERS.stranger.password);
    for (const table of ["listings", "promotion_approvals", "posting_link"]) {
      expect((await anonClient().from(table).select("*")).data ?? []).toEqual([]);
      expect((await stranger.from(table).select("*")).data ?? []).toEqual([]);
    }
    expect((await db.from("posting_link").select("token")).data![0].token).toMatch(/^[0-9a-f]{48}$/);
  });
});
