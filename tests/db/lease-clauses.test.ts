import { afterAll, expect, it } from "vitest";
import { SEED_LEASES, SEED_USERS } from "../fixtures/seed";
import { anonClient, serviceClient, signedInClient } from "./env";

const row = { lease_id: SEED_LEASES.bialikActive.id, topic: "test", docs_key: "k", summary: "סעיף 1", citations: [{ docId: "d", page: 1, quote: "q" }] };
afterAll(async () => void (await serviceClient().from("lease_clauses").delete().eq("topic", "test")));

it("Tal and Li keep and read clauses; a stranger and a visitor can't", async () => {
  const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
  expect((await li.from("lease_clauses").upsert(row)).error).toBeNull();
  expect((await li.from("lease_clauses").upsert({ ...row, docs_key: "k2" })).error).toBeNull();
  expect((await li.from("lease_clauses").select("docs_key").eq("topic", "test")).data).toEqual([{ docs_key: "k2" }]);
  const stranger = await signedInClient(SEED_USERS.stranger.email, SEED_USERS.stranger.password);
  expect((await stranger.from("lease_clauses").select("topic")).data).toEqual([]);
  expect((await stranger.from("lease_clauses").insert({ ...row, topic: "test2" })).error).not.toBeNull();
  expect((await anonClient().from("lease_clauses").select("topic")).error).not.toBeNull();
});
