// Migration 0019: one reel per apartment, only for the app's users, and the private bucket takes a video.
import { afterAll, beforeAll, expect, it } from "vitest";
import { SEED_USERS } from "../fixtures/seed";
import { acquireLock, ROW_COUNTS_LOCK } from "../../e2e/helpers/lock";
import { anonClient, serviceClient, signedInClient } from "./env";

const db = serviceClient();
let id = "";
let release = () => {};
beforeAll(async () => {
  release = await acquireLock(ROW_COUNTS_LOCK);
  const { data } = await db.from("properties").insert({ address: "סרטון 1", city: "חולון", status: "vacant" }).select("id").single();
  id = data!.id;
}, 60_000);
afterAll(async () => {
  await db.storage.from("private").remove([`reels/${id}/a.mp4`]);
  await db.from("properties").delete().eq("id", id);
  release();
});

it("Tal saves a reel; a stranger and a signed-out visitor see neither the row nor the file", async () => {
  const tal = await signedInClient(SEED_USERS.tal.email, SEED_USERS.tal.password);
  const file = `reels/${id}/a.mp4`;
  expect((await tal.storage.from("private").upload(file, Buffer.from("video"), { contentType: "video/mp4" })).error).toBeNull();
  const row = { property_id: id, path: file, cover_path: `reels/${id}/a.jpg`, made_from: "x" };
  expect((await tal.from("reels").upsert(row)).error).toBeNull();
  expect((await tal.from("reels").upsert({ ...row, made_from: "y" })).error).toBeNull();
  expect((await tal.from("reels").select("made_from").eq("property_id", id)).data).toEqual([{ made_from: "y" }]);

  const stranger = await signedInClient(SEED_USERS.stranger.email, SEED_USERS.stranger.password);
  for (const c of [stranger, anonClient()]) {
    expect((await c.from("reels").select("*")).data ?? []).toEqual([]);
    expect((await c.storage.from("private").download(file)).data).toBeNull();
  }
});
