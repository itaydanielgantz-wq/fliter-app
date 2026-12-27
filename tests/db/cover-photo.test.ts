// Migration 0021: an apartment has at most one cover photo.
import { afterAll, beforeAll, expect, it } from "vitest";
import { acquireLock, ROW_COUNTS_LOCK } from "../../e2e/helpers/lock";
import { serviceClient } from "./env";

const db = serviceClient();
let id = "";
let release = () => {};
beforeAll(async () => {
  release = await acquireLock(ROW_COUNTS_LOCK);
  const { data } = await db.from("properties").insert({ address: "תמונה 1", city: "חולון", status: "occupied" }).select("id").single();
  id = data!.id;
}, 60_000);
afterAll(async () => {
  await db.from("properties").delete().eq("id", id);
  release();
});

it("photos are not covers unless chosen, and a second cover is refused", async () => {
  const add = (name: string, more = {}) =>
    db.from("property_photos").insert({ property_id: id, path: `photos/${id}/${name}.jpg`, kind: "listing", ...more }).select("is_cover").single();
  expect((await add("a")).data).toEqual({ is_cover: false });
  expect((await add("b")).data).toEqual({ is_cover: false });
  expect((await add("c", { is_cover: true })).error).toBeNull();
  expect((await add("d", { is_cover: true })).error?.code).toBe("23505");
});
