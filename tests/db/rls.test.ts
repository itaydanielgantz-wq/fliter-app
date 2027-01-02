// Row-level security and private storage, against local Supabase.
// Needs: `npx supabase start` and `npx supabase db reset` (applies migrations + seed.sql).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, serviceClient, signedInClient } from "./env";
import { PRIVATE_BUCKET, SEED_LEASES, SEED_PROPERTIES, SEED_USERS } from "../fixtures/seed";

const service = serviceClient();
const createdTicketIds: string[] = [];
const testObjectPath = `rls-test/${Date.now()}-probe.pdf`;
let probeUploadError: string | null = "not uploaded";

beforeAll(async () => {
  // A real object in the private bucket, so "anon sees nothing" is not just an empty bucket.
  const { error } = await service.storage
    .from(PRIVATE_BUCKET)
    .upload(testObjectPath, new Blob(["%PDF-1.4 probe"], { type: "application/pdf" }), { upsert: true });
  probeUploadError = error ? error.message : null;
});

afterAll(async () => {
  if (createdTicketIds.length) await service.from("tickets").delete().in("id", createdTicketIds);
  await service.storage.from(PRIVATE_BUCKET).remove([testObjectPath]);
});

describe("row-level security", () => {
  it("anon gets nothing from lease_tenants (0 rows or an error)", async () => {
    // Control: the seed has tenants, so an empty answer means RLS/grants, not an empty table.
    const { count, error: serviceError } = await service
      .from("lease_tenants")
      .select("*", { count: "exact", head: true });
    expect(serviceError).toBeNull();
    expect(count).toBeGreaterThan(0);

    const { data, error } = await anonClient().from("lease_tenants").select("*");
    if (!error) expect(data).toEqual([]);
    else expect(data).toBeNull();
  });

  it("a signed-in user who is not in app_users gets 0 rows from properties", async () => {
    const { count } = await service.from("properties").select("*", { count: "exact", head: true });
    expect(count).toBeGreaterThan(0);

    const stranger = await signedInClient(SEED_USERS.stranger.email, SEED_USERS.stranger.password);
    const { data, error } = await stranger.from("properties").select("*");
    expect(error).toBeNull();
    expect(data).toEqual([]);

    // Nor can they write.
    const { error: insertError } = await stranger
      .from("vendors")
      .insert({ name: "פורץ", phone: "050-0000000", trades: [] });
    expect(insertError).not.toBeNull();
    const { error: targetError } = await stranger.from("monthly_targets").insert({ month: "2020-01-01", rent: 1 });
    expect(targetError).not.toBeNull();
    const { error: yearError } = await stranger.from("yearly_targets").insert({ year: 2020, rent: 1 });
    expect(yearError).not.toBeNull();
    const { error: reminderError } = await stranger.from("reminders").insert({ text: "x", due_date: "2020-01-01" });
    expect(reminderError).not.toBeNull();
  });

  it("an app user can insert and select a ticket", async () => {
    const tal = await signedInClient(SEED_USERS.tal.email, SEED_USERS.tal.password);
    const { data: inserted, error: insertError } = await tal
      .from("tickets")
      .insert({
        property_id: SEED_PROPERTIES.bialik.id,
        lease_id: SEED_LEASES.bialikActive.id,
        category: "חשמל",
        description: "בדיקת RLS",
        opened_by: "staff",
      })
      .select("id, status")
      .single();
    expect(insertError).toBeNull();
    expect(inserted?.status).toBe("new");
    createdTicketIds.push(inserted!.id);

    const { data: selected, error: selectError } = await tal
      .from("tickets")
      .select("id, description")
      .eq("id", inserted!.id)
      .single();
    expect(selectError).toBeNull();
    expect(selected?.description).toBe("בדיקת RLS");
  });
});

describe("private storage", () => {
  it("the private bucket is not public", async () => {
    const { data, error } = await service.storage.getBucket(PRIVATE_BUCKET);
    expect(error).toBeNull();
    expect(data?.public).toBe(false);
  });

  it("anon cannot list or download from the private bucket", async () => {
    expect(probeUploadError).toBeNull();
    const anon = anonClient();
    const { data: listed, error: listError } = await anon.storage.from(PRIVATE_BUCKET).list("rls-test");
    if (!listError) expect(listed).toEqual([]);

    const { data: file, error: downloadError } = await anon.storage.from(PRIVATE_BUCKET).download(testObjectPath);
    expect(file).toBeNull();
    expect(downloadError).not.toBeNull();
  });

  it("an app user can list the private bucket, a stranger cannot", async () => {
    expect(probeUploadError).toBeNull();
    const name = testObjectPath.split("/")[1];
    const tal = await signedInClient(SEED_USERS.tal.email, SEED_USERS.tal.password);
    const { data: talList, error: talError } = await tal.storage.from(PRIVATE_BUCKET).list("rls-test");
    expect(talError).toBeNull();
    expect(talList?.map((o) => o.name)).toContain(name);

    const stranger = await signedInClient(SEED_USERS.stranger.email, SEED_USERS.stranger.password);
    const { data: strangerList, error: strangerError } = await stranger.storage
      .from(PRIVATE_BUCKET)
      .list("rls-test");
    if (!strangerError) expect(strangerList).toEqual([]);
  });
});
