// Migration 0017: each month's expected rent, recorded when the dashboard opens. A month that has passed never changes.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, todayInIsrael } from "@/lib/leases/reminders";
import { SEED_USERS } from "../fixtures/seed";
import { acquireLock, ROW_COUNTS_LOCK } from "../../e2e/helpers/lock";
import { anonClient, serviceClient, signedInClient } from "./env";

const db = serviceClient();
const today = todayInIsrael();
const month = `${today.slice(0, 7)}-01`;
const before = `${addDays(month, -1).slice(0, 7)}-01`;
const ids: Record<string, string> = {};

async function apartment(name: string, lease: object) {
  const { data } = await db.from("properties").insert({ address: `סיכום ${name}`, city: "חולון", status: "occupied" }).select("id").single();
  ids[name] = data!.id;
  const { error } = await db.from("leases").insert({ property_id: data!.id, ...lease });
  expect(error).toBeNull();
}
const rows = async (m: string) => {
  const { data } = await db.from("month_rents").select("property_id, rent").eq("month", m).in("property_id", Object.values(ids));
  return Object.fromEntries(data!.map((r) => [Object.entries(ids).find(([, id]) => id === r.property_id)![0], Number(r.rent)]));
};

let release = () => {};
beforeAll(async () => {
  release = await acquireLock(ROW_COUNTS_LOCK); // transfer.test counts the apartments
  await apartment("רגילה", { rent: 5000 });
  await apartment("הסתיימה", { rent: 6000, end_date: addDays(today, -1) });
  await apartment("עתידית", { rent: 7000, start_date: addDays(today, 1) });
  await apartment("בלי שכר", {});
}, 60_000);
afterAll(async () => {
  await db.from("leases").delete().in("property_id", Object.values(ids));
  await db.from("properties").delete().in("id", Object.values(ids));
  release();
});

describe("record_month_income (0017)", () => {
  it("records the leases that cover today, follows a change this month, and leaves an earlier month as it was", async () => {
    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    await db.from("month_rents").insert({ month: before, property_id: ids["רגילה"], rent: 4500 });
    const first = await li.rpc("record_month_income");
    expect(first.error).toBeNull();
    expect(await rows(month)).toEqual({ רגילה: 5000 });
    expect(first.data.map((r: { month: string }) => r.month)).toEqual(expect.arrayContaining([before, month]));

    await db.from("leases").update({ rent: 5200 }).eq("property_id", ids["רגילה"]);
    const second = await li.rpc("record_month_income");
    expect(await rows(month)).toEqual({ רגילה: 5200 });
    expect(await rows(before)).toEqual({ רגילה: 4500 });
    const total = (d: { month: string; total: number }[]) => Number(d.find((r) => r.month === month)!.total);
    expect(total(second.data) - total(first.data)).toBe(200);

    await db.from("leases").update({ status: "ended" }).eq("property_id", ids["רגילה"]);
    await li.rpc("record_month_income");
    expect(await rows(month)).toEqual({});
  });

  it("is for the app's users only, and nobody writes the rows by hand", async () => {
    expect((await anonClient().rpc("record_month_income")).error).not.toBeNull();
    const stranger = await signedInClient(SEED_USERS.stranger.email, SEED_USERS.stranger.password);
    expect((await stranger.rpc("record_month_income")).error).not.toBeNull();
    expect((await stranger.from("month_rents").select("month")).data ?? []).toEqual([]);
    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    expect((await li.from("month_rents").insert({ month, property_id: ids["עתידית"], rent: 1 })).error).not.toBeNull();
    expect((await li.from("month_rents").update({ rent: 1 }).eq("month", before)).error).not.toBeNull();
  });
});
