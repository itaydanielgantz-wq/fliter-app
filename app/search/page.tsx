import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Glass } from "@/components/Glass";
import { AppShell } from "@/components/AppShell";
import { formatAddress } from "@/lib/properties/address";
import { requireAppUser } from "@/lib/auth";
import { ilikePattern, normalizeQuery } from "@/lib/search/query";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "חיפוש · פליטר" };

const LIMIT = 20;

type PropertyRef = {
  id: string;
  address: string;
  city: string;
  unit: string | null;
  floor: string | null;
};
type FoundProperty = PropertyRef & { archived_at: string | null };
type TenantRow = {
  id: string;
  name: string;
  phone: string | null;
  leases:
    | { status: string; properties: FoundProperty | FoundProperty[] | null }
    | { status: string; properties: FoundProperty | FoundProperty[] | null }[]
    | null;
};
type VendorRow = {
  id: string;
  name: string;
  phone: string | null;
  trades: string[] | null;
};

function one<T>(v: T | T[] | null): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

/** Rows from several queries, each id once, in the order they first came. */
function uniqueById<T extends { id: string }>(...lists: (T[] | null)[]): T[] {
  const seen = new Map<string, T>();
  for (const list of lists) for (const row of list ?? []) if (!seen.has(row.id)) seen.set(row.id, row);
  return [...seen.values()].slice(0, LIMIT);
}

function Group({ id, title, index, children }: { id: string; title: string; index: number; children: ReactNode }) {
  return (
    <section className="card stack reveal" aria-labelledby={id} style={{ "--i": index } as CSSProperties}>
      <Glass />
      <h2 id={id} className="card-title">
        {title}
      </h2>
      <ul className="result-list">{children}</ul>
    </section>
  );
}

// Search from the top bar: apartments (address, city), tenants (name, phone) and vendors (name, phone, trade).
export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireAppUser();
  const q = normalizeQuery((await searchParams).q);

  let properties: FoundProperty[] = [];
  let tenants: TenantRow[] = [];
  let vendors: VendorRow[] = [];
  let failed = false;

  if (q) {
    // RLS client (signed-in app user). One ilike query per column, merged here: the pattern is escaped
    // (lib/search/query.ts), and separate filters avoid building a PostgREST `or=` string from user text.
    const supabase = await createClient();
    const pattern = ilikePattern(q);
    const tenantSelect = "id, name, phone, leases(status, properties(id, address, city, unit, floor, archived_at))";
    const [byAddress, byCity, byName, byPhone, vendorRows] = await Promise.all([
      supabase
        .from("properties")
        .select("id, address, city, unit, floor, archived_at")
        .ilike("address", pattern)
        .order("address")
        .limit(LIMIT),
      supabase
        .from("properties")
        .select("id, address, city, unit, floor, archived_at")
        .ilike("city", pattern)
        .order("address")
        .limit(LIMIT),
      supabase.from("lease_tenants").select(tenantSelect).ilike("name", pattern).order("name").limit(LIMIT),
      supabase.from("lease_tenants").select(tenantSelect).ilike("phone", pattern).order("name").limit(LIMIT),
      // trades is a text[] (ilike does not apply), and the vendor book is a few hundred rows at most,
      // so vendors are matched here on name, phone and trade, as the vendor page filters them.
      supabase.from("vendors").select("id, name, phone, trades").order("name"),
    ]);
    failed = [byAddress, byCity, byName, byPhone, vendorRows].some((r) => r.error);
    properties = uniqueById(byAddress.data as FoundProperty[] | null, byCity.data as FoundProperty[] | null);
    tenants = uniqueById(byName.data as TenantRow[] | null, byPhone.data as TenantRow[] | null);
    const needle = q.toLocaleLowerCase("he");
    vendors = ((vendorRows.data ?? []) as VendorRow[])
      .filter(
        (v) =>
          v.name.toLocaleLowerCase("he").includes(needle) ||
          (v.phone ?? "").includes(q) ||
          (v.trades ?? []).some((t) => t.toLocaleLowerCase("he").includes(needle)),
      )
      .slice(0, LIMIT);
  }

  const none = properties.length + tenants.length + vendors.length === 0;
  let i = 0;

  return (
    <AppShell current={null} user={user} query={q}>
      <header className="page-header">
        <h1>חיפוש</h1>
      </header>

      <div className="stack">
        {!q ? (
          <p className="muted">כתבו בתיבת החיפוש למעלה כתובת, עיר, שם של דייר או ספק, או מספר טלפון.</p>
        ) : failed ? (
          <p className="notice notice-error" role="alert">
            החיפוש נכשל. נסו שוב.
          </p>
        ) : none ? (
          <p className="notice">לא נמצאו תוצאות עבור &quot;{q}&quot;. נסו מילה אחרת או חלק מהשם.</p>
        ) : (
          <>
            <p className="muted" style={{ margin: 0 }}>
              תוצאות עבור &quot;{q}&quot;
            </p>
            {properties.length > 0 && (
              <Group id="search-properties" title="דירות" index={i++}>
                {properties.map((p) => (
                  <li key={p.id}>
                    <Link href={`/properties/${p.id}`}>{formatAddress(p)}</Link>
                    {p.archived_at && <span className="muted">בארכיון</span>}
                  </li>
                ))}
              </Group>
            )}
            {tenants.length > 0 && (
              <Group id="search-tenants" title="דיירים" index={i++}>
                {tenants.map((t) => {
                  const lease = one(t.leases);
                  const p = lease ? one(lease.properties) : null;
                  return (
                    <li key={t.id}>
                      <strong>{t.name}</strong>
                      {t.phone && <span className="ltr">{t.phone}</span>}
                      {p ? (
                        <Link href={`/properties/${p.id}`}>
                          {formatAddress(p)}
                        </Link>
                      ) : (
                        <span className="muted">דירה לא ידועה</span>
                      )}
                      {lease?.status === "ended" && <span className="muted">חוזה שהסתיים</span>}
                      {p?.archived_at && <span className="muted">בארכיון</span>}
                    </li>
                  );
                })}
              </Group>
            )}
            {vendors.length > 0 && (
              <Group id="search-vendors" title="ספקים" index={i++}>
                {vendors.map((v) => (
                  <li key={v.id}>
                    <strong>{v.name}</strong>
                    {v.phone && <span className="ltr">{v.phone}</span>}
                    <span className="status-row">
                      {(v.trades ?? []).map((t) => (
                        <Link key={t} className="chip chip-sm" href={`/vendors?trade=${encodeURIComponent(t)}`}>
                          {t}
                        </Link>
                      ))}
                    </span>
                  </li>
                ))}
              </Group>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
