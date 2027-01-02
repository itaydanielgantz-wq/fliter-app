import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { codeMatches, hashCode } from "@/lib/tenant/code-hash";
import { matchTenantPhone, phoneKey } from "@/lib/tenant/phone";
import type { TenantLease } from "./lease";

// The link alone is not enough: every entry asks for the phone number of a tenant of this lease, and then for that
// tenant's permanent code, which they choose on the first entry (Itay, 2.1.2027).
// A full entry leaves a signed cookie for this link only. It holds no phone number and no code, lasts one visit
// (SESSION_SECONDS), and stops working at once when the link is replaced, the number is no longer a tenant's, or the
// code is reset.
const COOKIE = "fliter-tenant";
const SESSION_SECONDS = 60 * 60;

type TenantCode = { phone_key: string; code_hash: string };

function sign(leaseId: string, token: string, code: TenantCode, expires: string): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing");
  return createHmac("sha256", secret)
    .update(JSON.stringify(["tenant-code", leaseId, token, code.phone_key, code.code_hash, expires]))
    .digest("hex");
}

async function tenantPhones(admin: SupabaseClient, leaseId: string): Promise<(string | null)[]> {
  const { data, error } = await admin.from("lease_tenants").select("phone").eq("lease_id", leaseId);
  if (error) throw new Error("reading the tenants' phones failed");
  return data.map((t) => t.phone as string | null);
}

async function leaseCodes(admin: SupabaseClient, leaseId: string): Promise<TenantCode[]> {
  const { data, error } = await admin.from("tenant_codes").select("phone_key, code_hash").eq("lease_id", leaseId);
  if (error) throw new Error("reading the tenants' codes failed");
  return data as TenantCode[];
}

/** Whether this browser went through the phone and the code in the last hour. */
export async function isVerified(admin: SupabaseClient, lease: TenantLease, token: string): Promise<boolean> {
  const match = /^(\d{10,16})\.([0-9a-f]{64})$/.exec((await cookies()).get(COOKIE)?.value ?? "");
  if (!match || Number(match[1]) < Date.now()) return false;
  const given = Buffer.from(match[2], "hex");
  const [codes, phones] = await Promise.all([leaseCodes(admin, lease.id), tenantPhones(admin, lease.id)]);
  const current = new Set(phones.map(phoneKey));
  return codes.some(
    (code) => current.has(code.phone_key) && timingSafeEqual(given, Buffer.from(sign(lease.id, token, code, match[1]), "hex")),
  );
}

/** The typed number when it is a tenant's of this lease, and the code they already chose, if any. */
export async function findTenant(
  admin: SupabaseClient,
  lease: TenantLease,
  typed: string,
): Promise<{ phoneKey: string; code: TenantCode | null } | null> {
  const key = matchTenantPhone(typed, await tenantPhones(admin, lease.id));
  if (!key) return null;
  return { phoneKey: key, code: (await leaseCodes(admin, lease.id)).find((c) => c.phone_key === key) ?? null };
}

/** Saves the tenant's first code and lets them in. False when a code was saved in the meantime: it is never replaced. */
export async function createCode(admin: SupabaseClient, lease: TenantLease, token: string, key: string, code: string): Promise<boolean> {
  const row = { phone_key: key, code_hash: await hashCode(code) };
  const { error } = await admin.from("tenant_codes").insert({ lease_id: lease.id, ...row });
  if (error?.code === "23505") return false;
  if (error) throw new Error("saving the tenant's code failed");
  await enter(lease, token, row);
  return true;
}

/** Lets the tenant in when the typed code is theirs. */
export async function enterWithCode(lease: TenantLease, token: string, code: TenantCode, typed: string): Promise<boolean> {
  if (!(await codeMatches(typed, code.code_hash))) return false;
  await enter(lease, token, code);
  return true;
}

async function enter(lease: TenantLease, token: string, code: TenantCode): Promise<void> {
  const expires = String(Date.now() + SESSION_SECONDS * 1000);
  (await cookies()).set(COOKIE, `${expires}.${sign(lease.id, token, code, expires)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: `/t/${token}`,
    maxAge: SESSION_SECONDS,
  });
}
