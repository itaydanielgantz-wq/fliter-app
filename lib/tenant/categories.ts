// Fault categories a tenant picks from on the tenant link.
export const TENANT_CATEGORIES = ["מים ואינסטלציה", "חשמל", "מזגן", "תריסים ונגרות", "מכשירי חשמל", "אחר"] as const;
export type TenantCategory = (typeof TENANT_CATEGORIES)[number];

export function isTenantCategory(v: unknown): v is TenantCategory {
  return typeof v === "string" && (TENANT_CATEGORIES as readonly string[]).includes(v);
}
