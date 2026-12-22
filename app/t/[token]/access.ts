import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { matchTenantPhone, phoneKey } from "@/lib/tenant/phone";
import type { TenantLease } from "./lease";

// The link alone is not enough: the visitor first types the phone number of a tenant of this lease.
// A match leaves a signed cookie on that phone, for this link only. The cookie holds no phone number, and it stops
// working when the link is replaced or when that number is no longer a tenant's.
const COOKIE = "fliter-tenant";
const REMEMBER_SECONDS = 180 * 24 * 60 * 60;

function sign(leaseId: string, token: string, phone: string): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing");
  return createHmac("sha256", secret).update(JSON.stringify(["tenant-link", leaseId, token, phone])).digest("hex");
}

async function tenantPhones(admin: SupabaseClient, leaseId: string): Promise<(string | null)[]> {
  const { data, error } = await admin.from("lease_tenants").select("phone").eq("lease_id", leaseId);
  if (error) throw new Error("reading the tenants' phones failed");
  return data.map((t) => t.phone as string | null);
}

/** Whether this browser already gave the phone number of a tenant of this lease. */
export async function isVerified(admin: SupabaseClient, lease: TenantLease, token: string): Promise<boolean> {
  const value = (await cookies()).get(COOKIE)?.value;
  if (!value || !/^[0-9a-f]{64}$/.test(value)) return false;
  const given = Buffer.from(value, "hex");
  return (await tenantPhones(admin, lease.id)).some((phone) => {
    const key = phoneKey(phone);
    return key !== null && timingSafeEqual(given, Buffer.from(sign(lease.id, token, key), "hex"));
  });
}

/** Checks a typed number and, when it is a tenant's, remembers this browser. */
export async function verifyPhone(admin: SupabaseClient, lease: TenantLease, token: string, typed: string): Promise<boolean> {
  const key = matchTenantPhone(typed, await tenantPhones(admin, lease.id));
  if (!key) return false;
  (await cookies()).set(COOKIE, sign(lease.id, token, key), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: `/t/${token}`,
    maxAge: REMEMBER_SECONDS,
  });
  return true;
}
