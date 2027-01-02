import { expect, it } from "vitest";
import { EXPORT_TABLES } from "@/lib/export/tables";
import { localSupabaseEnv } from "./env";

// Owners' approval limit has not been used since migration 0008 (it is on the apartment).
// posting_link, photo_token and tenant_codes hold secrets, not data. lease_clauses holds copies of what is in the contracts.
const NOT_EXPORTED = [
  "owners.approval_limit",
  "posting_link.id",
  "posting_link.token",
  "tickets.photo_token",
  "tenant_codes.lease_id",
  "tenant_codes.phone_key",
  "tenant_codes.code_hash",
  "tenant_codes.created_at",
  ...["lease_id", "topic", "docs_key", "summary", "citations", "found_at"].map((c) => `lease_clauses.${c}`),
];

it("the export has every table and every column of the public schema", async () => {
  const { url, serviceRoleKey } = localSupabaseEnv();
  const res = await fetch(`${url}/rest/v1/`, { headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` } });
  const api = (await res.json()) as { definitions: Record<string, { properties: Record<string, unknown> }> };
  const inDb = Object.entries(api.definitions).flatMap(([t, d]) => Object.keys(d.properties).map((c) => `${t}.${c}`));
  const exported = EXPORT_TABLES.flatMap((t) => t.columns.map(([c]) => `${t.name}.${c}`));
  expect([...exported, ...NOT_EXPORTED].sort()).toEqual(inDb.sort());
});
