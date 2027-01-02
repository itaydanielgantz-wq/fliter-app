// Who can touch the tenants' codes (migration 0024): the hash is for the server only, and staff can only reset.
import { expect, it } from "vitest";
import { SEED_LEASES, SEED_USERS } from "../fixtures/seed";
import { anonClient, serviceClient, signedInClient } from "./env";

const lease_id = SEED_LEASES.bialikActive.id;

it("staff see who has a code and can delete it, but never read the hash or write a code; others see nothing", async () => {
  const svc = serviceClient();
  const phone_key = `test-${crypto.randomUUID()}`;
  const row = { lease_id, phone_key, code_hash: "x" };
  expect((await svc.from("tenant_codes").insert(row)).error).toBeNull();
  try {
    expect((await svc.from("tenant_codes").insert(row)).error?.code).toBe("23505");

    expect((await anonClient().from("tenant_codes").select("phone_key")).error).not.toBeNull();
    const stranger = await signedInClient(SEED_USERS.stranger.email, SEED_USERS.stranger.password);
    expect((await stranger.from("tenant_codes").select("phone_key")).data).toEqual([]);
    await stranger.from("tenant_codes").delete().eq("phone_key", phone_key);

    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    expect((await li.from("tenant_codes").select("phone_key").eq("phone_key", phone_key)).data).toHaveLength(1);
    expect((await li.from("tenant_codes").select("code_hash")).error).not.toBeNull();
    expect((await li.from("tenant_codes").insert({ ...row, phone_key: `${phone_key}-2` })).error).not.toBeNull();
    expect((await li.from("tenant_codes").update({ code_hash: "y" }).eq("phone_key", phone_key)).error).not.toBeNull();
    expect((await li.from("tenant_codes").delete().eq("phone_key", phone_key)).error).toBeNull();
    expect((await svc.from("tenant_codes").select("phone_key").eq("phone_key", phone_key)).data).toEqual([]);
  } finally {
    await svc.from("tenant_codes").delete().eq("phone_key", phone_key);
  }
});
